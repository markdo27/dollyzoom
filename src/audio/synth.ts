// A small built-in drum and bass loop, rendered straight into samples. Original pattern: four on the
// floor kick, claps on 2 and 4, off-beat hats and a plucked bass line. Being generated at the app's
// BPM, it is always exactly on the beat, so the picture never has to guess.

export const LOOP_BEATS = 8;

/** Deterministic noise so every render sounds the same. */
function noise(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 31 - 1;
  };
}

type Voice = (out: Float32Array, start: number, sr: number) => void;

/** Adds `fn(t)` for `seconds` from `start`, wrapping past the end so the loop is seamless. */
function addWrapped(out: Float32Array, start: number, sr: number, seconds: number, fn: (t: number) => number): void {
  const n = Math.floor(seconds * sr);
  for (let i = 0; i < n; i++) out[(start + i) % out.length] += fn(i / sr);
}

const kick: Voice = (out, start, sr) => {
  let phase = 0;
  addWrapped(out, start, sr, 0.45, (t) => {
    const f = 45 + 110 * Math.exp(-t / 0.035);
    phase += (2 * Math.PI * f) / sr;
    return 0.95 * Math.sin(phase) * Math.exp(-t / 0.16);
  });
};

const clap = (seed: number): Voice => (out, start, sr) => {
  const rnd = noise(seed);
  let prev = 0;
  addWrapped(out, start, sr, 0.25, (t) => {
    const x = rnd();
    const hp = x - prev; // crude high-pass keeps it bright
    prev = x;
    const bursts = t < 0.03 ? 0.6 + 0.4 * Math.sin(t * 2 * Math.PI * 100) : 1;
    return 0.32 * hp * bursts * Math.exp(-t / 0.07) + 0.12 * Math.sin(2 * Math.PI * 190 * t) * Math.exp(-t / 0.04);
  });
};

const hat = (seed: number, gain: number): Voice => (out, start, sr) => {
  const rnd = noise(seed);
  let prev = 0;
  addWrapped(out, start, sr, 0.08, (t) => {
    const x = rnd();
    const hp = x - prev;
    prev = x;
    return gain * hp * Math.exp(-t / 0.018);
  });
};

const bass = (freq: number, seconds: number): Voice => (out, start, sr) => {
  let lp = 0;
  const a = Math.exp((-2 * Math.PI * 420) / sr);
  addWrapped(out, start, sr, seconds, (t) => {
    const saw = 2 * ((freq * t) % 1) - 1;
    lp = a * lp + (1 - a) * saw;
    const env = Math.min(1, t / 0.004) * Math.exp(-t / 0.22);
    return 0.42 * lp * env;
  });
};

// Bass notes per half beat over the 8-beat loop (Hz, 0 = rest): A minor, moving to F then G.
const BASS = [
  0, 55, 0, 55, 0, 65.41, 0, 55,
  0, 43.65, 0, 43.65, 0, 49, 0, 49,
];

/** Renders LOOP_BEATS beats of mono audio at `bpm`, normalised to a safe peak. */
export function renderLoop(bpm: number, sampleRate: number): Float32Array<ArrayBuffer> {
  const beat = 60 / bpm;
  const out = new Float32Array(Math.round(LOOP_BEATS * beat * sampleRate));
  const at = (beats: number): number => Math.round(beats * beat * sampleRate) % out.length;
  for (let b = 0; b < LOOP_BEATS; b++) {
    kick(out, at(b), sampleRate);
    if (b % 2 === 1) clap(b * 31 + 7)(out, at(b), sampleRate);
    hat(b * 13 + 3, 0.22)(out, at(b + 0.5), sampleRate);
    hat(b * 17 + 5, 0.08)(out, at(b + 0.75), sampleRate);
  }
  BASS.forEach((f, i) => {
    if (f > 0) bass(f, beat * 0.45)(out, at(i / 2), sampleRate);
  });
  let peak = 0;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  if (peak > 0) for (let i = 0; i < out.length; i++) out[i] *= 0.8 / peak;
  return out;
}
