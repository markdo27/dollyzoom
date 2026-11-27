// Rolling, hypnotic peak-time techno in G minor (128 beats = 32 bars at ~136 BPM). The beat stem is
// a heavy kick with a bright click, swung 16th hats, offbeat open hats, a ride, a clap on 2 and 4 and
// a hard-groove loop of tuned toms and congas that turns every fourth bar. The full mix adds a
// rolling offbeat bass ducked hard under every kick, a 7-step FM bleep that rolls against the bar
// while its filter travels across the song, a Gm7 stab in ping-pong echoes, a Gm9 pad and risers.
//
//   0..16    Intro      - kick, offbeat hats, a lone low tom, swung closed hats creep in
//  16..32    Groove     - rolling bass, clap, the full tom and conga loop, the bleep fades in closed
//  32..64    Peak       - ghost bass 16ths, the bleep opens over 8 bars, ride, shaker, Gm7 stab
//  64..80    Breakdown  - kick and bass out, Gm9 pad, the bleep alone in long echoes, roll and riser
//  80..112   Drop       - everything back wide open, FM bleep brighter, octave bounce, a Cm turn
// 112..128   Outro      - bass and stab out, percussion thins back down to the intro
import { beatClock, createBus, scaleBus, stamp, stampMono, type Bus, type Samples } from './dsp';
import { clapShot, crashShot, hatShot, shakerShot, snareShot, sweepShot } from './drums';
import { delayInto, duckBus, reverbInto } from './fx';
import { stabChord, type NoteOut } from './keys';
import { bleepNote, congaShot, rollBass, rollingKickShot, tomShot } from './rolling';
import type { RawLayers, TrackModule, TrackSection } from './track-types';
import { padChord } from './voices';

const BEATS = 128;
const BARS = BEATS / 4;

export const ROLLING_SECTIONS: readonly TrackSection[] = [
  { start: 0, end: 16, name: 'Intro' },
  { start: 16, end: 32, name: 'Groove' },
  { start: 32, end: 64, name: 'Peak' },
  { start: 64, end: 80, name: 'Breakdown' },
  { start: 80, end: 112, name: 'Drop' },
  { start: 112, end: 128, name: 'Outro' },
];

const isBreakdown = (bar: number): boolean => bar >= 16 && bar < 20;
const isPeak = (bar: number): boolean => bar >= 8 && bar < 16;
const isDrop = (bar: number): boolean => bar >= 20 && bar < 28;
const isFull = (bar: number): boolean => isPeak(bar) || isDrop(bar);
const isOutro = (bar: number): boolean => bar >= 28;

/** Bars whose last beat drops the kick for a fill into the next phrase. */
const KICK_DROP_BARS: ReadonlySet<number> = new Set([7, 15, 27]);

/** Whether the kick (and so the sidechain duck) hits on whole beat `beat` of the song. */
export function kickAt(beat: number): boolean {
  const b = ((Math.floor(beat) % BEATS) + BEATS) % BEATS;
  const bar = Math.floor(b / 4);
  if (isBreakdown(bar)) return false;
  return !(KICK_DROP_BARS.has(bar) && b % 4 === 3);
}

/** Late push of every second 16th, in 16ths (0.14 is about 57 % swing). */
export const SWING = 0.14;
/** Beat offset of 16th step `st` inside a bar, the off-16ths pushed late by SWING. */
export const swungBeat = (st: number): number => (st + (st % 2 === 1 ? SWING : 0)) / 4;

/** Song key moves: G minor, with a turn to C minor in bars 4-5 of each drop phrase. */
const chordShift = (bar: number): number => (isDrop(bar) && bar % 8 >= 4 && bar % 8 < 6 ? 5 : 0);

const expLerp = (a: number, b: number, u: number): number => a * (b / a) ** Math.min(1, Math.max(0, u));
const cosLfo = (b: number, period: number): number => 0.5 - 0.5 * Math.cos((2 * Math.PI * b) / period);

/** The bleep's base cutoff across the song, Hz, at beat `b`. */
export function bleepCutoff(b: number): number {
  if (b < 32) return expLerp(380, 700, (b - 24) / 8);
  if (b < 64) return expLerp(700, 3200, (b - 32) / 32);
  if (b < 80) return expLerp(450, 5000, (b - 64) / 16);
  if (b < 112) return 2200 + 1500 * cosLfo(b - 80, 16);
  return expLerp(2200, 300, (b - 112) / 16);
}

