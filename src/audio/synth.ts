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

import { createBus, scaleBus, type Bus } from './dsp';
import type { RawLayers, TrackModule, TrackSection } from './track-types';
import { arpPluck, bellPluck, hat, kick, leadNote, padChord, rim, riser, snare, synthBass } from './voices';

export type { TrackSection } from './track-types';

export const LOOP_BEATS = 128;

// Stem balance: the music sits level with the drums, so the beat stem is a clear step down.
const DRUM_LEVEL = 0.72;
const MUSIC_LEVEL = 1.25;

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
/** Renders the synthwave score as raw drum and music buses (no glue or normalising). */
export function renderSynthwaveLayers(bpm: number, sampleRate: number): RawLayers {
  const beat = 60 / bpm;
  const totalSamples = Math.round(LOOP_BEATS * beat * sampleRate);
  const drums = createBus(totalSamples);
  const out = createBus(totalSamples);
  const at = (b: number): number => Math.round(b * beat * sampleRate) % totalSamples;
  const sr = sampleRate;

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
    padChord(out, at(b), sr, chord, beat * 4.1, gain, cut);
  }

  // 2. Drums & Percussion per beat (keeping a clear beat-1 anchor from beat 0 onward).
  for (let b = 0; b < LOOP_BEATS; b++) drumBeat(drums, b, at, sr);

  // Sweeping noise riser into the Drop (beats 56..64) and a mini riser into Finale (beats 108..112).
  // Risers are FX, not percussion, so they sit in the music layer and leave the beat stem.
  riser(out, at(56), sr, beat * 8, 503);
  riser(out, at(108), sr, beat * 4, 607);

  // 3. Synth Bassline across the entire track.
  for (let bar = 0; bar < 32; bar++) bassBar(out, bar, at, sr, beat);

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
      arpPluck(out, at(b + step * 0.25), sr, note, beat * 0.3, gain, bright, pan);
    }
  }

  // 5. Melodic Voices (Verse bell motif, Drop noir synth lead, Bridge bell solo, Finale octave reprise).
  for (const base of [16, 32]) {
    for (const [off, note, len] of VERSE_MOTIF) bellPluck(out, at(base + off), sr, note, beat * len, 0.2, -0.28);
  }
  for (const [off, note, len] of DROP_MELODY) leadNote(out, at(64 + off), sr, note, beat * len, beat, 0.23, 0.16);
  for (const [off, note, len] of BRIDGE_MOTIF) bellPluck(out, at(96 + off), sr, note, beat * len, 0.26, 0.22);
  // Finale (12 beats of high-octane octave melody before the 4-beat outro).
  for (const [off, note, len] of DROP_MELODY) {
    if (off >= 12) break;
    leadNote(out, at(112 + off), sr, note, beat * len, beat, 0.22, -0.18);
    bellPluck(out, at(112 + off), sr, note + 12, beat * len, 0.12, 0.34);
  }
  scaleBus(drums, DRUM_LEVEL);
  scaleBus(out, MUSIC_LEVEL);
  return { drums, music: out };
}

type At = (b: number) => number;

/** One beat of the drum score. */
function drumBeat(out: Bus, b: number, at: At, sr: number): void {
  const inBar = b % 4;
  if (b < 16) {
    // Intro: deep muted pulse on every beat + delicate rim/hats entering bar 3.
    kick(out, at(b), sr, b < 8 ? 0.62 : 0.78, 0.55);
    if (b >= 8 && inBar % 2 === 1) rim(out, at(b), sr, 0.35, inBar === 1 ? -0.15 : 0.18);
    if (b >= 4) hat(out, at(b + 0.5), sr, b * 11 + 3, 0.12, false, -0.2);
  } else if (b < 48) {
    // Verse: clean dark synthwave groove.
    kick(out, at(b), sr, 0.92, 0.9);
    if (inBar % 2 === 1) snare(out, at(b), sr, b * 31 + 7, 0.85);
    hat(out, at(b + 0.5), sr, b * 13 + 3, 0.2, inBar === 3, -0.22);
    hat(out, at(b + 0.75), sr, b * 17 + 5, 0.08, false, 0.2);
    if (b === 47) snare(out, at(b + 0.5), sr, 991, 0.55);
  } else if (b < 64) {
    // Build-up: kick stays driving, snare roll tightens into beat 64.
    const u = (b - 48) / 16;
    kick(out, at(b), sr, 0.85, 0.85);
    if (b >= 56) {
      snare(out, at(b), sr, b * 19 + 1, 0.45 + 0.45 * u);
      snare(out, at(b + 0.5), sr, b * 23 + 2, 0.38 + 0.42 * u);
      if (b >= 60) {
        snare(out, at(b + 0.25), sr, b * 29 + 3, 0.35 + 0.35 * u);
        snare(out, at(b + 0.75), sr, b * 37 + 4, 0.35 + 0.4 * u);
      }
    } else if (inBar % 2 === 1) {
      snare(out, at(b), sr, b * 31 + 7, 0.75);
    }
    hat(out, at(b + 0.5), sr, b * 13 + 5, 0.22, false, -0.2);
  } else if (b < 96) {
    // Drop / Chorus: full punchy rhythm + syncopated hats + subtle ghost kicks.
    kick(out, at(b), sr, 1.0, 1.15);
    if (inBar === 3 && b % 8 === 7) kick(out, at(b + 0.75), sr, 0.55, 0.9);
    if (inBar % 2 === 1) snare(out, at(b), sr, b * 31 + 11, 1.0);
    hat(out, at(b + 0.25), sr, b * 7 + 1, 0.09, false, 0.25);
    hat(out, at(b + 0.5), sr, b * 13 + 3, 0.24, inBar === 1 || inBar === 3, -0.25);
    hat(out, at(b + 0.75), sr, b * 17 + 5, 0.11, false, 0.22);
  } else if (b < 112) {
    // Breakdown: half-time heartbeat kick + moody rim clicks + fill on final bar.
    if (inBar === 0 || inBar === 2) kick(out, at(b), sr, 0.72, 0.65);
    if (inBar === 2) rim(out, at(b), sr, 0.42, 0.2);
    if (b >= 104) hat(out, at(b + 0.5), sr, b * 13 + 9, 0.14, false, -0.18);
    if (b === 110) snare(out, at(b + 0.5), sr, 701, 0.65);
    if (b === 111) {
      snare(out, at(b), sr, 709, 0.78);
      snare(out, at(b + 0.5), sr, 719, 0.88);
      snare(out, at(b + 0.75), sr, 727, 0.72);
    }
  } else if (b < 124) {
    // Finale: full energy reprise.
    kick(out, at(b), sr, 1.0, 1.1);
    if (inBar % 2 === 1) snare(out, at(b), sr, b * 31 + 17, 1.0);
    hat(out, at(b + 0.5), sr, b * 13 + 3, 0.24, inBar === 3, -0.24);
    hat(out, at(b + 0.75), sr, b * 17 + 5, 0.11, false, 0.24);
  } else {
    // Outro (beats 124..128): smooth wind-down back into Intro beat 0.
    const fade = 1 - (b - 124) / 4;
    kick(out, at(b), sr, 0.72 * fade + 0.18, 0.6);
    hat(out, at(b + 0.5), sr, b * 13 + 7, 0.14 * fade, false, -0.15);
  }
}

