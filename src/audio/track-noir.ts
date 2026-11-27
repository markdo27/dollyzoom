// Noir trip-hop in C minor (128 beats = 32 bars). Half-time boom-bap on the same beat grid as the
// other songs: a lazy swung kick, a dusty snare on beat 3 in a small room, shaker and brushes over
// a vinyl bed. A plucked upright walks under minor-9 electric piano with tremolo, a vibraphone
// carries the theme and a Harmon-muted horn answers in the break and the second theme.
//
//   0..16   Intro     - vinyl, brushes and tremolo piano; the groove counts in on bar 4
//  16..48   Verse     - drums and upright, piano comping; hats join halfway
//  48..80   Theme     - vibraphone melody, busier kick, ghost snares
//  80..96   Break     - kick out, brushes and rim, new chords, the muted horn alone
//  96..120  Theme II  - horn takes the melody, vibes answer, the fullest groove
// 120..128  Outro     - one long chord over a thinning beat, back into the intro
import { beatClock, createBus, scaleBus, stamp, stampMono, type Bus, type Samples } from './dsp';
import { brushShot, hatShot, KICK_BOOM, kickShot, shakerShot, snareShot, sweepShot, tickShot, vinylBed } from './drums';
import { delayInto, reverbInto } from './fx';
import { autoPanInto, hornNote, rhodesShot, uprightNote, vibesNote, type NoteOut } from './keys';
import type { RawLayers, TrackModule, TrackSection } from './track-types';

const BEATS = 128;
const BARS = BEATS / 4;
const SWING = 0.08; // beats added to every odd 16th: a heavy, lazy boom-bap swing
const SNARE_DRAG = 0.015; // the backbeat sits a little behind the grid
const PIANO_LEVEL = 0.5;
const DRUM_LEVEL = 0.92;
const SWELL_LEVEL = 0.45;
const VINYL_LEVEL = 0.05;

export const NOIR_SECTIONS: readonly TrackSection[] = [
  { start: 0, end: 16, name: 'Intro' },
  { start: 16, end: 48, name: 'Verse' },
  { start: 48, end: 80, name: 'Theme' },
  { start: 80, end: 96, name: 'Break' },
  { start: 96, end: 120, name: 'Theme II' },
  { start: 120, end: 128, name: 'Outro' },
];

interface Chord {
  readonly root: number; // upright bass root (MIDI)
  readonly voicing: readonly number[]; // rootless piano voicing
}

const CM9: Chord = { root: 36, voicing: [51, 55, 58, 62] }; // Eb G Bb D
const ABMAJ9: Chord = { root: 32, voicing: [51, 55, 58, 60] }; // Eb G Bb C
const FM9: Chord = { root: 29, voicing: [48, 51, 55, 56] }; // C Eb G Ab
const G7B9: Chord = { root: 31, voicing: [47, 50, 53, 56] }; // B D F Ab
const DBMAJ7: Chord = { root: 37, voicing: [48, 53, 56, 60] }; // C F Ab C

const MAIN: readonly Chord[] = [CM9, ABMAJ9, FM9, G7B9];
const BREAK: readonly Chord[] = [ABMAJ9, FM9, DBMAJ7, G7B9];

const inBreak = (bar: number): boolean => bar >= 20 && bar < 24;
const chordAt = (bar: number): Chord => (bar >= 30 ? CM9 : inBreak(bar) ? BREAK[bar % 4] : MAIN[bar % 4]);

type Note = readonly [beat: number, midi: number, beats: number];

