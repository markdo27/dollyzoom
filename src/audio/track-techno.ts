// Dark warehouse techno in F minor (128 beats = 32 bars). The kick, offbeat hats, a metallic 3-3-2
// clank, claps and rolls are the beat stem. The full mix adds what the beat stem drops: the rumble
// (the kick fed into a dark room, driven, low-passed and ducked so it swells between the hits, the
// track's sub), a rolling 16th bass that steps around the kick, a dub chord stab thrown into a
// ping-pong delay, a hypnotic 3-against-4 lead sequence, a wide drone pad in the break and risers.
//
//   0..16   Intro    - bare kick and offbeat hats, the stab almost closed
//  16..48   Build    - rumble, 3-3-2 metal, rolling bass, the filter opens over 8 bars, lead fades in, riser
//  48..80   Peak     - clap, 16th hats, the stab wide and echoing, the 3/16 lead fully open
//  80..96   Break    - kick out, wide drone and stab with a long cutoff climb, lead echoes, snare roll
//  96..120  Peak II  - everything back with a ride, a low pad bed and a darker chord turn
// 120..128  Outro    - drums thin out, the stab closes into the intro
import { beatClock, createBus, scaleBus, softClip, stamp, stampMono, Svf, type Bus, type Samples } from './dsp';
import { clapShot, crashShot, hatShot, KICK_TECHNO, kickShot, metalShot, snareShot, sweepShot } from './drums';
import { delayInto, duckBus, reverbInto } from './fx';
import { stabChord, type NoteOut } from './keys';
import type { RawLayers, TrackModule, TrackSection } from './track-types';
import { arpPluck, padChord, synthBass } from './voices';

const BEATS = 128;
const BARS = BEATS / 4;

export const TECHNO_SECTIONS: readonly TrackSection[] = [
  { start: 0, end: 16, name: 'Intro' },
  { start: 16, end: 48, name: 'Build' },
  { start: 48, end: 80, name: 'Peak' },
  { start: 80, end: 96, name: 'Break' },
  { start: 96, end: 120, name: 'Peak II' },
  { start: 120, end: 128, name: 'Outro' },
];

const FM: readonly number[] = [53, 56, 60]; // F Ab C
const DB: readonly number[] = [49, 53, 56]; // Db F Ab
const EBM: readonly number[] = [51, 54, 58]; // Eb Gb Bb
const DRONE: readonly number[] = [41, 48, 53, 56];
const BASS_ROOT = 29; // F1

/** One instrument of the song, for stem export (each keeps its own delay and reverb sends). */
export type TechnoPart =
  | 'kick' | 'hats' | 'clap' | 'metal' | 'fill' | 'crash'
  | 'rumble' | 'bass' | 'stab' | 'lead' | 'pad' | 'riser';

/** A played note on the song grid (beats from the start), reported for MIDI export. */
export interface TechnoNote {
  readonly part: 'bass' | 'stab' | 'lead' | 'pad';
  readonly beat: number;
  readonly pitch: number;
  readonly beats: number;
  readonly velocity: number;
}

export interface TechnoRenderOptions {
  /** Only parts this returns true for are rendered (default: all). */
  readonly keep?: (part: TechnoPart) => boolean;
  /** Called for every pitched note, in render order. */
  readonly onNote?: (note: TechnoNote) => void;
}

interface Parts {
  readonly keep: (part: TechnoPart) => boolean;
  readonly note: (note: TechnoNote) => void;
}

const inBreak = (bar: number): boolean => bar >= 20 && bar < 24;
const inPeak = (bar: number): boolean => (bar >= 12 && bar < 20) || (bar >= 24 && bar < 30);
const kickOn = (bar: number): boolean => !inBreak(bar);

/** Chord turn inside each 8-bar phrase; the second peak takes the darker Ebm turn. */
function stabChordAt(bar: number): { notes: readonly number[]; shift: number } {
  const p = bar % 8;
  if (p === 6) return { notes: DB, shift: -4 };
  if (p === 7 && bar >= 24 && bar < 30) return { notes: EBM, shift: -2 };
  return { notes: FM, shift: 0 };
}