// ---- Drums ------------------------------------------------------------------------------------

type PercVoice = 'low' | 'mid' | 'high' | 'conga' | 'congaHi';
type PercHit = readonly [step: number, voice: PercVoice, gain: number, pan: number];

interface Kit {
  readonly kick: Samples;
  readonly clap: Samples;
  readonly snare: Samples;
  readonly ohh: Samples;
  readonly chh: readonly Samples[];
  readonly ride: Samples;
  readonly crash: Samples;
  readonly shaker: Samples;
  readonly perc: Readonly<Record<PercVoice, Samples>>;
}

function makeKit(sr: number): Kit {
  return {
    kick: rollingKickShot(sr, 501),
    clap: clapShot(sr, 502),
    snare: snareShot(sr, 503, 210, 0.1),
    ohh: hatShot(sr, 504, 0.08, { length: 0.32, bright: 7800 }),
    chh: [hatShot(sr, 505, 0.018, { bright: 8800 }), hatShot(sr, 506, 0.026, { bright: 8200 })],
    ride: hatShot(sr, 507, 0.45, { tone: 3.4, noise: 0.25, length: 1.3, bright: 5600 }),
    crash: crashShot(sr, 508),
    shaker: shakerShot(sr, 509),
    perc: {
      low: tomShot(sr, 98, 0.16, 510), // G2
      mid: tomShot(sr, 131, 0.13, 511), // C3
      high: tomShot(sr, 175, 0.11, 512), // F3
      conga: congaShot(sr, 294, 513), // D4
      congaHi: congaShot(sr, 392, 514), // G4
    },
  };
}

/** Closed hat level per 16th inside a beat (the open hat owns the offbeat 8th). */
const CHH_LEVELS = [0.035, 0.06, 0, 0.05] as const;
const OPEN_HAT_STEPS = [2, 6, 10, 14] as const;

const PERC_INTRO: readonly PercHit[] = [[3, 'low', 0.26, -0.3], [10, 'low', 0.17, -0.3]];
const PERC_LOOP: readonly PercHit[] = [
  [3, 'low', 0.3, -0.3], [6, 'conga', 0.16, 0.5], [7, 'mid', 0.24, 0.25],
  [10, 'low', 0.2, -0.3], [11, 'congaHi', 0.13, 0.55], [14, 'mid', 0.2, 0.25],
];
/** Every fourth bar the loop turns: toms walk down across the second half of the bar. */
const PERC_TURN: readonly PercHit[] = [
  [3, 'low', 0.3, -0.3], [6, 'conga', 0.16, 0.5], [7, 'mid', 0.24, 0.25], [9, 'high', 0.18, 0.1],
  [11, 'congaHi', 0.14, 0.55], [12, 'high', 0.2, 0.1], [13, 'mid', 0.22, 0.25], [15, 'low', 0.26, -0.3],
];
const TOM_FILL: readonly PercHit[] = [[12, 'high', 0.24, 0.2], [13, 'high', 0.22, 0.1], [14, 'mid', 0.26, -0.1], [15, 'low', 0.3, -0.3]];

interface DrumCtx {
  readonly out: Bus;
  readonly verb: Samples;
  readonly kit: Kit;
  readonly at: (b: number) => number;
}

const posOf = (c: DrumCtx, bar: number) => (st: number): number => c.at(bar * 4 + swungBeat(st));

function kickBar(c: DrumCtx, bar: number): void {
  for (let beat = 0; beat < 4; beat++) if (kickAt(bar * 4 + beat)) stamp(c.out, c.kit.kick, c.at(bar * 4 + beat), 1);
}