// Eight-bar theme over two turns of the main progression (beats relative to the phrase start).
const THEME: readonly Note[] = [
  [0, 72, 1.5], [1.5, 75, 0.5], [2, 74, 1], [3, 70, 1],
  [4.5, 67, 1], [6, 70, 0.5], [6.5, 72, 1.5],
  [8, 75, 1], [9, 77, 0.5], [9.5, 75, 0.5], [10, 74, 2],
  [12.5, 72, 0.5], [13, 70, 0.5], [13.5, 67, 2.5],
  [16, 72, 1.5], [17.5, 75, 0.5], [18, 79, 1.5], [20, 77, 1], [21, 75, 1], [22, 74, 2],
  [24, 72, 1], [25, 74, 0.5], [25.5, 75, 0.5], [26, 68, 2],
  [28.5, 67, 0.5], [29, 71, 1], [30, 72, 2],
];

// The horn's lonely line over the break chords.
const BREAK_HORN: readonly Note[] = [
  [1, 67, 2.5], [5, 68, 2], [7.5, 67, 0.5], [9, 65, 3], [13, 68, 1], [14, 71, 1.75],
];

// Vibraphone answers in the second theme (one per two bars).
const ANSWERS: readonly Note[] = [
  [3.5, 79, 0.5], [11, 82, 0.5], [11.5, 79, 1], [19.5, 77, 0.5], [20, 75, 1.5],
];

interface Kit {
  readonly kick: Samples;
  readonly snare: Samples;
  readonly ghost: Samples;
  readonly shaker: readonly Samples[];
  readonly hat: Samples;
  readonly brush: Samples;
  readonly rim: Samples;
  readonly swell: Samples;
}

function makeKit(sr: number, beatSec: number): Kit {
  return {
    kick: kickShot(sr, KICK_BOOM, 61),
    snare: snareShot(sr, 62, 172, 0.22, true),
    ghost: snareShot(sr, 63, 190, 0.09, true),
    shaker: [shakerShot(sr, 64), shakerShot(sr, 65)],
    hat: hatShot(sr, 66, 0.035, { bright: 6500 }),
    brush: brushShot(sr, 67, beatSec * 1.8),
    rim: tickShot(sr, 1250),
    swell: sweepShot(sr, 68, beatSec * 4),
  };
}

const KICK_A = [0, 7, 10] as const;
const KICK_B = [0, 7, 10, 13] as const;
const KICK_C = [0, 3, 10, 11] as const;
const SHAKER_LEVELS = [0.11, 0.045, 0.075, 0.05] as const;

interface DrumCtx {
  readonly out: Bus;
  readonly room: Samples;
  readonly kit: Kit;
  readonly at: (b: number) => number;
}

function drumBar(c: DrumCtx, bar: number): void {
  const { out, room, kit, at } = c;
  const b0 = bar * 4;
  const pos = (st: number): number => at(b0 + st / 4 + (st % 2 === 1 ? SWING : 0));
  const hit = (s: Samples, st: number, g: number, pan = 0, wet = 0): void => {
    stamp(out, s, pos(st), g, pan);
    if (wet > 0) stampMono(room, s, pos(st), g * wet);
  };
  const brk = inBreak(bar);
  const groove = bar >= 4 && !brk;
  const theme = (bar >= 12 && bar < 20) || (bar >= 24 && bar < 30);
  const outro = bar >= 30;

  if (groove) {
    const kicks = outro ? [0] : theme ? (bar % 4 === 3 ? KICK_B : bar % 8 === 5 ? KICK_C : KICK_A) : KICK_A;
    for (const st of kicks) hit(kit.kick, st, st === 0 ? 1 : 0.78, 0, 0.25);
    stamp(out, kit.snare, at(b0 + 2 + SNARE_DRAG), 0.8, 0.04);
    stampMono(room, kit.snare, at(b0 + 2 + SNARE_DRAG), 0.55);
    if (theme || bar % 2 === 1) {
      for (const st of bar % 2 === 0 ? [5, 15] : [3, 11, 14]) hit(kit.ghost, st, 0.13, -0.1, 0.1);
    }
  }

  // Shaker 16ths from bar 2, closed hats on the 8ths from the second half of the verse.
  if (bar >= 2 && !outro) {
    for (let st = 0; st < 16; st++) {
      if (brk && st % 2 === 1) continue;
      hit(kit.shaker[st % 2], st, SHAKER_LEVELS[st % 4] * (brk ? 0.7 : 1), 0.3);
    }
  }
  if ((bar >= 8 && bar < 20) || (bar >= 24 && bar < 30)) {
    for (let st = 0; st < 16; st += 2) hit(kit.hat, st, st % 4 === 2 ? 0.1 : 0.06, -0.28);
  }

  // Brushes and rim in the intro and the break, where the kick rests.
  if (bar < 4 || brk) {
    hit(kit.brush, 0, 0.32, -0.2, 0.3);
    hit(kit.brush, 8, 0.36, 0.2, 0.3);
    if (brk || bar >= 2) for (const st of [6, 11, 14]) hit(kit.rim, st, 0.1, 0.35, 0.4);
  }
  drumFill(c, bar, pos);
}

