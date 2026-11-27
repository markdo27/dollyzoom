// Mastering for the built-in tracks: soft-clip glue, DC blocking, loudness normalisation to one
// integrated target and a true-peak limiter, all computed from the rendered song itself.
//
// A track is delivered as two layers that add up to the full mix sample for sample:
//   beat = drums and percussion only, with exactly the gain they have in the full mix
//   rest = full - beat (bass, harmony, leads, FX and their effects)
// Playing both layers in sync gives the full song; muting `rest` gives the beat stem, so the
// player can switch full <-> beat at any moment without a second render. The beat layer rides the
// full mix's gain curve, so switching stems only loses the other layers, never jumps in level.
//
// Loudness is a BS.1770-style integrated measure (K-weighting, 400 ms blocks with 75 % overlap,
// -70 LUFS absolute and -10 LU relative gates). Every track is matched to TARGET_LUFS; a look-ahead
// limiter on an inter-sample peak estimate keeps the result under PEAK_CEILING. Everything runs on
// the loop as a ring (filters warm up on the song's own tail, the limiter wraps), so the seam stays
// seamless.
import type { RawLayers } from './track-types';

export interface StereoData {
  readonly left: Float32Array<ArrayBuffer>;
  readonly right: Float32Array<ArrayBuffer>;
}

export interface TrackLayers {
  readonly beat: StereoData;
  readonly rest: StereoData;
}

/** -1 dBFS true-peak ceiling. */
export const PEAK_CEILING = 10 ** (-1 / 20);
/** Integrated loudness every built-in track is normalised to. */
export const TARGET_LUFS = -14;
/** Most gain reduction the limiter may use to reach the target; past it the track stays quieter. */
export const MAX_LIMITING_DB = 6;

const DC_HZ = 10;
const DC_WARMUP_SECONDS = 0.5;
/** Limiter control block: gains are computed per block and interpolated per sample. */
const LIMITER_BLOCK_SECONDS = 0.0007;
const LIMITER_ATTACK_SECONDS = 0.004;
const LIMITER_RELEASE_SECONDS = 0.12;
const LIMITER_ITERATIONS = 6;
const LOUDNESS_TOLERANCE_DB = 0.05;

const GATE_ABS_LUFS = -70;
const GATE_REL_LU = -10;
const SUB_BLOCK_SECONDS = 0.1; // four sub-blocks make one 400 ms gating block

// ---- Loudness ---------------------------------------------------------------------------------

/** Direct-form biquad coefficients (a0 normalised to 1). */
interface Biquad {
  readonly b0: number;
  readonly b1: number;
  readonly b2: number;
  readonly a1: number;
  readonly a2: number;
}

/** BS.1770 K-weighting (high shelf + RLB high-pass) for any sample rate. */
export function kWeighting(sr: number): readonly [Biquad, Biquad] {
  const shelfK = Math.tan((Math.PI * 1681.974450955533) / sr);
  const vh = 10 ** (3.999843853973347 / 20);
  const vb = vh ** 0.4996667741545416;
  const q1 = 0.7071752369554196;
  const s0 = 1 + shelfK / q1 + shelfK * shelfK;
  const shelf: Biquad = {
    b0: (vh + (vb * shelfK) / q1 + shelfK * shelfK) / s0,
    b1: (2 * (shelfK * shelfK - vh)) / s0,
    b2: (vh - (vb * shelfK) / q1 + shelfK * shelfK) / s0,
    a1: (2 * (shelfK * shelfK - 1)) / s0,
    a2: (1 - shelfK / q1 + shelfK * shelfK) / s0,
  };
  const hpK = Math.tan((Math.PI * 38.13547087602444) / sr);
  const q2 = 0.5003270373238773;
  const h0 = 1 + hpK / q2 + hpK * hpK;
  const highPass: Biquad = { b0: 1, b1: -2, b2: 1, a1: (2 * (hpK * hpK - 1)) / h0, a2: (1 - hpK / q2 + hpK * hpK) / h0 };
  return [shelf, highPass];
}