const STAB_A = [3, 6, 10, 13] as const;
const STAB_B = [3, 6, 10, 12, 14] as const;
const STAB_BREAK = [0, 3, 6, 8, 11, 14] as const;

const expLerp = (a: number, b: number, u: number): number => a * (b / a) ** Math.min(1, Math.max(0, u));

/** The stab's cutoff journey across the whole song, in Hz, for beat `b`. */
function stabCutoff(b: number): number {
  if (b < 16) return expLerp(260, 420, b / 16);
  if (b < 48) return expLerp(380, 2600, (b - 16) / 32);
  if (b < 80) return 1500 + 1300 * (0.5 - 0.5 * Math.cos((2 * Math.PI * (b - 48)) / 16));
  if (b < 96) return expLerp(450, 5200, (b - 80) / 16);
  if (b < 120) return 2000 + 1600 * (0.5 - 0.5 * Math.cos((2 * Math.PI * (b - 96)) / 8));
  return expLerp(2200, 280, (b - 120) / 8);
}

interface Kit {
  readonly kick: Samples;
  readonly clap: Samples;
  readonly ohh: Samples;
  readonly chh: readonly Samples[];
  readonly ride: Samples;
  readonly metal: readonly Samples[];
  readonly snare: Samples;
  readonly crash: Samples;
}

function makeKit(sr: number): Kit {
  return {
    kick: kickShot(sr, KICK_TECHNO, 91),
    clap: clapShot(sr, 92),
    ohh: hatShot(sr, 93, 0.07, { length: 0.3, bright: 7600 }),
    chh: [hatShot(sr, 94, 0.02), hatShot(sr, 95, 0.024)],
    ride: hatShot(sr, 96, 0.4, { tone: 3.1, noise: 0.3, length: 1.2, bright: 6000 }),
    metal: [metalShot(sr, 318, 0.06, 1.41), metalShot(sr, 241, 0.08, 2.73), metalShot(sr, 427, 0.05, 1.18)],
    snare: snareShot(sr, 97, 220, 0.09),
    crash: crashShot(sr, 98),
  };
}

const METAL_332 = [0, 3, 6, 8, 11, 14] as const;
const CHH_LEVELS = [0.07, 0.045, 0.0, 0.05] as const;

interface DrumCtx {
  readonly out: Bus;
  readonly rumble: Samples;
  readonly verb: Samples;
  readonly kit: Kit;
  readonly at: (b: number) => number;
  readonly keep: (part: TechnoPart) => boolean;
}

function drumBar(c: DrumCtx, bar: number): void {
  const { out, kit, at, keep } = c;
  const b0 = bar * 4;
  const pos = (st: number): number => at(b0 + st / 4);
  const peak = inPeak(bar);
  const outro = bar >= 30;

  if (kickOn(bar)) {
    for (let beat = 0; beat < 4; beat++) {
      if ((bar === 19 || bar === 29) && beat === 3) continue;
      if (keep('kick')) stamp(out, kit.kick, at(b0 + beat), 1);
      if (bar >= 4 && !outro && keep('rumble')) stampMono(c.rumble, kit.kick, at(b0 + beat), 1);
    }
  }
  // Offbeat open hats always; 16th closed hats in the peaks.
  if (keep('hats') && (bar >= 2 || inBreak(bar))) {
    for (const st of [2, 6, 10, 14]) stamp(out, kit.ohh, pos(st), inBreak(bar) ? 0.12 : 0.17, 0.15);
  }
  if (keep('hats') && (peak || (bar >= 8 && bar < 12))) {
    for (let st = 0; st < 16; st++) {
      const g = CHH_LEVELS[st % 4];
      if (g > 0) stamp(out, kit.chh[st % 2], pos(st), g, -0.25);
    }
  }
  if (keep('clap') && (peak || (bar >= 8 && bar < 12))) {
    stamp(out, kit.clap, pos(4), 0.42, 0.05);
    stamp(out, kit.clap, pos(12), 0.42, 0.05);
    stampMono(c.verb, kit.clap, pos(4), 0.3);
    stampMono(c.verb, kit.clap, pos(12), 0.3);
  }
  // 3-3-2 metal clank from the build on, pitch rotating every 4 bars.
  if (keep('metal') && bar >= 4 && !inBreak(bar) && !outro) {
    METAL_332.forEach((st, k) => {
      const s = kit.metal[(k + (bar >> 2)) % 3];
      stamp(out, s, pos(st), k === 0 ? 0.16 : 0.11, k % 2 === 0 ? 0.4 : -0.4);
      stampMono(c.verb, s, pos(st), 0.08);
    });
  }
  if (keep('hats') && bar >= 24 && bar < 30) for (let st = 0; st < 16; st += 4) stamp(out, kit.ride, pos(st + 2), 0.08, 0.35);
  if (keep('crash') && (bar === 12 || bar === 24 || bar === 4)) stamp(out, kit.crash, at(b0), 0.22, -0.1);
  if (keep('fill')) drumFill(c, bar, pos);
}

