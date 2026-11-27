// Acoustic-ish melodic voices: FM electric piano, vibraphone, plucked upright bass
// (Karplus-Strong), Harmon-muted horn and a filtered saw stab. Notes write into a stereo bus and,
// optionally, into a mono effect send.
import { fadeOutTail, midiHz, rng, sinCycle, Svf, tailFadeSamples, type Bus, type Samples } from './dsp';

export interface NoteOut {
  readonly bus: Bus;
  readonly send: Samples | null;
  readonly sendAmt: number;
}

const wrapIdx = (i: number, len: number): number => (i < len ? i : i - len);

/**
 * FM electric piano note as a mono one-shot (tine bark, velocity-dependent brightness), so a track
 * can cache identical notes and stamp them. Apply tremolo afterwards with `autoPanInto`.
 */
export function rhodesShot(sr: number, midi: number, seconds: number, vel: number): Samples {
  const f = midiHz(midi);
  const release = 0.3;
  const n = Math.max(1, Math.floor((seconds + release) * sr));
  const out = new Float32Array(n);
  const inc = f / sr;
  const tineInc = (f * 7.02) / sr;
  const decay = Math.exp(-1 / ((midi < 55 ? 2.4 : 1.7) * sr));
  const idxDecay = Math.exp(-1 / (0.35 * sr));
  const tineDecay = Math.exp(-1 / (0.025 * sr));
  const relK = Math.exp(-1 / (0.09 * sr));
  const off = Math.floor(seconds * sr);
  const attack = 0.002 * sr;
  let env = 0.28 * vel;
  let idx = 0.9 + 1.3 * vel;
  let tine = 0.22 * vel;
  for (let i = 0; i < n; i++) {
    const ph = i * inc;
    const mod = sinCycle(ph) * idx * 0.16;
    const bark = tine > 1e-4 ? sinCycle(i * tineInc) * tine : 0;
    out[i] = (sinCycle(ph + mod) + bark) * env * (i < attack ? i / attack : 1);
    env *= i < off ? decay : relK;
    idx = 0.25 + (idx - 0.25) * idxDecay;
    tine *= tineDecay;
  }
  fadeOutTail(out, sr);
  return out;
}

/**
 * Auto-pan tremolo from a mono buffer into a stereo bus, phase tied to song time so a loop whose
 * length is a whole number of cycles stays seamless. Also feeds an optional effect send.
 */
export function autoPanInto(mono: Samples, o: NoteOut, sr: number, rate: number, depth: number): void {
  const { l, r } = o.bus;
  const block = 32;
  for (let i0 = 0; i0 < mono.length; i0 += block) {
    const p = depth * sinCycle(((i0 + block / 2) / sr) * rate);
    const end = Math.min(mono.length, i0 + block);
    for (let i = i0; i < end; i++) {
      const v = mono[i];
      l[i] += v * (1 - p);
      r[i] += v * (1 + p);
    }
  }
  if (o.send) for (let i = 0; i < mono.length; i++) o.send[i] += mono[i] * o.sendAmt;
}

/** Vibraphone bar: fundamental, the tuned 4th partial, soft mallet and motor tremolo. */
export function vibesNote(o: NoteOut, start: number, sr: number, midi: number, seconds: number, gain: number, pan: number): void {
  const len = o.bus.l.length;
  const f = midiHz(midi);
  const ring = Math.max(seconds, 0.6) + 0.9;
  const n = Math.min(len, Math.floor(ring * sr));
  const decay = Math.exp(-1 / (1.5 * sr));
  const pDecay = Math.exp(-1 / (0.12 * sr));
  const damp = Math.exp(-1 / (0.18 * sr));
  const off = Math.floor((seconds + 0.25) * sr);
  const gl = 0.7071 * (1 - pan);
  const gr = 0.7071 * (1 + pan);
  let env = gain;
  let part = 0.35;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const motor = 1 - 0.28 * (0.5 + 0.5 * sinCycle(t * 5.4));
    const v = (sinCycle(t * f) + part * sinCycle(t * f * 3.98)) * env * motor * Math.min(1, i / (0.003 * sr));
    env *= i < off ? decay : damp;
    part *= pDecay;
    const at = wrapIdx(start + i, len);
    o.bus.l[at] += v * gl;
    o.bus.r[at] += v * gr;
    if (o.send) o.send[at] += v * o.sendAmt;
  }
}