/** One bar of the synth bassline. */
function bassBar(out: Bus, bar: number, at: At, sr: number, beat: number): void {
  const b = bar * 4;
  const root = (bar % 8 >= 4 ? ROOTS_B : ROOTS_A)[bar % 4];
  if (b < 16) {
    // Intro: warm sustained sub note on beat 0 and beat 2.5.
    synthBass(out, at(b), sr, root, beat * 1.8, 0.34, 0.4);
    if (b >= 8) synthBass(out, at(b + 2.5), sr, root, beat * 1.1, 0.28, 0.5);
  } else if (b < 48) {
    // Verse: rolling off-beat dark bass groove.
    for (const [off, shift, dur] of [[0.5, 0, 0.45], [1.5, 0, 0.45], [2.5, 12, 0.4], [3.5, 0, 0.45]] as const) {
      synthBass(out, at(b + off), sr, root + shift, beat * dur, 0.44, 0.9);
    }
  } else if (b < 64) {
    // Build-up: pulsing 8th-note synthwave bass opening up.
    const bright = 0.7 + ((b - 48) / 16) * 1.1;
    for (let i = 0; i < 8; i++) synthBass(out, at(b + i * 0.5), sr, root + (i % 2 === 1 ? 12 : 0), beat * 0.42, 0.4, bright);
  } else if (b < 96 || (b >= 112 && b < 124)) {
    // Drop & Finale: driving octave synthwave bass.
    for (let i = 0; i < 8; i++) synthBass(out, at(b + i * 0.5), sr, root + (i % 2 === 1 ? 12 : 0), beat * 0.44, 0.48, 1.35);
  } else if (b < 112) {
    // Breakdown: deep sustained sub bass.
    synthBass(out, at(b), sr, root, beat * 3.6, 0.38, 0.35);
  } else {
    // Outro.
    synthBass(out, at(b), sr, root, beat * 2.4, 0.32, 0.4);
  }
}

const SYNTHWAVE_DRIVE = 0.85;

/** Renders the full 128-beat structured stereo track at `bpm`, normalised cleanly to 0.8 peak. */
export function renderTrackStereo(bpm: number, sampleRate: number): [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>] {
  const { drums, music } = renderSynthwaveLayers(bpm, sampleRate);
  const l = music.l;
  const r = music.r;
  // Soft-clip glue + normalise safely to 0.8 peak.
  let peak = 0;
  for (let i = 0; i < l.length; i++) {
    l[i] = Math.tanh((l[i] + drums.l[i]) * SYNTHWAVE_DRIVE);
    r[i] = Math.tanh((r[i] + drums.r[i]) * SYNTHWAVE_DRIVE);
    peak = Math.max(peak, Math.abs(l[i]), Math.abs(r[i]));
  }
  if (peak > 0) {
    const s = 0.8 / peak;
    for (let i = 0; i < l.length; i++) {
      l[i] *= s;
      r[i] *= s;
    }
  }
  return [l, r];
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

export const SYNTHWAVE: TrackModule = {
  beats: LOOP_BEATS,
  sections: TRACK_SECTIONS,
  drive: 1.15, // a touch more glue than renderLoop so it sits level with the newer tracks
  render: renderSynthwaveLayers,
};
