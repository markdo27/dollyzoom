// Voices of the original synthwave track, moved here unchanged so other tracks can reuse them.
// Each voice synthesises one note or hit straight into a stereo bus at a sample offset.
import { addStereo, midiHz, rng as noise, type Bus as Stereo } from './dsp';

// ---- Drum & percussion voices ---------------------------------------------------------------

export function kick(out: Stereo, start: number, sr: number, gain = 1, punch = 1): void {
  let phase = 0;
  addStereo(out, start, sr, 0.44, 0, (t) => {
    const f = 43 + 115 * punch * Math.exp(-t / 0.032);
    phase += (2 * Math.PI * f) / sr;
    const body = Math.sin(phase) * Math.exp(-t / 0.165);
    const click = punch * 0.25 * Math.sin(2 * Math.PI * 1400 * t) * Math.exp(-t / 0.005);
    return gain * 0.9 * (body + click);
  });
}

export function snare(out: Stereo, start: number, sr: number, seed: number, gain = 1): void {
  const rnd = noise(seed);
  let prev = 0;
  let lp = 0;
  addStereo(out, start, sr, 0.28, 0.04, (t) => {
    const x = rnd();
    const hp = x - prev;
    prev = x;
    lp = 0.65 * lp + 0.35 * hp;
    const snap = t < 0.025 ? 0.65 + 0.35 * Math.sin(t * 2 * Math.PI * 120) : 1;
    const tone = Math.sin(2 * Math.PI * (185 - 45 * Math.min(1, t / 0.08)) * t) * Math.exp(-t / 0.055);
    return gain * (0.42 * lp * snap * Math.exp(-t / 0.085) + 0.26 * tone);
  });
}

export function rim(out: Stereo, start: number, sr: number, gain = 0.35, pan = 0.15): void {
  addStereo(out, start, sr, 0.06, pan, (t) => {
    const v = Math.sin(2 * Math.PI * 480 * t) + 0.6 * Math.sin(2 * Math.PI * 1140 * t);
    return gain * 0.45 * v * Math.exp(-t / 0.014);
  });
}

export function hat(out: Stereo, start: number, sr: number, seed: number, gain: number, open = false, pan = -0.18): void {
  const rnd = noise(seed);
  let prev = 0;
  const dur = open ? 0.22 : 0.07;
  const decay = open ? 0.075 : 0.016;
  addStereo(out, start, sr, dur, pan, (t) => {
    const x = rnd();
    const hp = x - prev;
    prev = x;
    return gain * hp * Math.exp(-t / decay);
  });
}

export function riser(out: Stereo, start: number, sr: number, seconds: number, seed: number): void {
  const rnd = noise(seed);
  let lp = 0;
  let prev = 0;
  addStereo(out, start, sr, seconds, 0, (t) => {
    const u = Math.min(1, t / seconds);
    const x = rnd();
    const hp = x - prev;
    prev = x;
    const alpha = 0.96 - 0.85 * u * u;
    lp = alpha * lp + (1 - alpha) * hp;
    const env = u * u * (u > 0.96 ? (1 - u) / 0.04 : 1);
    return 0.36 * lp * env;
  });
}

// ---- Melodic & harmonic synth voices --------------------------------------------------------

/** Warm filtered sawtooth bass with punchy filter envelope. */
export function synthBass(out: Stereo, start: number, sr: number, midi: number, seconds: number, gain = 0.45, bright = 1): void {
  const f = midiHz(midi);
  let lp = 0;
  let ph1 = 0;
  let ph2 = 0;
  const d1 = f / sr;
  const d2 = (f * 1.003) / sr;
  addStereo(out, start, sr, seconds, 0, (t) => {
    ph1 = (ph1 + d1) % 1;
    ph2 = (ph2 + d2) % 1;
    const saw = (ph1 + ph2 - 1) * 0.9;
    const sub = Math.sin(2 * Math.PI * ph1) * 0.5;
    const cut = 180 + (480 * bright) * Math.exp(-t / 0.14);
    const a = Math.exp((-2 * Math.PI * cut) / sr);
    lp = a * lp + (1 - a) * saw;
    const atk = Math.min(1, t / 0.005);
    const rel = t > seconds - 0.03 ? Math.max(0, (seconds - t) / 0.03) : 1;
    return gain * (lp + sub * 0.55) * atk * rel;
  });
}

