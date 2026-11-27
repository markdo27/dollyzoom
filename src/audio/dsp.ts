// Small DSP toolkit shared by every built-in track: stereo buses, a seeded RNG, one-shot sample
// stamping and a few filters. Everything is deterministic, so a render is bit-reproducible.
//
// Filters keep internal state on purpose (per-sample DSP has to mutate to stay fast); every
// helper only ever writes into the bus it was handed.

export type Samples = Float32Array<ArrayBuffer>;

export interface Bus {
  readonly l: Samples;
  readonly r: Samples;
}

export const createBus = (length: number): Bus => ({ l: new Float32Array(length), r: new Float32Array(length) });

/** MIDI note number -> frequency in Hz (A4 = 69 = 440 Hz). */
export const midiHz = (n: number): number => 440 * 2 ** ((n - 69) / 12);

/** Deterministic LCG noise in [-1, 1). Same generator the original synthwave used. */
export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 31 - 1;
  };
}

/** Equal-power pan gains for pan in -1 (left) .. +1 (right). */
export function panGains(pan: number): readonly [number, number] {
  const a = ((Math.min(1, Math.max(-1, pan)) + 1) * Math.PI) / 4;
  return [Math.cos(a), Math.sin(a)];
}

/** Length of the fade every voice and one-shot gets at its end, seconds (a hard cut clicks). */
export const TAIL_FADE_SECONDS = 0.004;

/** Samples of end fade for a sound of `n` samples: TAIL_FADE_SECONDS, at most a quarter of it. */
export const tailFadeSamples = (n: number, sr: number): number => Math.max(1, Math.min(Math.floor(n / 4), Math.round(TAIL_FADE_SECONDS * sr)));

/**
 * Adds a mono sample stream into a stereo bus with pan, wrapping seamlessly past the loop end.
 * The last few milliseconds fade out, so a voice whose envelope has not decayed never clicks.
 */
export function addStereo(
  out: Bus,
  start: number,
  sr: number,
  seconds: number,
  pan: number,
  fn: (t: number) => number,
): void {
  const len = out.l.length;
  const n = Math.min(len, Math.floor(seconds * sr));
  const gl = Math.cos(((pan + 1) * Math.PI) / 4);
  const gr = Math.sin(((pan + 1) * Math.PI) / 4);
  const fade = tailFadeSamples(n, sr);
  const fadeFrom = n - fade;
  for (let i = 0; i < n; i++) {
    const v = i < fadeFrom ? fn(i / sr) : fn(i / sr) * ((n - i) / fade);
    const idx = (start + i) % len;
    out.l[idx] += v * gl;
    out.r[idx] += v * gr;
  }
}

/**
 * Renders a one-shot sound once, so a drum hit can be stamped many times without re-synthesis.
 * The end fades out over TAIL_FADE_SECONDS so a hit that is still ringing never clicks off.
 */
export function oneShot(sr: number, seconds: number, fn: (t: number, i: number) => number): Samples {
  const n = Math.max(1, Math.floor(seconds * sr));
  const s = new Float32Array(n);
  for (let i = 0; i < n; i++) s[i] = fn(i / sr, i);
  fadeOutTail(s, sr);
  return s;
}

/** Fades the last TAIL_FADE_SECONDS of a mono sound to zero, in place. */
export function fadeOutTail(s: Samples, sr: number): void {
  const n = s.length;
  const fade = tailFadeSamples(n, sr);
  for (let i = n - fade; i < n; i++) s[i] *= (n - i) / fade;
}

/** Mixes a pre-rendered mono one-shot into a bus with gain and pan, wrapping past the loop end. */
export function stamp(out: Bus, sample: Samples, start: number, gain: number, pan = 0): void {
  const len = out.l.length;
  const [gl, gr] = panGains(pan);
  const a = gain * gl;
  const b = gain * gr;
  const n = Math.min(sample.length, len);
  const s0 = ((start % len) + len) % len;
  const first = Math.min(n, len - s0);
  for (let i = 0; i < first; i++) {
    out.l[s0 + i] += sample[i] * a;
    out.r[s0 + i] += sample[i] * b;
  }
  for (let i = first; i < n; i++) {
    out.l[i - first] += sample[i] * a;
    out.r[i - first] += sample[i] * b;
  }
}

