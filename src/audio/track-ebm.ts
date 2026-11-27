// EBM in D minor, the late-80s body-music sound (128 beats = 32 bars at ~122 BPM). The beat stem is
// a boxy drum-machine kick, the gated-reverb snare on 2 and 4, dry 16th hats, an anvil clank on the
// "and" of 4, hammer hits and tom fills. The full mix adds the sequenced 16th pulse bass with its
// octave pops (the backbone of the style), a buzzing pulse riff thrown into a delay in the hooks,
// a dark pad in the break and noise sweeps.
//
//   0..16   Intro     - kick and hats, the bass sequence fades in closed
//  16..48   Verse     - full drums, the bass opens bar by bar, anvil and hammer
//  48..64   Hook      - the riff on top, toms, crash, the bass wide open
//  64..80   Break     - kick out, dark pad, the riff alone in the delay, tom roll back in
//  80..112  Verse II  - everything back, the riff answers every second bar
// 112..128  Outro     - the riff drops, drums thin out to the intro
import { beatClock, createBus, scaleBus, stamp, stampMono, type Bus, type Samples } from './dsp';
import { crashShot, hatShot, type KickShape, kickShot, sweepShot } from './drums';
import { delayInto, duckBus, reverbInto } from './fx';
import { anvilShot, gatedSnareShot, hammerShot, KICK_EBM, pulseBass, pulseStab } from './industrial';
import type { NoteOut } from './keys';
import type { RawLayers, TrackModule, TrackSection } from './track-types';
import { padChord } from './voices';

const BEATS = 128;
const BARS = BEATS / 4;

export const EBM_SECTIONS: readonly TrackSection[] = [
  { start: 0, end: 16, name: 'Intro' },
  { start: 16, end: 48, name: 'Verse' },
  { start: 48, end: 64, name: 'Hook' },
  { start: 64, end: 80, name: 'Break' },
  { start: 80, end: 112, name: 'Verse II' },
  { start: 112, end: 128, name: 'Outro' },
];

const inBreak = (bar: number): boolean => bar >= 16 && bar < 20;
const inHook = (bar: number): boolean => bar >= 12 && bar < 16;
const inOutro = (bar: number): boolean => bar >= 28;
const kickOn = (bar: number): boolean => !inBreak(bar);

/** Bass root per bar: a four-bar turn D, D, Bb, C (MIDI, D2 = 38). */
const ROOTS: readonly number[] = [38, 38, 34, 36];
const rootAt = (bar: number): number => ROOTS[bar % 4];

/** The 16th sequence over the root: steady eighths, octave pops, a minor-third lift, a step down. */
const BASS_SEQ: readonly number[] = [0, 0, 12, 0, 0, 0, 12, 0, 0, 0, 12, 0, 3, 0, 12, -2];

/** One sequenced bass step of the song grid. */
export interface EbmBassStep {
  readonly step: number;
  readonly pitch: number;
  readonly gain: number;
  readonly bright: number;
}

/** The bass steps of one bar (empty where the bass rests). Pure, for tests and the renderer. */
export function ebmBassBar(bar: number): readonly EbmBassStep[] {
  if (bar < 2 || (inBreak(bar) && bar !== 19) || bar >= 31) return [];
  let bright: number;
  if (bar < 4) bright = 0.08 + 0.06 * (bar - 2);
  else if (bar < 12) bright = 0.22 + 0.06 * (bar - 4);
  else if (inHook(bar)) bright = 0.8;
  else if (inOutro(bar)) bright = 0.5 - 0.1 * (bar - 28);
  else bright = 0.55 + 0.25 * (0.5 - 0.5 * Math.cos((Math.PI * (bar % 8)) / 4));
  const gain = bar < 4 ? 0.2 + 0.05 * (bar - 2) : 0.32;
  const steps: EbmBassStep[] = [];
  for (let st = 0; st < 16; st++) {
    if (bar === 19 && st < 8) continue;
    const accent = st % 4 === 0 ? 1 : st % 2 === 0 ? 0.85 : 0.7;
    steps.push({ step: st, pitch: rootAt(bar) + BASS_SEQ[st], gain: gain * accent, bright });
  }
  return steps;
}