/** Fills before each section change: kick drop, snare rolls and a long one into Peak II. */
function drumFill(c: DrumCtx, bar: number, pos: (st: number) => number): void {
  const { out, kit } = c;
  const roll = (from: number, every: number, g0: number, g1: number): void => {
    for (let st = from; st < 16; st += every) {
      const g = g0 + (g1 - g0) * ((st - from) / Math.max(1, 15 - from));
      stamp(out, kit.snare, pos(st), g, st % 2 === 0 ? -0.1 : 0.1);
      stampMono(c.verb, kit.snare, pos(st), g * 0.4);
    }
  };
  if (bar === 3) roll(12, 1, 0.12, 0.3);
  if (bar === 11 || bar === 19 || bar === 29) roll(8, 1, 0.1, 0.38);
  if (bar === 22) roll(0, 2, 0.08, 0.2);
  if (bar === 23) roll(0, 1, 0.15, 0.45);
}

/** Rumble: the kick through a dark room, driven, low-passed and ducked under the next kick. */
function rumbleInto(into: Bus, send: Samples, sr: number, beatSec: number): void {
  const room = createBus(into.l.length);
  reverbInto(send, room, sr, { size: 0.85, damp: 0.75, wet: 1, tail: 1 });
  const lp = new Svf(110, 0.9, sr);
  const lp2 = new Svf(110, 0.7, sr);
  const tmp = room.l;
  for (let i = 0; i < tmp.length; i++) tmp[i] = lp2.run(lp.run(softClip((room.l[i] + room.r[i]) * 2.2)));
  duckBus({ l: tmp, r: room.r.fill(0) }, sr, beatSec, 0.92, beatSec * 0.7, (b) => kickOn(Math.floor(b / 4)));
  for (let i = 0; i < tmp.length; i++) {
    into.l[i] += tmp[i] * RUMBLE_LEVEL;
    into.r[i] += tmp[i] * RUMBLE_LEVEL;
  }
}

// Hypnotic lead: one note every three 16ths, so the five-note cell drifts against the bar.
const LEAD_CELL: readonly number[] = [65, 68, 72, 70, 75]; // F4 Ab4 C5 Bb4 Eb5
const LEAD_EVERY = 3;
/** Kick-free 16th steps of the rolling bass with their level (the offbeat 8th leads). */
const BASS_STEPS: readonly (readonly [number, number])[] = [1, 2, 3, 5, 6, 7, 9, 10, 11, 13, 14, 15].map(
  (st) => [st, st % 4 === 2 ? 1 : 0.62] as const,
);
/** Music bus level against the drums: keeps the beat stem clearly below the full mix. */
const MUSIC_LEVEL = 1.25;
const DRUM_LEVEL = 0.65;
const RUMBLE_LEVEL = 0.55;