/** Scales a whole bus in place (per-track stem balance). */
export function scaleBus(bus: Bus, gain: number): void {
  for (let i = 0; i < bus.l.length; i++) {
    bus.l[i] *= gain;
    bus.r[i] *= gain;
  }
}

/** Mixes a mono one-shot into a mono send buffer (wrapping). */
export function stampMono(out: Samples, sample: Samples, start: number, gain: number): void {
  const len = out.length;
  const n = Math.min(sample.length, len);
  const s0 = ((start % len) + len) % len;
  for (let i = 0; i < n; i++) {
    const idx = s0 + i < len ? s0 + i : s0 + i - len;
    out[idx] += sample[i] * gain;
  }
}

/** Cheap tanh-shaped soft clipper (exact at 0, saturates to +-1). */
export function softClip(x: number): number {
  if (x <= -3) return -1;
  if (x >= 3) return 1;
  const x2 = x * x;
  return (x * (27 + x2)) / (27 + 9 * x2);
}

/** One-pole low-pass coefficient for `hz` at sample rate `sr`. */
export const onePole = (hz: number, sr: number): number => Math.exp((-2 * Math.PI * hz) / sr);

/** Topology-preserving state-variable filter (stable at any cutoff). */
export class Svf {
  low = 0;
  band = 0;
  high = 0;
  private ic1 = 0;
  private ic2 = 0;
  private a1 = 0;
  private a2 = 0;
  private a3 = 0;
  private k = 1;

  constructor(hz: number, q: number, sr: number) {
    this.set(hz, q, sr);
  }

  set(hz: number, q: number, sr: number): void {
    const g = Math.tan((Math.PI * Math.min(hz, sr * 0.45)) / sr);
    this.k = 1 / Math.max(0.05, q);
    this.a1 = 1 / (1 + g * (g + this.k));
    this.a2 = g * this.a1;
    this.a3 = g * this.a2;
  }

  /** Processes one sample; returns the low-pass output and updates band/high. */
  run(x: number): number {
    const v3 = x - this.ic2;
    const v1 = this.a1 * this.ic1 + this.a2 * v3;
    const v2 = this.ic2 + this.a2 * this.ic1 + this.a3 * v3;
    this.ic1 = 2 * v1 - this.ic1;
    this.ic2 = 2 * v2 - this.ic2;
    this.low = v2;
    this.band = v1;
    this.high = x - this.k * v1 - v2;
    return v2;
  }
}

/** Beat -> sample index helper bound to one tempo and buffer length (wraps). */
export function beatClock(bpm: number, sr: number, beats: number): { readonly beatSec: number; readonly total: number; at(b: number): number } {
  const beatSec = 60 / bpm;
  const total = Math.round(beats * beatSec * sr);
  return {
    beatSec,
    total,
    at: (b: number) => ((Math.round(b * beatSec * sr) % total) + total) % total,
  };
}

const SINE_SIZE = 4096;
const SINE_TABLE: Float32Array = (() => {
  const t = new Float32Array(SINE_SIZE + 1);
  for (let i = 0; i <= SINE_SIZE; i++) t[i] = Math.sin((2 * Math.PI * i) / SINE_SIZE);
  return t;
})();

/** Table sine of a phase in cycles (any real number), linear interpolation. */
export function sinCycle(phase: number): number {
  const p = (phase - Math.floor(phase)) * SINE_SIZE;
  const i = p | 0;
  const f = p - i;
  return SINE_TABLE[i] + (SINE_TABLE[i + 1] - SINE_TABLE[i]) * f;
}