function hatBar(c: DrumCtx, bar: number): void {
  const { out, kit } = c;
  const pos = posOf(c, bar);
  if (!isBreakdown(bar)) {
    const level = bar < 2 || bar >= 31 ? 0.11 : 0.16;
    for (const st of OPEN_HAT_STEPS) stamp(out, kit.ohh, pos(st), level, 0.18);
    if (isFull(bar) && bar % 8 === 7) stamp(out, kit.ohh, pos(15), 0.1, -0.3);
  }
  const closed = bar >= 2 && bar < 31 && !(bar >= 18 && bar < 20);
  if (closed) {
    const scale = bar < 4 ? 0.6 : isFull(bar) ? 1 : isBreakdown(bar) ? 0.5 : 0.85;
    for (let st = 0; st < 16; st++) {
      const g = CHH_LEVELS[st % 4] * scale;
      if (g > 0) stamp(out, kit.chh[st % 2], pos(st), g, -0.25);
    }
  }
  if ((bar >= 12 && bar < 16) || isDrop(bar)) {
    for (let st = 0; st < 16; st += 2) stamp(out, kit.ride, pos(st), st % 4 === 2 ? 0.07 : 0.045, 0.35);
    for (let st = 0; st < 16; st++) stamp(out, kit.shaker, pos(st), st % 2 === 1 ? 0.1 : 0.06, 0.3);
  }
}

function clapBar(c: DrumCtx, bar: number): void {
  if (bar < 4 || isBreakdown(bar) || bar >= 30) return;
  const { out, kit, verb } = c;
  const pos = posOf(c, bar);
  for (const st of [4, 12]) {
    stamp(out, kit.clap, pos(st), 0.4, 0.05);
    stampMono(verb, kit.clap, pos(st), 0.28);
    if (isDrop(bar)) stamp(out, kit.snare, pos(st), 0.12, -0.05);
  }
  if (isDrop(bar) && bar % 2 === 1) stamp(out, kit.clap, pos(15), 0.12, -0.15);
  if (isPeak(bar) && bar % 4 === 3) stamp(out, kit.clap, pos(14), 0.18, 0.15);
}

function percHits(bar: number): readonly PercHit[] {
  if (isBreakdown(bar)) return bar < 19 ? PERC_LOOP.filter(([, v]) => v === 'conga' || v === 'congaHi') : [];
  if (bar < 4 || bar >= 30) return PERC_INTRO;
  return bar % 4 === 3 ? PERC_TURN : PERC_LOOP;
}

function percBar(c: DrumCtx, bar: number): void {
  const pos = posOf(c, bar);
  const fill = bar === 3 || KICK_DROP_BARS.has(bar) || bar === 23;
  const hits = fill ? [...percHits(bar).filter(([st]) => st < 12), ...TOM_FILL] : percHits(bar);
  for (const [st, voice, gain, pan] of hits) {
    const s = c.kit.perc[voice];
    stamp(c.out, s, pos(st), gain, pan);
    stampMono(c.verb, s, pos(st), gain * 0.35);
  }
}

/** Crashes on the big downbeats and snare rolls into the peak's end and out of the breakdown. */
function accentBar(c: DrumCtx, bar: number): void {
  const { out, kit, verb } = c;
  const pos = posOf(c, bar);
  if (bar === 4 || bar === 8 || bar === 20) stamp(out, kit.crash, c.at(bar * 4), 0.22, -0.1);
  if (bar === 16) {
    stamp(out, kit.crash, c.at(bar * 4), 0.24, 0.1);
    stampMono(verb, kit.crash, c.at(bar * 4), 0.3);
  }
  const roll = (from: number, every: number, g0: number, g1: number): void => {
    for (let st = from; st < 16; st += every) {
      const g = g0 + (g1 - g0) * ((st - from) / Math.max(1, 15 - from));
      stamp(out, kit.snare, pos(st), g, st % 2 === 0 ? -0.1 : 0.1);
      stampMono(verb, kit.snare, pos(st), g * 0.4);
    }
  };
  if (bar === 15) roll(8, 1, 0.1, 0.34);
  if (bar === 18) roll(8, 2, 0.08, 0.16);
  if (bar === 19) roll(0, 1, 0.12, 0.45);
}

function drumBar(c: DrumCtx, bar: number): void {
  kickBar(c, bar);
  hatBar(c, bar);
  clapBar(c, bar);
  percBar(c, bar);
  accentBar(c, bar);
}

// ---- Music ------------------------------------------------------------------------------------

const BASS_ROOT = 31; // G1
/** Walk-up on the last beat of each 8-bar phrase (per 16th position inside the beat). */
const BASS_WALK: readonly number[] = [31, 34, 36, 38]; // G Bb C D
const BASS_FOURTH_BAR = 29; // F1 on the last beat of the other 4-bar turns

export interface BassHit {
  readonly st: number;
  readonly pitch: number;
  /** Note length, beats. */
  readonly beats: number;
  readonly gain: number;
}

