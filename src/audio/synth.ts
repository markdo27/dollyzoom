// Full-structure dark synthwave / neo-noir track (128 beats = 32 bars, 6 musical sections) rendered
// straight into stereo audio samples at any BPM so the picture and dancer stay sample-accurate.
//
// Structure (D minor, 4/4):
//   0..16   Intro      - dark Dm9 atmospheric pad, steady muted pulse, rim clicks
//  16..48   Verse      - deep kick, tight snare/clap, rolling bassline (Dm-Bb-F-C / Dm-Gm-Bb-A7), moody e-piano
//  48..64   Build-up   - opening 16th-note synth arp, rising tension snare roll, noise sweep
//  64..96   Drop       - full drums, octave synth bass, soaring noir synth lead, shimmering arp, chord stabs
//  96..112  Bridge     - atmospheric breakdown, half-time heartbeat, haunting bell melody, drum fill
// 112..128  Finale     - climactic reprise with octave counter-lead, smooth 4-beat filter-down outro

export const LOOP_BEATS = 128;

export interface TrackSection {
  readonly start: number;
  readonly end: number;
  readonly name: string;
}

export const TRACK_SECTIONS: readonly TrackSection[] = [
  { start: 0, end: 16, name: 'Intro' },
  { start: 16, end: 48, name: 'Verse' },
  { start: 48, end: 64, name: 'Build-up' },
  { start: 64, end: 96, name: 'Drop' },
  { start: 96, end: 112, name: 'Breakdown' },
  { start: 112, end: 128, name: 'Finale & Outro' },
];

/** Returns the active song section name at any beat position. */
export function sectionAt(beats: number): TrackSection {
  const b = Number.isFinite(beats) ? ((beats % LOOP_BEATS) + LOOP_BEATS) % LOOP_BEATS : 0;
  return TRACK_SECTIONS.find((s) => b >= s.start && b < s.end) ?? TRACK_SECTIONS[0];
}

/** Deterministic PRNG so every render is bit-reproducible. */
function noise(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 31 - 1;
  };
}

/** MIDI note number -> frequency in Hz (A4 = 69 = 440 Hz). */
const midiHz = (n: number): number => 440 * 2 ** ((n - 69) / 12);

interface Stereo {
  readonly l: Float32Array<ArrayBuffer>;
  readonly r: Float32Array<ArrayBuffer>;
}

/** Adds a mono sample stream into stereo buffers with pan (-1 left .. +1 right), wrapping seamlessly. */
function addStereo(
  out: Stereo,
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
  for (let i = 0; i < n; i++) {
    const v = fn(i / sr);
    const idx = (start + i) % len;
    out.l[idx] += v * gl;
    out.r[idx] += v * gr;
  }
}

// ---- Drum & percussion voices ---------------------------------------------------------------

function kick(out: Stereo, start: number, sr: number, gain = 1, punch = 1): void {
  let phase = 0;
  addStereo(out, start, sr, 0.44, 0, (t) => {
    const f = 43 + 115 * punch * Math.exp(-t / 0.032);
    phase += (2 * Math.PI * f) / sr;
    const body = Math.sin(phase) * Math.exp(-t / 0.165);
    const click = punch * 0.25 * Math.sin(2 * Math.PI * 1400 * t) * Math.exp(-t / 0.005);
    return gain * 0.9 * (body + click);
  });
}