/** Fills on the last bar before each section change: snare pickups and a swell into the theme. */
function drumFill(c: DrumCtx, bar: number, pos: (st: number) => number): void {
  const { out, room, kit } = c;
  const roll = (from: number, g0: number): void => {
    for (let st = from; st < 16; st++) {
      const g = g0 + 0.05 * (st - from);
      stamp(out, kit.ghost, pos(st), g, st % 2 === 0 ? -0.12 : 0.12);
      stampMono(room, kit.ghost, pos(st), g * 0.3);
    }
  };
  if (bar === 3) roll(12, 0.12);
  if (bar === 11 || bar === 29) roll(13, 0.14);
  if (bar === 19) roll(10, 0.1);
  if (bar === 23) {
    stamp(out, kit.kick, pos(14), 0.7);
    roll(12, 0.15);
  }
}

interface MusicCtx {
  /** Mono piano bus; the tremolo is applied to all of it at once. */
  readonly piano: Samples;
  /** Identical notes are synthesised once and stamped. */
  readonly shots: Map<string, Samples>;
  readonly lead: NoteOut;
  readonly bass: NoteOut;
  readonly sr: number;
  readonly beatSec: number;
  readonly at: (b: number) => number;
}

const COMP_A: readonly Note[] = [[0, 0, 2.5], [2.75, 0, 0.6], [3.5, 0, 0.4]];
const COMP_B: readonly Note[] = [[0, 0, 1.5], [1.75, 0, 0.5], [3, 0, 0.9]];
const COMP_VEL = [0.62, 0.42, 0.38] as const;

function pianoBar(m: MusicCtx, bar: number): void {
  const chord = chordAt(bar);
  const long = bar < 4 || inBreak(bar) || bar >= 30;
  const hits = long ? [[0, 0, bar >= 30 ? 7.6 : 3.8] as const] : bar % 2 === 0 ? COMP_A : COMP_B;
  hits.forEach(([beat, , len], h) => {
    const vel = long ? 0.5 : COMP_VEL[h] * (bar % 4 === 3 ? 1.1 : 1);
    chord.voicing.forEach((midi, k) => {
      // A small strum, lowest note first, so the chord sounds played rather than pasted.
      const start = m.at(bar * 4 + beat) + Math.round(k * 0.006 * m.sr);
      const key = `${midi}:${len}:${vel}`;
      let shot = m.shots.get(key);
      if (!shot) {
        shot = rhodesShot(m.sr, midi, len * m.beatSec, vel);
        m.shots.set(key, shot);
      }
      stampMono(m.piano, shot, start, PIANO_LEVEL);
    });
  });
}