/** Riff in D minor: a call (two bars) of 16th positions and pitches, transposed with the bass turn. */
const RIFF_A: readonly (readonly [number, number])[] = [[0, 62], [3, 65], [6, 69], [8, 67], [10, 65], [14, 64]];
const RIFF_B: readonly (readonly [number, number])[] = [[0, 62], [3, 65], [6, 70], [10, 69], [12, 67], [13, 65]];

const riffOn = (bar: number): boolean => inHook(bar) || inBreak(bar) || (bar >= 20 && bar < 28 && bar % 2 === 1);

interface Kit {
  readonly kick: Samples;
  readonly snare: Samples;
  readonly chh: readonly Samples[];
  readonly ohh: Samples;
  readonly anvil: readonly Samples[];
  readonly hammer: Samples;
  readonly toms: readonly Samples[];
  readonly crash: Samples;
}

const tom = (from: number, to: number): KickShape => ({ from, to, sweep: 0.05, decay: 0.16, click: 0.15, drive: 1.6, length: 0.32 });

function makeKit(sr: number): Kit {
  return {
    kick: kickShot(sr, KICK_EBM, 201),
    snare: gatedSnareShot(sr, 202, 196),
    chh: [hatShot(sr, 203, 0.016, { bright: 8200 }), hatShot(sr, 204, 0.02, { bright: 7800 })],
    ohh: hatShot(sr, 205, 0.09, { length: 0.3, bright: 7000 }),
    anvil: [anvilShot(sr, 612, 0.22), anvilShot(sr, 523, 0.26)],
    hammer: hammerShot(sr, 206, 1900, 0.14),
    toms: [kickShot(sr, tom(260, 165), 207), kickShot(sr, tom(200, 125), 208), kickShot(sr, tom(150, 92), 209)],
    crash: crashShot(sr, 210),
  };
}

const HAT_LEVELS = [0.08, 0.04, 0.11, 0.04] as const;

interface DrumCtx {
  readonly out: Bus;
  readonly verb: Samples;
  readonly kit: Kit;
  readonly at: (b: number) => number;
}

function drumBar(c: DrumCtx, bar: number): void {
  const { out, kit, at } = c;
  const b0 = bar * 4;
  const pos = (st: number): number => at(b0 + st / 4);
  const outroThin = inOutro(bar) && bar >= 30;

  if (kickOn(bar)) for (let beat = 0; beat < 4; beat++) stamp(out, kit.kick, at(b0 + beat), 1);
  if (bar >= 2 && !inBreak(bar) && !outroThin) {
    stamp(out, kit.snare, pos(4), 0.62, 0.05);
    stamp(out, kit.snare, pos(12), 0.62, 0.05);
  }
  if (inBreak(bar) && bar >= 18) stamp(out, kit.snare, pos(12), 0.45, 0.05);
  // Dry 16th hats with the offbeat accent; an open hat on the last offbeat of the hook bars.
  if (!(inBreak(bar) && bar < 18)) {
    for (let st = 0; st < 16; st++) stamp(out, kit.chh[st % 2], pos(st), HAT_LEVELS[st % 4] * (bar < 1 ? 0.6 : 1), -0.2);
  }
  if (inHook(bar)) stamp(out, kit.ohh, pos(14), 0.13, 0.2);
  // Anvil on the "and" of 4, a second one on the "and" of 2 every other bar of the verses.
  if (bar >= 4 && !inBreak(bar) && !outroThin) {
    stamp(out, kit.anvil[bar % 2], pos(14), 0.2, 0.35);
    stampMono(c.verb, kit.anvil[bar % 2], pos(14), 0.12);
    if (bar % 2 === 1 && bar >= 8) stamp(out, kit.anvil[0], pos(6), 0.12, -0.35);
  }
  // Hammer on the backbeat 16th before the snare in the hook and the second verse.
  if (inHook(bar) || (bar >= 20 && bar < 28)) {
    stamp(out, kit.hammer, pos(11), 0.24, -0.3);
    stamp(out, kit.hammer, pos(15), 0.16, 0.3);
  }
  if (bar === 4 || bar === 12 || bar === 20) stamp(out, kit.crash, at(b0), 0.24, -0.1);
  drumFill(c, bar, pos);
}