/** Lush stereo-widened atmospheric pad chord (3-4 notes, slow attack & release). */
export function padChord(
  out: Stereo,
  start: number,
  sr: number,
  notes: readonly number[],
  seconds: number,
  gain = 0.16,
  cutoff = 900,
): void {
  const freqs = notes.map(midiHz);
  const a = Math.exp((-2 * Math.PI * cutoff) / sr);
  let lpL = 0;
  let lpR = 0;
  const len = out.l.length;
  const n = Math.min(len, Math.floor(seconds * sr));
  const phL = new Float64Array(freqs.length);
  const phR = new Float64Array(freqs.length);
  const incL = freqs.map((f, i) => (f * (1 - 0.0022 * (i % 2 === 0 ? 1 : -1))) / sr);
  const incR = freqs.map((f, i) => (f * (1 + 0.0026 * (i % 2 === 0 ? 1 : -1))) / sr);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    let sL = 0;
    let sR = 0;
    for (let k = 0; k < freqs.length; k++) {
      phL[k] = (phL[k] + incL[k]) % 1;
      phR[k] = (phR[k] + incR[k]) % 1;
      // Soft triangle + subtle saw harmonics for cinematic warmth.
      const triL = 1 - 4 * Math.abs(phL[k] - 0.5);
      const triR = 1 - 4 * Math.abs(phR[k] - 0.5);
      sL += triL * 0.7 + (2 * phL[k] - 1) * 0.3;
      sR += triR * 0.7 + (2 * phR[k] - 1) * 0.3;
    }
    lpL = a * lpL + (1 - a) * (sL / freqs.length);
    lpR = a * lpR + (1 - a) * (sR / freqs.length);
    const atk = Math.min(1, t / 0.35);
    const rel = t > seconds - 0.55 ? Math.max(0, (seconds - t) / 0.55) : 1;
    const env = atk * rel * gain;
    const idx = (start + i) % len;
    out.l[idx] += lpL * env;
    out.r[idx] += lpR * env;
  }
}

/** Plucked electric-piano / FM bell motif with stereo pan. */
export function bellPluck(out: Stereo, start: number, sr: number, midi: number, seconds: number, gain: number, pan: number): void {
  const f = midiHz(midi);
  addStereo(out, start, sr, seconds, pan, (t) => {
    const mod = 1.4 * Math.exp(-t / 0.09) * Math.sin(2 * Math.PI * f * 2 * t);
    const car = Math.sin(2 * Math.PI * f * t + mod);
    const overtone = 0.25 * Math.sin(2 * Math.PI * f * 3 * t) * Math.exp(-t / 0.05);
    const env = Math.min(1, t / 0.004) * Math.exp(-t / (seconds * 0.55));
    return gain * (car + overtone) * env;
  });
}

/** 16th-note analog synth arpeggio pluck with filter sweep. */
export function arpPluck(
  out: Stereo,
  start: number,
  sr: number,
  midi: number,
  seconds: number,
  gain: number,
  brightness: number,
  pan: number,
): void {
  const f = midiHz(midi);
  let lp = 0;
  let ph = 0;
  const inc = f / sr;
  addStereo(out, start, sr, seconds, pan, (t) => {
    ph = (ph + inc) % 1;
    const saw = 2 * ph - 1;
    const cut = 320 + 2600 * brightness * Math.exp(-t / 0.09);
    const a = Math.exp((-2 * Math.PI * cut) / sr);
    lp = a * lp + (1 - a) * saw;
    const env = Math.min(1, t / 0.003) * Math.exp(-t / Math.max(0.08, seconds * 0.65));
    return gain * lp * env;
  });
}

/** Expressive noir synth lead with gentle vibrato and stereo slapback echo. */
export function leadNote(
  out: Stereo,
  start: number,
  sr: number,
  midi: number,
  seconds: number,
  beatSec: number,
  gain = 0.24,
  pan = 0.12,
): void {
  const f = midiHz(midi);
  const renderVoice = (offsetSamples: number, g: number, p: number): void => {
    let lp = 0;
    let ph1 = 0;
    let ph2 = 0;
    const cut = 2100;
    const a = Math.exp((-2 * Math.PI * cut) / sr);
    addStereo(out, offsetSamples, sr, seconds + 0.08, p, (t) => {
      const vib = 1 + 0.0045 * Math.sin(2 * Math.PI * 5.2 * t) * Math.min(1, t / 0.18);
      ph1 = (ph1 + (f * vib) / sr) % 1;
      ph2 = (ph2 + (f * 1.005 * vib) / sr) % 1;
      const wave = (2 * ph1 - 1) * 0.55 + (2 * ph2 - 1) * 0.45;
      lp = a * lp + (1 - a) * wave;
      const atk = Math.min(1, t / 0.015);
      const rel = t > seconds ? Math.max(0, 1 - (t - seconds) / 0.08) : 1;
      return g * lp * atk * rel;
    });
  };
  renderVoice(start, gain, pan);
  // Dotted-eighth stereo delay tail for big nocturnal cinema space.
  const delay1 = Math.round(beatSec * 0.75 * sr);
  const delay2 = Math.round(beatSec * 1.5 * sr);
  renderVoice((start + delay1) % out.l.length, gain * 0.36, -pan * 1.8);
  renderVoice((start + delay2) % out.l.length, gain * 0.16, pan * 1.5);
}