function bassBar(m: MusicCtx, bar: number): void {
  if (bar < 2) return;
  const root = chordAt(bar).root;
  const next = chordAt((bar + 1) % BARS).root;
  const step = m.beatSec / 4;
  const swungAt = (st: number): number => m.at(bar * 4 + st / 4 + (st % 2 === 1 ? SWING : 0));
  const pluck = (st: number, midi: number, steps: number, g: number): void =>
    uprightNote(m.bass, swungAt(st), m.sr, midi, steps * step * 0.92, g, 70 + bar * 7 + st);
  if (bar < 4 || inBreak(bar) || bar >= 30) {
    pluck(0, root, bar >= 30 ? 30 : 14, 0.62);
    return;
  }
  const approach = next + (bar % 2 === 0 ? -1 : 1);
  if (bar % 4 === 3 && bar >= 12) {
    pluck(0, root, 4, 0.6);
    pluck(6, root + 12, 2, 0.42);
    pluck(8, root + 10, 2, 0.45);
    pluck(11, root + 7, 3, 0.5);
    pluck(14, approach, 2, 0.48);
    return;
  }
  pluck(0, root, 6, 0.62);
  pluck(7, root + 7, 2, 0.45);
  pluck(10, root, 3, 0.55);
  pluck(14, approach, 2, 0.46);
}

function playLine(m: MusicCtx, notes: readonly Note[], fromBeat: number, untilBeat: number, horn: boolean, shift = 0): void {
  for (const [beat, midi, len] of notes) {
    const b = fromBeat + beat;
    if (b >= untilBeat) continue;
    const start = m.at(b);
    if (horn) hornNote(m.lead, start, m.sr, midi + shift, len * m.beatSec * 0.95, 0.28, 0.12, 80 + Math.round(b));
    else vibesNote(m.lead, start, m.sr, midi + shift, len * m.beatSec, 0.3, -0.15);
  }
}

function renderNoir(bpm: number, sr: number): RawLayers {
  const { total, beatSec, at } = beatClock(bpm, sr, BEATS);
  const drums = createBus(total);
  const music = createBus(total);
  const room = new Float32Array(total);
  const plate = new Float32Array(total);
  const echo = new Float32Array(total);
  const piano = new Float32Array(total);
  const m: MusicCtx = {
    piano,
    shots: new Map(),
    lead: { bus: music, send: echo, sendAmt: 0.4 },
    bass: { bus: music, send: null, sendAmt: 0 },
    sr,
    beatSec,
    at,
  };

  for (let bar = 0; bar < BARS; bar++) {
    pianoBar(m, bar);
    bassBar(m, bar);
  }
  // One cycle of tremolo per beat: a whole number of cycles per loop, so the seam is clean.
  autoPanInto(piano, { bus: music, send: plate, sendAmt: 0.3 }, sr, 1 / beatSec, 0.35);
  playLine(m, THEME, 48, 80, false);
  playLine(m, BREAK_HORN, 80, 96, true);
  playLine(m, THEME, 96, 120, true, -12);
  playLine(m, ANSWERS, 96, 120, false);

  // The lead's echo also feeds the plate, so repeats sit in the same space.
  for (let i = 0; i < total; i++) plate[i] += echo[i] * 0.5;
  delayInto(echo, music, sr, { seconds: beatSec * 0.75, feedback: 0.35, wet: 0.35, tone: 1900 });
  reverbInto(plate, music, sr, { size: 0.72, damp: 0.45, wet: 0.5, tail: 2 });

  const kit = makeKit(sr, beatSec);
  const ctx: DrumCtx = { out: drums, room, kit, at };
  for (let bar = 0; bar < BARS; bar++) drumBar(ctx, bar);
  reverbInto(room, drums, sr, { size: 0.35, damp: 0.6, wet: 0.45, tail: 0.8 });
  scaleBus(drums, DRUM_LEVEL);
  // The swell into the theme and the vinyl bed are texture, not percussion: music layer.
  stamp(music, kit.swell, at(19 * 4), SWELL_LEVEL, 0);
  vinylBed(music, sr, 69, VINYL_LEVEL);
  return { drums, music };
}

export const NOIR: TrackModule = { beats: BEATS, sections: NOIR_SECTIONS, drive: 1.1, render: renderNoir };