/** Plucked upright bass: Karplus-Strong string with a dark loop filter and a finger thump. */
export function uprightNote(o: NoteOut, start: number, sr: number, midi: number, seconds: number, gain: number, seed: number): void {
  const len = o.bus.l.length;
  const f = midiHz(midi);
  const period = Math.max(2, Math.round(sr / f));
  const line = new Float32Array(period);
  const rnd = rng(seed);
  // Soft excitation: low-passed noise blended with a half-sine pluck shape.
  let lp = 0;
  let mean = 0;
  for (let i = 0; i < period; i++) {
    lp += 0.25 * (rnd() - lp);
    line[i] = lp * 1.6 + 0.8 * Math.sin((Math.PI * i) / period);
    mean += line[i] / period;
  }
  // The string loop keeps whatever DC the pluck starts with; a zero-mean pluck keeps it centred.
  for (let i = 0; i < period; i++) line[i] -= mean;
  const body = new Svf(820, 0.8, sr);
  const ringOut = seconds + 0.08;
  const n = Math.min(len, Math.floor(ringOut * sr));
  const off = Math.floor(seconds * sr);
  const loss = 0.996;
  const dampLoss = 0.93;
  const fade = tailFadeSamples(n, sr);
  let j = 0;
  let prev = 0;
  for (let i = 0; i < n; i++) {
    const cur = line[j];
    const y = (i < off ? loss : dampLoss) * (0.42 * cur + 0.58 * prev);
    prev = cur;
    line[j] = y;
    j = j + 1 === period ? 0 : j + 1;
    const t = i / sr;
    const thump = t < 0.05 ? Math.sin(2 * Math.PI * f * t) * (1 - t / 0.05) * 0.5 : 0;
    const v = (body.run(cur) + thump) * gain * Math.min(1, i / (0.0015 * sr), (n - i) / fade);
    const at = wrapIdx(start + i, len);
    o.bus.l[at] += v * 0.7071;
    o.bus.r[at] += v * 0.7071;
    if (o.send) o.send[at] += v * o.sendAmt;
  }
}

/** Harmon-muted horn: band-limited saw through nasal formants, breath and late vibrato. */
export function hornNote(o: NoteOut, start: number, sr: number, midi: number, seconds: number, gain: number, pan: number, seed: number): void {
  const len = o.bus.l.length;
  const f = midiHz(midi);
  const n = Math.min(len, Math.floor((seconds + 0.12) * sr));
  const f1 = new Svf(1350, 3.2, sr);
  const f2 = new Svf(2600, 4, sr);
  const rnd = rng(seed);
  const gl = 0.7071 * (1 - pan);
  const gr = 0.7071 * (1 + pan);
  let ph = 0;
  let lp = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const vib = 1 + 0.006 * Math.min(1, Math.max(0, (t - 0.25) / 0.3)) * sinCycle(t * 5.1);
    ph += (f * vib) / sr;
    const saw = 2 * (ph - Math.floor(ph)) - 1;
    lp += 0.35 * (saw - lp);
    const x = lp + rnd() * 0.04;
    f1.run(x);
    f2.run(x);
    const swell = Math.min(1, t / 0.06) * (t > seconds ? Math.max(0, 1 - (t - seconds) / 0.12) : 1);
    const v = (f1.band * 0.8 + f2.band * 0.45) * swell * gain;
    const at = wrapIdx(start + i, len);
    o.bus.l[at] += v * gl;
    o.bus.r[at] += v * gr;
    if (o.send) o.send[at] += v * o.sendAmt;
  }
}

/** Detuned saw chord stab through a resonant low-pass with its own short envelope. */
export function stabChord(
  o: NoteOut,
  start: number,
  sr: number,
  notes: readonly number[],
  seconds: number,
  gain: number,
  cutoff: number,
  pan: number,
): void {
  const len = o.bus.l.length;
  const n = Math.min(len, Math.floor((seconds + 0.05) * sr));
  const incs = notes.flatMap((m) => [(midiHz(m) * 0.996) / sr, (midiHz(m) * 1.004) / sr]);
  const ph = new Float64Array(incs.length);
  const filt = new Svf(cutoff, 2.2, sr);
  const envK = Math.exp(-1 / (seconds * 0.35 * sr));
  const gl = 0.7071 * (1 - pan);
  const gr = 0.7071 * (1 + pan);
  const scale = gain / incs.length;
  let env = 1;
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let k = 0; k < incs.length; k++) {
      ph[k] += incs[k];
      if (ph[k] >= 1) ph[k] -= 1;
      s += 2 * ph[k] - 1;
    }
    if ((i & 15) === 0) filt.set(cutoff * (0.35 + 0.9 * env), 2.2, sr);
    const tail = i / sr > seconds ? Math.max(0, 1 - (i / sr - seconds) / 0.05) : 1;
    const v = filt.run(s * scale) * env * tail * Math.min(1, i / (0.001 * sr));
    env *= envK;
    const at = wrapIdx(start + i, len);
    o.bus.l[at] += v * gl;
    o.bus.r[at] += v * gr;
    if (o.send) o.send[at] += v * o.sendAmt;
  }
}