/** Streaming K-weighting filter for one channel. */
class KFilter {
  private readonly s: Biquad;
  private readonly h: Biquad;
  private x1 = 0;
  private x2 = 0;
  private y1 = 0;
  private y2 = 0;
  private z1 = 0;
  private z2 = 0;

  constructor(sr: number) {
    [this.s, this.h] = kWeighting(sr);
  }

  run(x: number): number {
    const s = this.s;
    const y = s.b0 * x + s.b1 * this.x1 + s.b2 * this.x2 - s.a1 * this.y1 - s.a2 * this.y2;
    this.x2 = this.x1;
    this.x1 = x;
    const h = this.h;
    const z = y - 2 * this.y1 + this.y2 - h.a1 * this.z1 - h.a2 * this.z2;
    this.y2 = this.y1;
    this.y1 = y;
    this.z2 = this.z1;
    this.z1 = z;
    return z;
  }
}

const toLufs = (meanSquare: number): number => (meanSquare > 0 ? -0.691 + 10 * Math.log10(meanSquare) : Number.NEGATIVE_INFINITY);

/**
 * Integrated loudness from 100 ms sub-block mean squares (K-weighted, summed over channels):
 * 400 ms blocks with a 100 ms hop, absolute and relative gates. -Infinity for silence.
 */
export function gatedLoudness(sub: ArrayLike<number>): number {
  const blocks: number[] = [];
  if (sub.length < 4) {
    let s = 0;
    for (let i = 0; i < sub.length; i++) s += sub[i];
    if (sub.length > 0) blocks.push(s / sub.length);
  }
  for (let i = 0; i + 4 <= sub.length; i++) blocks.push((sub[i] + sub[i + 1] + sub[i + 2] + sub[i + 3]) / 4);
  const loud = blocks.filter((e) => toLufs(e) > GATE_ABS_LUFS);
  if (loud.length === 0) return Number.NEGATIVE_INFINITY;
  const mean = loud.reduce((a, b) => a + b, 0) / loud.length;
  const rel = toLufs(mean) + GATE_REL_LU;
  const gated = loud.filter((e) => toLufs(e) > rel);
  return toLufs(gated.reduce((a, b) => a + b, 0) / gated.length);
}

/** Integrated loudness (LUFS) of a stereo buffer. */
export function measureLufs(left: Float32Array, right: Float32Array, sampleRate: number): number {
  const fl = new KFilter(sampleRate);
  const fr = new KFilter(sampleRate);
  const hop = Math.max(1, Math.round(SUB_BLOCK_SECONDS * sampleRate));
  const sub: number[] = [];
  let acc = 0;
  let count = 0;
  for (let i = 0; i < left.length; i++) {
    const a = fl.run(left[i]);
    const b = fr.run(right[i]);
    acc += a * a + b * b;
    if (++count === hop) {
      sub.push(acc / hop);
      acc = 0;
      count = 0;
    }
  }
  if (count > hop / 2) sub.push(acc / count);
  return gatedLoudness(sub);
}

/** Integrated loudness as a linear amplitude (10^(LUFS / 20)); 0 for silence. */
export function measureLoudness(left: Float32Array, right: Float32Array, sampleRate: number): number {
  const l = measureLufs(left, right, sampleRate);
  return Number.isFinite(l) ? 10 ** (l / 20) : 0;
}

// ---- Peaks ------------------------------------------------------------------------------------

const PHASES = [0.25, 0.5, 0.75] as const;

/** Largest of |x[i]| and the cubic (Catmull-Rom) estimates between x[i] and x[i + 1], on a ring. */
function truePeakAt(x: Float32Array, i: number, n: number): number {
  const a = x[i === 0 ? n - 1 : i - 1];
  const b = x[i];
  const c = x[i + 1 < n ? i + 1 : i + 1 - n];
  const d = x[i + 2 < n ? i + 2 : i + 2 - n];
  let p = Math.abs(b);
  for (const t of PHASES) {
    const v = b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
    const av = Math.abs(v);
    if (av > p) p = av;
  }
  return p;
}