/** The rolling bass of one bar: offbeat 8th, the 16th after it, and in the peaks a ghost after the kick. */
export function bassBar(bar: number): readonly BassHit[] {
  if (bar < 4 || isBreakdown(bar) || bar >= 30) return [];
  const hits: BassHit[] = [];
  for (let st = 0; st < 16; st++) {
    const inBeat = st % 4;
    if (inBeat === 0 || (inBeat === 1 && !isFull(bar)) || (inBeat === 3 && bar < 6)) continue;
    let pitch = BASS_ROOT + chordShift(bar);
    if (inBeat === 3 && isDrop(bar) && st % 8 === 7) pitch += 12;
    if (st >= 12 && bar % 8 === 7) pitch = BASS_WALK[inBeat];
    else if (st >= 12 && bar % 4 === 3) pitch = BASS_FOURTH_BAR;
    const gain = inBeat === 2 ? 1 : inBeat === 3 ? 0.72 : 0.45;
    hits.push({ st, pitch, beats: inBeat === 2 ? 0.2 : 0.15, gain });
  }
  return hits;
}

function bassBright(bar: number): number {
  if (bar < 8) return 0.25 + 0.06 * (bar - 4);
  if (isPeak(bar)) return 0.55 + (0.25 * (bar - 8)) / 8;
  if (isDrop(bar)) return 0.85;
  return 0.5;
}

/** 7-step hypnotic cell (null = rest): it repeats every seven 16ths, so it rolls against the bar. */
export const BLEEP_CELL: readonly (number | null)[] = [67, null, 74, 70, null, 77, 72]; // G4 D5 Bb4 F5 C5
/** In the second half of the drop the cell starts three steps later: same notes, new accents. */
const BLEEP_ROTATE = 3;
/** Share of the hat swing the bleep takes: it sits tighter on the grid than the hats. */
const BLEEP_SWING = 0.5;

function bleepGain(bar: number): number {
  if (bar < 6 || bar >= 30) return 0;
  if (bar < 8) return bar === 6 ? 0.05 : 0.08;
  if (isOutro(bar)) return bar === 28 ? 0.12 : 0.07;
  return isBreakdown(bar) ? 0.12 : isDrop(bar) ? 0.15 : 0.14;
}

function bleepFm(bar: number): number {
  if (isDrop(bar)) return bar % 8 < 4 ? 2.2 : 3.4;
  if (isPeak(bar)) return 1.2 + 0.1 * (bar - 8);
  return isBreakdown(bar) ? 0.8 : 1;
}

function bleepBar(o: NoteOut, bar: number, sr: number, beatSec: number, at: (b: number) => number): void {
  const gain = bleepGain(bar);
  if (gain === 0) return;
  const brk = isBreakdown(bar);
  const rotate = bar >= 24 && bar < 28 ? BLEEP_ROTATE : 0;
  const out: NoteOut = { ...o, sendAmt: brk ? 0.8 : 0.5 };
  for (let st = 0; st < 16; st++) {
    const k = (bar * 16 + st) % BLEEP_CELL.length;
    const pitch = BLEEP_CELL[(k + rotate) % BLEEP_CELL.length];
    if (pitch === null) continue;
    const b = bar * 4 + (st + (st % 2 === 1 ? SWING * BLEEP_SWING : 0)) / 4;
    const len = beatSec * (brk ? 0.45 : 0.22);
    bleepNote(out, at(b), sr, pitch + chordShift(bar), len, gain, bleepCutoff(b), bleepFm(bar), k % 2 === 0 ? -0.3 : 0.3);
  }
}

const GM7: readonly number[] = [55, 58, 62, 65]; // G Bb D F
const GM9: readonly number[] = [43, 55, 58, 62, 65, 69]; // G G Bb D F A
const STAB_EVEN = [3, 10] as const;
const STAB_ODD = [3, 8, 14] as const;

function stabBar(o: NoteOut, bar: number, sr: number, beatSec: number, at: (b: number) => number): void {
  if (!((bar >= 12 && bar < 16) || isDrop(bar))) return;
  const shift = chordShift(bar) === 0 ? 0 : -7; // Cm7 voiced below the Gm7
  const notes = GM7.map((n) => n + shift);
  const out: NoteOut = { ...o, sendAmt: 0.6 };
  for (const st of bar % 2 === 0 ? STAB_EVEN : STAB_ODD) {
    const b = bar * 4 + st / 4;
    stabChord(out, at(b), sr, notes, beatSec * 0.35, 0.6, bleepCutoff(b) * 0.7, st < 8 ? -0.15 : 0.15);
  }
}