/** Lead loudness and filter per bar (gain 0 = silent). */
function leadShape(bar: number): { gain: number; bright: number } {
  if (bar >= 8 && bar < 12) return { gain: 0.07 + 0.015 * (bar - 8), bright: 0.15 + 0.08 * (bar - 8) };
  if (inPeak(bar)) return { gain: 0.15, bright: 0.45 + 0.35 * (0.5 - 0.5 * Math.cos((Math.PI * (bar % 8)) / 4)) };
  if (bar >= 22 && bar < 24) return { gain: 0.09, bright: 0.25 + 0.2 * (bar - 22) };
  return { gain: 0, bright: 0 };
}

function stabBar(out: NoteOut, bar: number, sr: number, beatSec: number, at: (b: number) => number, note: Parts['note']): void {
  const brk = inBreak(bar);
  const { notes } = stabChordAt(bar);
  const steps = brk ? STAB_BREAK : bar % 4 === 3 && bar >= 12 ? STAB_B : STAB_A;
  const level = bar < 2 ? 0.34 : bar < 4 ? 0.55 : 0.82;
  for (const st of steps) {
    const b = bar * 4 + st / 4;
    const len = brk ? 0.6 : 0.5;
    stabChord(out, at(b), sr, notes, beatSec * len, level, stabCutoff(b), st % 8 < 4 ? -0.12 : 0.12);
    for (const pitch of notes) note({ part: 'stab', beat: b, pitch, beats: len, velocity: level });
  }
}

/** Rolling 16th bass around the kick, offbeats only at first, brightening into the peaks. */
function bassBar(music: Bus, bar: number, sr: number, beatSec: number, at: (b: number) => number, note: Parts['note']): void {
  if (bar < 4 || bar >= 30 || (inBreak(bar) && bar !== 23)) return;
  const { shift } = stabChordAt(bar);
  const build = bar < 12;
  const level = build ? 0.3 + 0.025 * (bar - 4) : 0.5;
  const bright = build ? 0.35 + 0.05 * (bar - 4) : 0.85;
  for (const [st, accent] of BASS_STEPS) {
    if (bar === 23 && st < 8) continue;
    if (bar < 8 && accent < 1) continue;
    const b = bar * 4 + st / 4;
    synthBass(music, at(b), sr, BASS_ROOT + 12 + shift, beatSec * 0.22, level * accent, bright);
    note({ part: 'bass', beat: b, pitch: BASS_ROOT + 12 + shift, beats: 0.22, velocity: level * accent });
  }
}

function leadBar(lead: Bus, bar: number, sr: number, beatSec: number, at: (b: number) => number, note: Parts['note']): void {
  const { gain, bright } = leadShape(bar);
  if (gain === 0) return;
  const { shift } = stabChordAt(bar);
  const turn = shift === -4 ? -1 : shift === -2 ? 2 : 0; // nudge the cell onto the Db / Ebm turns
  for (let st = 0; st < 16; st++) {
    const step = bar * 16 + st;
    if (step % LEAD_EVERY !== 0) continue;
    const k = step / LEAD_EVERY;
    const pitch = LEAD_CELL[k % LEAD_CELL.length] + turn;
    arpPluck(lead, at(bar * 4 + st / 4), sr, pitch, beatSec * 0.4, gain, bright, k % 2 === 0 ? -0.32 : 0.32);
    note({ part: 'lead', beat: bar * 4 + st / 4, pitch, beats: 0.4, velocity: gain / 0.15 });
  }
}

function padBar(music: Bus, bar: number, sr: number, beatSec: number, at: (b: number) => number, note: Parts['note']): void {
  const chord = (notes: readonly number[], gain: number, cutoff: number): void => {
    padChord(music, at(bar * 4), sr, notes, beatSec * 4.2, gain, cutoff);
    for (const pitch of notes) note({ part: 'pad', beat: bar * 4, pitch, beats: 4, velocity: gain / 0.34 });
  };
  if (inBreak(bar)) {
    chord(DRONE, 0.34, 600 + 260 * (bar - 20));
    chord(DRONE.map((n) => n + 12), 0.12, 900 + 300 * (bar - 20));
  } else if (bar >= 24 && bar < 30) {
    chord(stabChordAt(bar).notes, 0.14, 850);
  }
}