/** Estimated inter-sample peak of a stereo pair per limiter block. */
function blockTruePeaks(l: Float32Array, r: Float32Array, block: number, blocks: number): Float32Array {
  const n = l.length;
  const out = new Float32Array(blocks);
  for (let k = 0; k < blocks; k++) {
    const end = Math.min(n, (k + 1) * block);
    let p = 0;
    for (let i = k * block; i < end; i++) {
      // The cubic estimate is only worth computing next to a large sample.
      const ml = Math.abs(l[i]);
      const mr = Math.abs(r[i]);
      if (ml * 1.6 > p) p = Math.max(p, truePeakAt(l, i, n));
      if (mr * 1.6 > p) p = Math.max(p, truePeakAt(r, i, n));
    }
    out[k] = p;
  }
  return out;
}

/** Largest true-peak estimate of a stereo buffer (for checks and tests). */
export function truePeak(left: Float32Array, right: Float32Array): number {
  const n = left.length;
  let p = 0;
  for (let i = 0; i < n; i++) p = Math.max(p, truePeakAt(left, i, n), truePeakAt(right, i, n));
  return p;
}

// ---- Limiter ----------------------------------------------------------------------------------

interface LimiterShape {
  readonly attack: number; // blocks
  readonly release: number; // per-block release coefficient
}

/**
 * Per-block limiter gains (<= 1) on a ring so `peaks[k] * gain * makeup` stays under the ceiling:
 * forward minimum over the look-ahead, box-smoothed attack, one-pole release. Each stage can only
 * lower the gain, so the result never exceeds what a block needs.
 */
function limiterGains(peaks: Float32Array, makeup: number, s: LimiterShape): Float32Array {
  const nb = peaks.length;
  const need = new Float32Array(nb);
  for (let k = 0; k < nb; k++) need[k] = peaks[k] * makeup > PEAK_CEILING ? PEAK_CEILING / (peaks[k] * makeup) : 1;
  const a = Math.max(1, Math.min(s.attack, nb));
  const ahead = new Float32Array(nb);
  for (let k = 0; k < nb; k++) {
    let m = 1;
    for (let j = 0; j < a; j++) m = Math.min(m, need[(k + j) % nb]);
    ahead[k] = m;
  }
  const smooth = new Float32Array(nb);
  let sum = 0;
  for (let j = 0; j < a; j++) sum += ahead[(nb - j) % nb];
  for (let k = 0; k < nb; k++) {
    sum += ahead[k] - ahead[(k - a + nb * 2) % nb];
    smooth[k] = sum / a;
  }
  // Release: two laps round the ring so the state at the seam is the settled one.
  let g = 1;
  for (let lap = 0; lap < 2; lap++) {
    for (let k = 0; k < nb; k++) {
      g = Math.min(smooth[k], 1 - (1 - g) * s.release);
      smooth[k] = g;
    }
  }
  return smooth;
}

/** Gain at the start of block k: the lower of the two blocks it joins (per-sample gain interpolates). */
const edgeGain = (g: Float32Array, k: number): number => Math.min(g[k], g[k === 0 ? g.length - 1 : k - 1]);

/** Integrated loudness of the limited mix, from per-block K-weighted energies and block gains. */
function limitedLoudness(energy: Float64Array, lengths: Int32Array, gains: Float32Array, makeup: number, subBlocks: number): number {
  const nb = energy.length;
  const sub: number[] = [];
  let acc = 0;
  let len = 0;
  for (let k = 0; k < nb; k++) {
    const g = 0.5 * (edgeGain(gains, k) + edgeGain(gains, (k + 1) % nb)) * makeup;
    acc += energy[k] * g * g;
    len += lengths[k];
    if ((k + 1) % subBlocks === 0 || k === nb - 1) {
      sub.push(acc / Math.max(1, len));
      acc = 0;
      len = 0;
    }
  }
  return gatedLoudness(sub);
}

// ---- Mastering --------------------------------------------------------------------------------

/** One-pole DC blocker state for the four channels (full L/R, beat L/R). */
class DcBlock {
  private x1 = 0;
  private y1 = 0;
  constructor(private readonly r: number) {}
  run(x: number): number {
    const y = x - this.x1 + this.r * this.y1;
    this.x1 = x;
    this.y1 = y;
    return y;
  }
}