/** Tom runs into each section change (high to low), the long one out of the break. */
function drumFill(c: DrumCtx, bar: number, pos: (st: number) => number): void {
  const { out, kit } = c;
  const run = (from: number, every: number, gain: number): void => {
    let k = 0;
    for (let st = from; st < 16; st += every, k++) {
      const t = kit.toms[Math.min(2, Math.floor((k * 3) / Math.max(1, (16 - from) / every)))];
      stamp(out, t, pos(st), gain, 0.4 - 0.4 * Math.min(2, k / 2));
      stampMono(c.verb, t, pos(st), gain * 0.3);
    }
  };
  if (bar === 3 || bar === 27) run(12, 1, 0.5);
  if (bar === 11 || bar === 15) run(8, 2, 0.55);
  if (bar === 19) run(0, 2, 0.5);
}

function bassBars(music: Bus, sr: number, beatSec: number, at: (b: number) => number): void {
  for (let bar = 0; bar < BARS; bar++) {
    for (const s of ebmBassBar(bar)) {
      pulseBass(music, at(bar * 4 + s.step / 4), sr, s.pitch, beatSec * 0.22, s.gain, s.bright);
    }
  }
}

function riffBars(out: NoteOut, sr: number, beatSec: number, at: (b: number) => number): void {
  for (let bar = 0; bar < BARS; bar++) {
    if (!riffOn(bar)) continue;
    const cell = bar % 2 === 0 ? RIFF_A : RIFF_B;
    const turn = rootAt(bar) - 38; // follow the bass turn: 0, 0, -4 (Bb), -2 (C)
    const gain = inBreak(bar) ? 0.16 : 0.22;
    const cutoff = inBreak(bar) ? 900 + 500 * (bar - 16) : 2400;
    for (const [st, pitch] of cell) {
      pulseStab(out, at(bar * 4 + st / 4), sr, [pitch + turn], beatSec * 0.3, gain, cutoff, st % 8 < 4 ? -0.25 : 0.25);
    }
  }
}

const PAD: readonly number[] = [50, 53, 57, 62]; // Dm
const PAD_BB: readonly number[] = [46, 53, 58, 62]; // Bb

function padBars(music: Bus, sr: number, beatSec: number, at: (b: number) => number): void {
  for (let bar = 16; bar < 20; bar++) {
    padChord(music, at(bar * 4), sr, bar % 4 === 2 ? PAD_BB : PAD, beatSec * 4.2, 0.3, 500 + 220 * (bar - 16));
  }
  for (let bar = 0; bar < 4; bar++) padChord(music, at(bar * 4), sr, PAD, beatSec * 4.2, 0.08 + 0.03 * bar, 380);
}

/** Music bus level against the drums: keeps the beat stem clearly below the full mix. */
const MUSIC_LEVEL = 1.2;
const DRUM_LEVEL = 0.5;

function renderEbm(bpm: number, sr: number): RawLayers {
  const { total, beatSec, at } = beatClock(bpm, sr, BEATS);
  const drums = createBus(total);
  const music = createBus(total);
  const echo = new Float32Array(total);
  const verb = new Float32Array(total);

  bassBars(music, sr, beatSec, at);
  riffBars({ bus: music, send: echo, sendAmt: 0.7 }, sr, beatSec, at);
  padBars(music, sr, beatSec, at);
  delayInto(echo, music, sr, { seconds: beatSec * 0.75, feedback: 0.45, wet: 0.45, tone: 2200, pingPong: true });
  stamp(music, sweepShot(sr, 211, beatSec * 8), at(40), 0.4);
  stamp(music, sweepShot(sr, 212, beatSec * 8), at(72), 0.45);
  duckBus(music, sr, beatSec, 0.3, Math.min(0.18, beatSec * 0.4), (b) => kickOn(Math.floor(b / 4)));
  scaleBus(music, MUSIC_LEVEL);

  const ctx: DrumCtx = { out: drums, verb, kit: makeKit(sr), at };
  for (let bar = 0; bar < BARS; bar++) drumBar(ctx, bar);
  reverbInto(verb, drums, sr, { size: 0.5, damp: 0.5, wet: 0.45, tail: 1 });
  scaleBus(drums, DRUM_LEVEL);
  return { drums, music };
}

export const EBM: TrackModule = { beats: BEATS, sections: EBM_SECTIONS, drive: 0.9, render: renderEbm };