function musicBars(music: Bus, echo: Samples, sr: number, beatSec: number, at: (b: number) => number, parts: Parts): void {
  const out: NoteOut = { bus: music, send: echo, sendAmt: 0.6 };
  const lead = createBus(music.l.length);
  const { keep, note } = parts;
  for (let bar = 0; bar < BARS; bar++) {
    if (keep('stab')) stabBar(out, bar, sr, beatSec, at, note);
    if (keep('bass')) bassBar(music, bar, sr, beatSec, at, note);
    if (keep('lead')) leadBar(lead, bar, sr, beatSec, at, note);
    if (keep('pad')) padBar(music, bar, sr, beatSec, at, note);
  }
  for (let i = 0; i < lead.l.length; i++) {
    music.l[i] += lead.l[i];
    music.r[i] += lead.r[i];
    echo[i] += (lead.l[i] + lead.r[i]) * 0.45;
  }
}

/** Noise sweeps into the build, the peak and Peak II (FX, so they live in the music layer). */
function risers(music: Bus, sr: number, beatSec: number, at: (b: number) => number): void {
  stamp(music, sweepShot(sr, 99, beatSec * 16), at(32), 0.45);
  stamp(music, sweepShot(sr, 100, beatSec * 8), at(88), 0.55);
  stamp(music, sweepShot(sr, 101, beatSec * 4, false), at(48), 0.3);
}

const keepAll = (): boolean => true;
const noNote = (): void => undefined;

/** Renders the song, optionally only some parts (each with its own sends) and reporting notes. */
export function renderTechnoParts(bpm: number, sr: number, options: TechnoRenderOptions = {}): RawLayers {
  const parts: Parts = { keep: options.keep ?? keepAll, note: options.onNote ?? noNote };
  const { total, beatSec, at } = beatClock(bpm, sr, BEATS);
  const drums = createBus(total);
  const music = createBus(total);
  const echo = new Float32Array(total);
  const verb = new Float32Array(total);

  musicBars(music, echo, sr, beatSec, at, parts);
  for (let i = 0; i < total; i++) verb[i] = echo[i] * 0.4;
  delayInto(echo, music, sr, { seconds: beatSec * 0.75, feedback: 0.55, wet: 0.5, tone: 1500, pingPong: true });
  reverbInto(verb, music, sr, { size: 0.8, damp: 0.6, wet: 0.5, tail: 2 });
  verb.fill(0);
  duckBus(music, sr, beatSec, 0.45, Math.min(0.22, beatSec * 0.5), (b) => kickOn(Math.floor(b / 4)));
  if (parts.keep('riser')) risers(music, sr, beatSec, at);
  scaleBus(music, MUSIC_LEVEL);

  const kit = makeKit(sr);
  const rumble = new Float32Array(total);
  const ctx: DrumCtx = { out: drums, rumble, verb, kit, at, keep: parts.keep };
  for (let bar = 0; bar < BARS; bar++) drumBar(ctx, bar);
  reverbInto(verb, drums, sr, { size: 0.6, damp: 0.55, wet: 0.5, tail: 1.2 });
  scaleBus(drums, DRUM_LEVEL);
  // The rumble is the track's sub-bass (a tonal drone under the kick), so it lives in the music
  // layer: the beat stem keeps the dry kick, the full mix gets the warehouse low end.
  rumbleInto(music, rumble, sr, beatSec);
  return { drums, music };
}

const renderTechno = (bpm: number, sr: number): RawLayers => renderTechnoParts(bpm, sr);

export const TECHNO: TrackModule = { beats: BEATS, sections: TECHNO_SECTIONS, drive: 0.95, render: renderTechno };