interface Glued {
  /** K-weighted energy of the full mix per limiter block. */
  readonly energy: Float64Array;
  readonly lengths: Int32Array;
}

/**
 * Pass 1: glue both mixes (full into the music bus, beat into the drum bus) with the same soft
 * clip, remove DC (filters warmed up on the loop's own tail) and meter the full mix per block.
 */
function glueAndMeter(raw: RawLayers, drive: number, sr: number, block: number, blocks: number): Glued {
  const { l: dl, r: dr } = raw.drums;
  const { l: ml, r: mr } = raw.music;
  const n = dl.length;
  const coef = 1 - (2 * Math.PI * DC_HZ) / sr;
  const dc = [new DcBlock(coef), new DcBlock(coef), new DcBlock(coef), new DcBlock(coef)];
  const warm = Math.min(n, Math.round(DC_WARMUP_SECONDS * sr));
  for (let i = n - warm; i < n; i++) {
    dc[0].run(Math.tanh((ml[i] + dl[i]) * drive));
    dc[1].run(Math.tanh((mr[i] + dr[i]) * drive));
    dc[2].run(Math.tanh(dl[i] * drive));
    dc[3].run(Math.tanh(dr[i] * drive));
  }
  const kl = new KFilter(sr);
  const kr = new KFilter(sr);
  const energy = new Float64Array(blocks);
  const lengths = new Int32Array(blocks);
  for (let i = 0; i < n; i++) {
    const fl = dc[0].run(Math.tanh((ml[i] + dl[i]) * drive));
    const fr = dc[1].run(Math.tanh((mr[i] + dr[i]) * drive));
    dl[i] = dc[2].run(Math.tanh(dl[i] * drive));
    dr[i] = dc[3].run(Math.tanh(dr[i] * drive));
    ml[i] = fl;
    mr[i] = fr;
    const a = kl.run(fl);
    const b = kr.run(fr);
    const k = (i / block) | 0;
    energy[k] += a * a + b * b;
    lengths[k]++;
  }
  return { energy, lengths };
}

/** Finds the makeup gain that lands the limited full mix on TARGET_LUFS (within the limiting cap). */
function solveMakeup(g: Glued, peaks: Float32Array, shape: LimiterShape, subBlocks: number): { makeup: number; gains: Float32Array } {
  const flat = new Float32Array(peaks.length).fill(1);
  const start = limitedLoudness(g.energy, g.lengths, flat, 1, subBlocks);
  if (!Number.isFinite(start)) return { makeup: 1, gains: flat };
  let peak = 0;
  for (let k = 0; k < peaks.length; k++) peak = Math.max(peak, peaks[k]);
  const maxMakeup = peak > 0 ? (PEAK_CEILING / peak) * 10 ** (MAX_LIMITING_DB / 20) : 1;
  let makeup = Math.min(maxMakeup, 10 ** ((TARGET_LUFS - start) / 20));
  let gains = limiterGains(peaks, makeup, shape);
  for (let it = 0; it < LIMITER_ITERATIONS; it++) {
    const err = TARGET_LUFS - limitedLoudness(g.energy, g.lengths, gains, makeup, subBlocks);
    if (Math.abs(err) < LOUDNESS_TOLERANCE_DB) break;
    const next = Math.min(maxMakeup, makeup * 10 ** (err / 20));
    if (next === makeup) break;
    makeup = next;
    gains = limiterGains(peaks, makeup, shape);
  }
  return { makeup, gains };
}