function snare(out: Stereo, start: number, sr: number, seed: number, gain = 1): void {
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

function rim(out: Stereo, start: number, sr: number, gain = 0.35, pan = 0.15): void {
  addStereo(out, start, sr, 0.06, pan, (t) => {
    const v = Math.sin(2 * Math.PI * 480 * t) + 0.6 * Math.sin(2 * Math.PI * 1140 * t);
    return gain * 0.45 * v * Math.exp(-t / 0.014);
  });
}

function hat(out: Stereo, start: number, sr: number, seed: number, gain: number, open = false, pan = -0.18): void {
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

function riser(out: Stereo, start: number, sr: number, seconds: number, seed: number): void {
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
function synthBass(out: Stereo, start: number, sr: number, midi: number, seconds: number, gain = 0.45, bright = 1): void {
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
function padChord(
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
function bellPluck(out: Stereo, start: number, sr: number, midi: number, seconds: number, gain: number, pan: number): void {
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
function arpPluck(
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
function leadNote(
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

// ---- Musical score (D minor, 32 bars = 128 beats) -------------------------------------------

// 4-bar chord cycles (each chord lasts 4 beats = 1 bar).
const CHORDS_A: readonly (readonly number[])[] = [
  [50, 57, 60, 64], // Dm9
  [46, 53, 57, 60], // BbMaj9
  [45, 53, 57, 60], // F/A
  [48, 55, 60, 62], // Cadd9
];
const CHORDS_B: readonly (readonly number[])[] = [
  [50, 57, 60, 65], // Dm7
  [43, 50, 55, 58], // Gm7
  [46, 53, 58, 62], // BbMaj7
  [45, 52, 55, 61], // A7 (dominant turnaround!)
];

const ROOTS_A = [38, 34, 41, 36] as const; // D2, Bb1, F2, C2
const ROOTS_B = [38, 43, 34, 33] as const; // D2, G2, Bb1, A1

// 8-bar (32-beat) soaring noir melody for Drop & Finale: [beatOffset, midiNote, lengthBeats].
const DROP_MELODY: readonly (readonly [number, number, number])[] = [
  // Bars 1-2 (Dm -> Bb)
  [0, 74, 1.5], [1.5, 72, 0.5], [2, 69, 1.5], [3.5, 67, 0.5],
  [4, 65, 2.5], [6.5, 69, 0.75], [7.25, 72, 0.75],
  // Bars 3-4 (F -> C)
  [8, 74, 1.5], [9.5, 76, 0.5], [10, 77, 1.5], [11.5, 74, 0.5],
  [12, 72, 3.0], [15, 69, 1.0],
  // Bars 5-6 (Dm -> Gm)
  [16, 74, 1.5], [17.5, 77, 0.5], [18, 76, 1.5], [19.5, 74, 0.5],
  [20, 70, 2.0], [22, 74, 1.0], [23, 72, 1.0],
  // Bars 7-8 (Bb -> A7 resolution)
  [24, 69, 1.5], [25.5, 70, 0.5], [26, 72, 1.5], [27.5, 69, 0.5],
  [28, 67, 1.5], [29.5, 65, 0.5], [30, 64, 1.75],
];

// Sparse moody verse bell motif (16 beats, repeats twice).
const VERSE_MOTIF: readonly (readonly [number, number, number])[] = [
  [0, 69, 1.2], [2.5, 72, 1.0], [4, 70, 1.5], [7, 69, 0.9],
  [8, 65, 1.4], [10.5, 69, 1.0], [12, 67, 1.6], [14.5, 64, 1.2],
];

// Haunting breakdown bell phrase (16 beats).
const BRIDGE_MOTIF: readonly (readonly [number, number, number])[] = [
  [0, 74, 2.2], [3, 72, 1.5], [4.5, 69, 2.0], [7, 65, 1.8],
  [8, 67, 2.0], [10.5, 69, 1.5], [12, 72, 2.0], [14, 73, 1.8],
];

/** Renders the full 128-beat structured stereo track at `bpm`, normalised cleanly to 0.8 peak. */
export function renderTrackStereo(bpm: number, sampleRate: number): [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>] {
  const beat = 60 / bpm;
  const totalSamples = Math.round(LOOP_BEATS * beat * sampleRate);
  const out: Stereo = {
    l: new Float32Array(totalSamples),
    r: new Float32Array(totalSamples),
  };
  const at = (b: number): number => Math.round(b * beat * sampleRate) % totalSamples;

  // 1. Harmonic Pads (every 4 beats = 1 bar across all 32 bars).
  for (let bar = 0; bar < 32; bar++) {
    const b = bar * 4;
    const isB = bar % 8 >= 4;
    const chord = (isB ? CHORDS_B : CHORDS_A)[bar % 4];
    const isIntro = b < 16;
    const isBuild = b >= 48 && b < 64;
    const isDrop = (b >= 64 && b < 96) || (b >= 112 && b < 124);
    const isBridge = b >= 96 && b < 112;
    const isOutro = b >= 124;
    const cut = isIntro ? 520 : isBuild ? 650 + ((b - 48) / 16) * 900 : isDrop ? 1350 : isBridge ? 760 : isOutro ? 480 : 860;
    const gain = isDrop ? 0.17 : isBridge ? 0.2 : 0.14;
    padChord(out, at(b), sampleRate, chord, beat * 4.1, gain, cut);
  }

  // 2. Drums & Percussion per beat (keeping a clear beat-1 anchor from beat 0 onward!).
  for (let b = 0; b < LOOP_BEATS; b++) {
    const inBar = b % 4;
    if (b < 16) {
      // Intro: deep muted pulse on every beat + delicate rim/hats entering bar 3.
      kick(out, at(b), sampleRate, b < 8 ? 0.62 : 0.78, 0.55);
      if (b >= 8 && inBar % 2 === 1) rim(out, at(b), sampleRate, 0.35, inBar === 1 ? -0.15 : 0.18);
      if (b >= 4) hat(out, at(b + 0.5), sampleRate, b * 11 + 3, 0.12, false, -0.2);
    } else if (b < 48) {
      // Verse: clean dark synthwave groove.
      kick(out, at(b), sampleRate, 0.92, 0.9);
      if (inBar % 2 === 1) snare(out, at(b), sampleRate, b * 31 + 7, 0.85);
      hat(out, at(b + 0.5), sampleRate, b * 13 + 3, 0.2, inBar === 3, -0.22);
      hat(out, at(b + 0.75), sampleRate, b * 17 + 5, 0.08, false, 0.2);
      if (b === 47) snare(out, at(b + 0.5), sampleRate, 991, 0.55);
    } else if (b < 64) {
      // Build-up: kick stays driving, snare roll tightens into beat 64.
      const u = (b - 48) / 16;
      kick(out, at(b), sampleRate, 0.85, 0.85);
      if (b >= 56) {
        snare(out, at(b), sampleRate, b * 19 + 1, 0.45 + 0.45 * u);
        snare(out, at(b + 0.5), sampleRate, b * 23 + 2, 0.38 + 0.42 * u);
        if (b >= 60) {
          snare(out, at(b + 0.25), sampleRate, b * 29 + 3, 0.35 + 0.35 * u);
          snare(out, at(b + 0.75), sampleRate, b * 37 + 4, 0.35 + 0.4 * u);
        }
      } else if (inBar % 2 === 1) {
        snare(out, at(b), sampleRate, b * 31 + 7, 0.75);
      }
      hat(out, at(b + 0.5), sampleRate, b * 13 + 5, 0.22, false, -0.2);
    } else if (b < 96) {
      // Drop / Chorus: full punchy rhythm + syncopated hats + subtle ghost kicks.
      kick(out, at(b), sampleRate, 1.0, 1.15);
      if (inBar === 3 && b % 8 === 7) kick(out, at(b + 0.75), sampleRate, 0.55, 0.9);
      if (inBar % 2 === 1) snare(out, at(b), sampleRate, b * 31 + 11, 1.0);
      hat(out, at(b + 0.25), sampleRate, b * 7 + 1, 0.09, false, 0.25);
      hat(out, at(b + 0.5), sampleRate, b * 13 + 3, 0.24, inBar === 1 || inBar === 3, -0.25);
      hat(out, at(b + 0.75), sampleRate, b * 17 + 5, 0.11, false, 0.22);
    } else if (b < 112) {
      // Breakdown: half-time heartbeat kick + moody rim clicks + fill on final bar.
      if (inBar === 0 || inBar === 2) kick(out, at(b), sampleRate, 0.72, 0.65);
      if (inBar === 2) rim(out, at(b), sampleRate, 0.42, 0.2);
      if (b >= 104) hat(out, at(b + 0.5), sampleRate, b * 13 + 9, 0.14, false, -0.18);
      if (b === 110) snare(out, at(b + 0.5), sampleRate, 701, 0.65);
      if (b === 111) {
        snare(out, at(b), sampleRate, 709, 0.78);
        snare(out, at(b + 0.5), sampleRate, 719, 0.88);
        snare(out, at(b + 0.75), sampleRate, 727, 0.72);
      }
    } else if (b < 124) {
      // Finale: full energy reprise.
      kick(out, at(b), sampleRate, 1.0, 1.1);
      if (inBar % 2 === 1) snare(out, at(b), sampleRate, b * 31 + 17, 1.0);
      hat(out, at(b + 0.5), sampleRate, b * 13 + 3, 0.24, inBar === 3, -0.24);
      hat(out, at(b + 0.75), sampleRate, b * 17 + 5, 0.11, false, 0.24);
    } else {
      // Outro (beats 124..128): smooth wind-down back into Intro beat 0.
      const fade = 1 - (b - 124) / 4;
      kick(out, at(b), sampleRate, 0.72 * fade + 0.18, 0.6);
      hat(out, at(b + 0.5), sampleRate, b * 13 + 7, 0.14 * fade, false, -0.15);
    }
  }

  // Sweeping noise riser into the Drop (beats 56..64) and a mini riser into Finale (beats 108..112).
  riser(out, at(56), sampleRate, beat * 8, 503);
  riser(out, at(108), sampleRate, beat * 4, 607);

  // 3. Synth Bassline across the entire track.
  for (let bar = 0; bar < 32; bar++) {
    const b = bar * 4;
    const root = (bar % 8 >= 4 ? ROOTS_B : ROOTS_A)[bar % 4];
    if (b < 16) {
      // Intro: warm sustained sub note on beat 0 and beat 2.5.
      synthBass(out, at(b), sampleRate, root, beat * 1.8, 0.34, 0.4);
      if (b >= 8) synthBass(out, at(b + 2.5), sampleRate, root, beat * 1.1, 0.28, 0.5);
    } else if (b < 48) {
      // Verse: rolling off-beat dark bass groove.
      for (const [off, shift, dur] of [[0.5, 0, 0.45], [1.5, 0, 0.45], [2.5, 12, 0.4], [3.5, 0, 0.45]] as const) {
        synthBass(out, at(b + off), sampleRate, root + shift, beat * dur, 0.44, 0.9);
      }
    } else if (b < 64) {
      // Build-up: pulsing 8th-note synthwave bass opening up.
      const bright = 0.7 + ((b - 48) / 16) * 1.1;
      for (let i = 0; i < 8; i++) {
        synthBass(out, at(b + i * 0.5), sampleRate, root + (i % 2 === 1 ? 12 : 0), beat * 0.42, 0.4, bright);
      }
    } else if (b < 96 || (b >= 112 && b < 124)) {
      // Drop & Finale: driving octave synthwave bass!
      for (let i = 0; i < 8; i++) {
        const oct = i % 2 === 1 ? 12 : 0;
        synthBass(out, at(b + i * 0.5), sampleRate, root + oct, beat * 0.44, 0.48, 1.35);
      }
    } else if (b < 112) {
      // Breakdown: deep sustained sub bass.
      synthBass(out, at(b), sampleRate, root, beat * 3.6, 0.38, 0.35);
    } else {
      // Outro.
      synthBass(out, at(b), sampleRate, root, beat * 2.4, 0.32, 0.4);
    }
  }

  // 4. Shimmering 16th-note Stereo Arpeggio (Build-up, Drop, Finale).
  for (let bar = 12; bar < 31; bar++) {
    const b = bar * 4;
    if (b >= 96 && b < 112) continue; // silent in breakdown for contrast
    const chord = (bar % 8 >= 4 ? CHORDS_B : CHORDS_A)[bar % 4];
    const arpNotes = [chord[0] + 12, chord[1] + 12, chord[2] + 12, chord[3] + 12];
    const isBuild = b < 64;
    const bright = isBuild ? 0.25 + ((b - 48) / 16) * 0.75 : 0.95;
    const gain = isBuild ? 0.14 : 0.17;
    for (let step = 0; step < 16; step++) {
      const note = arpNotes[step % 4];
      const pan = step % 2 === 0 ? -0.45 : 0.45;
      arpPluck(out, at(b + step * 0.25), sampleRate, note, beat * 0.3, gain, bright, pan);
    }
  }

  // 5. Melodic Voices (Verse bell motif, Drop noir synth lead, Bridge bell solo, Finale octave reprise).
  for (const base of [16, 32]) {
    for (const [off, note, len] of VERSE_MOTIF) {
      bellPluck(out, at(base + off), sampleRate, note, beat * len, 0.2, -0.28);
    }
  }
  for (const [off, note, len] of DROP_MELODY) {
    leadNote(out, at(64 + off), sampleRate, note, beat * len, beat, 0.23, 0.16);
  }
  for (const [off, note, len] of BRIDGE_MOTIF) {
    bellPluck(out, at(96 + off), sampleRate, note, beat * len, 0.26, 0.22);
  }
  // Finale (12 beats of high-octane octave melody before the 4-beat outro).
  for (const [off, note, len] of DROP_MELODY) {
    if (off >= 12) break;
    leadNote(out, at(112 + off), sampleRate, note, beat * len, beat, 0.22, -0.18);
    bellPluck(out, at(112 + off), sampleRate, note + 12, beat * len, 0.12, 0.34);
  }

  // Soft-clip glue + normalise safely to 0.8 peak.
  let peak = 0;
  for (let i = 0; i < totalSamples; i++) {
    out.l[i] = Math.tanh(out.l[i] * 0.85);
    out.r[i] = Math.tanh(out.r[i] * 0.85);
    peak = Math.max(peak, Math.abs(out.l[i]), Math.abs(out.r[i]));
  }
  if (peak > 0) {
    const s = 0.8 / peak;
    for (let i = 0; i < totalSamples; i++) {
      out.l[i] *= s;
      out.r[i] *= s;
    }
  }
  return [out.l, out.r];
}

/** Mono mixdown of the full LOOP_BEATS track, normalised to 0.8 peak (used by tests & beat checks). */
export function renderLoop(bpm: number, sampleRate: number): Float32Array<ArrayBuffer> {
  const [l, r] = renderTrackStereo(bpm, sampleRate);
  const mono = new Float32Array(l.length);
  let peak = 0;
  for (let i = 0; i < l.length; i++) {
    const v = 0.5 * (l[i] + r[i]);
    mono[i] = v;
    peak = Math.max(peak, Math.abs(v));
  }
  if (peak > 0) {
    const s = 0.8 / peak;
    for (let i = 0; i < mono.length; i++) mono[i] *= s;
  }
  return mono;
}
