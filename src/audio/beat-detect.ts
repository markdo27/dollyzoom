// Tempo and first-beat detection from raw samples. Pure, so it runs the same in tests and the page.
//
// 1. Onset envelope: per short frame, the rise in log energy of the full signal and of a low band
//    (kick drums), minus a running mean so only sharp attacks remain.
// 2. Tempo: a comb of evenly spaced taps is laid over the envelope for every candidate BPM and
//    phase; the BPM whose best phase collects the most onset energy wins, nudged toward ~120 BPM
//    so half/double tempo mistakes stay rare.
// 3. The winning phase is the time of the first beat.

export interface BeatGrid {
  readonly bpm: number;
  /** Time of the first beat, seconds from the start of the audio. */
  readonly offset: number;
  /** Rough 0..1 strength of the pulse; below ~0.15 the guess is shaky. */
  readonly confidence: number;
}

export interface DetectOptions {
  readonly minBpm?: number;
  readonly maxBpm?: number;
  /** Only the first this many seconds are analysed. */
  readonly maxSeconds?: number;
}

const ENV_RATE = 200; // envelope frames per second
const LOW_HZ = 150;

/** Onset strength at ENV_RATE frames per second. `channels` are mixed to mono. */
export function onsetEnvelope(channels: readonly Float32Array[], sampleRate: number, maxSeconds = 180): Float32Array {
  const total = Math.min(channels[0]?.length ?? 0, Math.floor(maxSeconds * sampleRate));
  const hop = sampleRate / ENV_RATE;
  const frames = Math.floor(total / hop);
  const full = new Float32Array(frames);
  const low = new Float32Array(frames);
  const a = Math.exp((-2 * Math.PI * LOW_HZ) / sampleRate);
  let lp = 0;
  const scale = 1 / channels.length;
  for (let f = 0; f < frames; f++) {
    const s0 = Math.floor(f * hop);
    const s1 = Math.floor((f + 1) * hop);
    let e = 0;
    let el = 0;
    for (let i = s0; i < s1; i++) {
      let x = 0;
      for (const ch of channels) x += ch[i];
      x *= scale;
      lp = a * lp + (1 - a) * x;
      e += x * x;
      el += lp * lp;
    }
    full[f] = e;
    low[f] = el;
  }
  const norm = (arr: Float32Array): void => {
    let mean = 0;
    for (const v of arr) mean += v;
    mean = mean / Math.max(1, arr.length) || 1e-12;
    for (let i = 0; i < arr.length; i++) arr[i] = Math.log(1 + (100 * arr[i]) / mean);
  };
  norm(full);
  norm(low);
  const onset = new Float32Array(frames);
  for (let f = 1; f < frames; f++) {
    onset[f] = Math.max(0, full[f] - full[f - 1]) + Math.max(0, low[f] - low[f - 1]);
  }
  return removeRunningMean(onset, Math.round(ENV_RATE * 0.25));
}

function removeRunningMean(x: Float32Array, half: number): Float32Array {
  const out = new Float32Array(x.length);
  let sum = 0;
  let lo = 0;
  let hi = -1;
  for (let i = 0; i < x.length; i++) {
    while (hi < Math.min(x.length - 1, i + half)) sum += x[++hi];
    while (lo < i - half) sum -= x[lo++];
    out[i] = Math.max(0, x[i] - sum / (hi - lo + 1));
  }
  return out;
}

const sample = (env: Float32Array, pos: number): number => {
  const i = Math.floor(pos);
  const t = pos - i;
  return i + 1 < env.length ? env[i] * (1 - t) + env[i + 1] * t : 0;
};

/** Best phase (frames) and mean envelope value on a comb with the given period. */
function comb(env: Float32Array, period: number): { phase: number; score: number } {
  let best = { phase: 0, score: -1 };
  for (let phase = 0; phase < period; phase += 1) {
    let sum = 0;
    let n = 0;
    for (let p = phase; p < env.length - 1; p += period) {
      sum += sample(env, p);
      n++;
    }
    const score = n ? sum / n : 0;
    if (score > best.score) best = { phase, score };
  }
  return best;
}

/** Gentle preference for tempos near 120 BPM, one octave wide. */
const tempoPrior = (bpm: number): number => Math.exp(-0.5 * (Math.log2(bpm / 120) / 1.0) ** 2);

export function detectBeatsFromEnvelope(env: Float32Array, opts: DetectOptions = {}): BeatGrid | null {
  const minBpm = opts.minBpm ?? 70;
  const maxBpm = opts.maxBpm ?? 180;
  if (env.length < ENV_RATE * 4) return null;
  let mean = 0;
  for (const v of env) mean += v;
  mean /= env.length;
  if (mean <= 1e-6) return null;

  const periodOf = (bpm: number): number => (ENV_RATE * 60) / bpm;
  let best = { bpm: 0, weighted: -1 };
  for (let bpm = minBpm; bpm <= maxBpm; bpm += 0.5) {
    const weighted = comb(env, periodOf(bpm)).score * tempoPrior(bpm);
    if (weighted > best.weighted) best = { bpm, weighted };
  }
  // Refine without the prior: inside half a BPM only the fit matters.
  let fine = { bpm: best.bpm, phase: 0, score: -1 };
  for (let bpm = best.bpm - 0.6; bpm <= best.bpm + 0.6; bpm += 0.02) {
    const c = comb(env, periodOf(bpm));
    if (c.score > fine.score) fine = { bpm, phase: c.phase, score: c.score };
  }
  // Sub-frame phase: centre of mass around the best tap position.
  const period = periodOf(fine.bpm);
  let wsum = 0;
  let psum = 0;
  for (let d = -2; d <= 2; d++) {
    let s = 0;
    for (let p = fine.phase + d; p < env.length - 1; p += period) if (p >= 0) s += sample(env, p);
    wsum += s;
    psum += s * d;
  }
  const phase = fine.phase + (wsum > 0 ? psum / wsum : 0);
  // The onset of a frame sits mid-frame.
  const offset = (((phase + 0.5) % period) + period) % period / ENV_RATE;
  const confidence = Math.max(0, Math.min(1, (fine.score / mean - 1) / 4));
  return { bpm: Math.round(fine.bpm * 100) / 100, offset, confidence };
}

export function detectBeats(channels: readonly Float32Array[], sampleRate: number, opts: DetectOptions = {}): BeatGrid | null {
  if (!channels.length || sampleRate <= 0) return null;
  return detectBeatsFromEnvelope(onsetEnvelope(channels, sampleRate, opts.maxSeconds), opts);
}