/** Masters raw layers in place and returns them as beat/rest layers (no new big buffers). */
export function masterLayers(raw: RawLayers, drive: number, sampleRate: number): TrackLayers {
  const sr = sampleRate;
  const { l: dl, r: dr } = raw.drums;
  const { l: ml, r: mr } = raw.music;
  const n = dl.length;
  const block = Math.max(4, Math.round(LIMITER_BLOCK_SECONDS * sr));
  const blocks = Math.max(1, Math.ceil(n / block));
  const shape: LimiterShape = {
    attack: Math.max(1, Math.round((LIMITER_ATTACK_SECONDS * sr) / block)),
    release: Math.exp(-block / (LIMITER_RELEASE_SECONDS * sr)),
  };
  const subBlocks = Math.max(1, Math.round((SUB_BLOCK_SECONDS * sr) / block));

  const glued = glueAndMeter(raw, drive, sr, block, blocks);
  const { makeup, gains } = solveMakeup(glued, blockTruePeaks(ml, mr, block, blocks), shape, subBlocks);

  // The beat layer shares the full mix's gain curve; only if a drum peak would poke over the
  // ceiling on its own (a cancellation in the full mix) does it get an extra safety gain there.
  const beatPeaks = blockTruePeaks(dl, dr, block, blocks);
  let beatSafe: Float32Array | null = null;
  for (let k = 0; k < blocks; k++) {
    if (beatPeaks[k] * makeup * gains[k] > PEAK_CEILING) {
      for (let j = 0; j < blocks; j++) beatPeaks[j] *= gains[j];
      beatSafe = limiterGains(beatPeaks, makeup, shape);
      break;
    }
  }

  // Pass 2: per-sample gain (linear between block edges), and the full mix becomes the residual.
  for (let k = 0; k < blocks; k++) {
    const s0 = k * block;
    const s1 = Math.min(n, s0 + block);
    const next = (k + 1) % blocks;
    const g0 = edgeGain(gains, k) * makeup;
    const g1 = edgeGain(gains, next) * makeup;
    const b0 = beatSafe ? edgeGain(beatSafe, k) : 1;
    const b1 = beatSafe ? edgeGain(beatSafe, next) : 1;
    const span = s1 - s0;
    for (let i = s0; i < s1; i++) {
      const u = (i - s0) / span;
      const g = g0 + (g1 - g0) * u;
      const gb = g * (b0 + (b1 - b0) * u);
      const bl = dl[i] * gb;
      const br = dr[i] * gb;
      dl[i] = bl;
      dr[i] = br;
      ml[i] = ml[i] * g - bl;
      mr[i] = mr[i] * g - br;
    }
  }
  return { beat: { left: dl, right: dr }, rest: { left: ml, right: mr } };
}

/**
 * The per-sample gain the master applies to the full mix (makeup times limiter), without the glue
 * saturation. Multiplying any raw part by it puts that part at its level in the mastered song, so
 * exported stems line up with the full mix. `raw` is not modified.
 */
export function masterGainCurve(raw: RawLayers, drive: number, sampleRate: number): Float32Array {
  const copy = (a: Float32Array): Float32Array<ArrayBuffer> => Float32Array.from(a);
  const work: RawLayers = {
    drums: { l: copy(raw.drums.l), r: copy(raw.drums.r) },
    music: { l: copy(raw.music.l), r: copy(raw.music.r) },
  };
  const sr = sampleRate;
  const n = work.drums.l.length;
  const block = Math.max(4, Math.round(LIMITER_BLOCK_SECONDS * sr));
  const blocks = Math.max(1, Math.ceil(n / block));
  const shape: LimiterShape = {
    attack: Math.max(1, Math.round((LIMITER_ATTACK_SECONDS * sr) / block)),
    release: Math.exp(-block / (LIMITER_RELEASE_SECONDS * sr)),
  };
  const subBlocks = Math.max(1, Math.round((SUB_BLOCK_SECONDS * sr) / block));
  const glued = glueAndMeter(work, drive, sr, block, blocks);
  const peaks = blockTruePeaks(work.music.l, work.music.r, block, blocks);
  const { makeup, gains } = solveMakeup(glued, peaks, shape, subBlocks);
  const out = new Float32Array(n);
  for (let k = 0; k < blocks; k++) {
    const s0 = k * block;
    const s1 = Math.min(n, s0 + block);
    const g0 = edgeGain(gains, k) * makeup;
    const g1 = edgeGain(gains, (k + 1) % blocks) * makeup;
    for (let i = s0; i < s1; i++) out[i] = g0 + ((g1 - g0) * (i - s0)) / (s1 - s0);
  }
  return out;
}