function padBar(pad: Bus, bar: number, sr: number, beatSec: number, at: (b: number) => number): void {
  if (isBreakdown(bar)) padChord(pad, at(bar * 4), sr, GM9, beatSec * 4.2, 0.3, 500 + 350 * (bar - 16));
  else if (isDrop(bar)) padChord(pad, at(bar * 4), sr, GM7.map((n) => n + chordShift(bar)), beatSec * 4.2, 0.1, 800);
}

/** Riser into the peak, a long one through the breakdown and a downlifter after the drop hits. */
function risers(music: Bus, sr: number, beatSec: number, at: (b: number) => number): void {
  stamp(music, sweepShot(sr, 515, beatSec * 4), at(28), 0.3);
  stamp(music, sweepShot(sr, 516, beatSec * 16), at(64), 0.5);
  stamp(music, sweepShot(sr, 517, beatSec * 8, false), at(80), 0.35);
}

/** Stem balance: the beat stem sits about 3-4 dB under the full mix. */
const DRUM_LEVEL = 0.34;
const MUSIC_LEVEL = 1.2;
const BASS_LEVEL = 0.7;
const PAD_SEND = 0.5;

function musicBus(total: number, sr: number, beatSec: number, at: (b: number) => number): Bus {
  const music = createBus(total);
  const pad = createBus(total);
  const echo = new Float32Array(total);
  const verb = new Float32Array(total);
  const o: NoteOut = { bus: music, send: echo, sendAmt: 0.5 };
  for (let bar = 0; bar < BARS; bar++) {
    bleepBar(o, bar, sr, beatSec, at);
    stabBar(o, bar, sr, beatSec, at);
    padBar(pad, bar, sr, beatSec, at);
  }
  for (let i = 0; i < total; i++) {
    music.l[i] += pad.l[i];
    music.r[i] += pad.r[i];
    verb[i] = echo[i] * 0.35 + (pad.l[i] + pad.r[i]) * PAD_SEND;
  }
  delayInto(echo, music, sr, { seconds: beatSec * 0.75, feedback: 0.5, wet: 0.45, tone: 2200, pingPong: true });
  reverbInto(verb, music, sr, { size: 0.82, damp: 0.55, wet: 0.5, tail: 2.2 });
  duckBus(music, sr, beatSec, 0.4, Math.min(0.2, beatSec * 0.45), kickAt);
  return music;
}

function bassBus(total: number, sr: number, beatSec: number, at: (b: number) => number): Bus {
  const bass = createBus(total);
  for (let bar = 0; bar < BARS; bar++) {
    const bright = bassBright(bar);
    for (const h of bassBar(bar)) rollBass(bass, at(bar * 4 + h.st / 4), sr, h.pitch, beatSec * h.beats, h.gain, bright);
  }
  duckBus(bass, sr, beatSec, 0.85, beatSec * 0.4, kickAt);
  return bass;
}

function drumBus(total: number, sr: number, at: (b: number) => number): Bus {
  const drums = createBus(total);
  const verb = new Float32Array(total);
  const ctx: DrumCtx = { out: drums, verb, kit: makeKit(sr), at };
  for (let bar = 0; bar < BARS; bar++) drumBar(ctx, bar);
  reverbInto(verb, drums, sr, { size: 0.6, damp: 0.5, wet: 0.45, tail: 1.2 });
  return drums;
}

function renderRolling(bpm: number, sr: number): RawLayers {
  const { total, beatSec, at } = beatClock(bpm, sr, BEATS);
  const music = musicBus(total, sr, beatSec, at);
  const bass = bassBus(total, sr, beatSec, at);
  for (let i = 0; i < total; i++) {
    music.l[i] += bass.l[i] * BASS_LEVEL;
    music.r[i] += bass.r[i] * BASS_LEVEL;
  }
  risers(music, sr, beatSec, at);
  scaleBus(music, MUSIC_LEVEL);
  const drums = drumBus(total, sr, at);
  scaleBus(drums, DRUM_LEVEL);
  return { drums, music };
}

export const ROLLING: TrackModule = { beats: BEATS, sections: ROLLING_SECTIONS, drive: 1, render: renderRolling };
