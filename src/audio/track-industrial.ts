// Early-90s Berlin industrial techno in E phrygian (128 beats = 32 bars at ~138 BPM). The beat stem
// is a hard-clipped kick, driving 16th hats, a clap, an anvil every three 16ths (so it rolls against
// the bar) and hammer hits on a 5-in-16 pattern. The full mix adds the rumble (the kick in a dark,
// driven room: the low end of the warehouse), an alarm riff of buzzing minor-second clusters whose
// filter climbs across the song, an offbeat pulse bass, a dissonant drone in the break and sweeps.
//
//   0..16   Intro    - kick, offbeat hats, the alarm riff almost closed
//  16..48   Build    - rumble, anvil roll, the riff opens over 8 bars, hammer from bar 8
//  48..80   Peak     - clap, 16th hats, ride, riff wide with echo, offbeat bass
//  80..96   Break    - kick out, the alarm alone in a big room over the drone, snare roll
//  96..120  Peak II  - everything back, the riff a tone higher every other bar
// 120..128  Outro    - drums thin out, the riff closes into the intro
import { beatClock, createBus, scaleBus, stamp, stampMono, type Bus, type Samples } from './dsp';
import { clapShot, crashShot, hatShot, kickShot, snareShot, sweepShot } from './drums';
import { delayInto, duckBus, reverbInto } from './fx';
import { anvilShot, hammerShot, KICK_CLIPPED, pulseBass, pulseStab, rumbleInto } from './industrial';
import type { NoteOut } from './keys';
import type { RawLayers, TrackModule, TrackSection } from './track-types';
import { padChord } from './voices';

const BEATS = 128;
const BARS = BEATS / 4;

export const INDUSTRIAL_SECTIONS: readonly TrackSection[] = [
  { start: 0, end: 16, name: 'Intro' },
  { start: 16, end: 48, name: 'Build' },
  { start: 48, end: 80, name: 'Peak' },
  { start: 80, end: 96, name: 'Break' },
  { start: 96, end: 120, name: 'Peak II' },
  { start: 120, end: 128, name: 'Outro' },
];

const inBreak = (bar: number): boolean => bar >= 20 && bar < 24;
const inPeak = (bar: number): boolean => (bar >= 12 && bar < 20) || (bar >= 24 && bar < 30);
const kickOn = (bar: number): boolean => !inBreak(bar);

/** Alarm riff: 16th positions in one bar and whether the step is the high (F) or low (E) cluster. */
const ALARM: readonly (readonly [number, boolean])[] = [[0, false], [3, true], [6, false], [8, false], [10, true], [13, false]];
const CLUSTER_LO: readonly number[] = [52, 53]; // E3 F3: the minor second
const CLUSTER_HI: readonly number[] = [53, 59]; // F3 B3: the tritone over the root
/** In the break the alarm is a high two-note siren on the eighths. */
const SIREN: readonly number[] = [76, 77];

/** Hammer on a 5-in-16 Euclidean pattern. */
export const HAMMER_STEPS: readonly number[] = [0, 3, 6, 10, 13];
/** Anvil every three 16ths across the bar line, so its accent drifts against the kick. */
export const ANVIL_EVERY = 3;

const expLerp = (a: number, b: number, u: number): number => a * (b / a) ** Math.min(1, Math.max(0, u));

/** The alarm riff's cutoff journey across the song, Hz, at beat `b`. */
export function alarmCutoff(b: number): number {
  if (b < 16) return expLerp(240, 380, b / 16);
  if (b < 48) return expLerp(360, 2400, (b - 16) / 32);
  if (b < 80) return 1600 + 1200 * (0.5 - 0.5 * Math.cos((2 * Math.PI * (b - 48)) / 16));
  if (b < 96) return expLerp(600, 4200, (b - 80) / 16);
  if (b < 120) return 2000 + 1400 * (0.5 - 0.5 * Math.cos((2 * Math.PI * (b - 96)) / 8));
  return expLerp(2000, 260, (b - 120) / 8);
}

interface Kit {
  readonly kick: Samples;
  readonly clap: Samples;
  readonly ohh: Samples;
  readonly chh: readonly Samples[];
  readonly ride: Samples;
  readonly anvil: readonly Samples[];
  readonly hammer: readonly Samples[];
  readonly snare: Samples;
  readonly crash: Samples;
}

function makeKit(sr: number): Kit {
  return {
    kick: kickShot(sr, KICK_CLIPPED, 301),
    clap: clapShot(sr, 302),
    ohh: hatShot(sr, 303, 0.06, { length: 0.25, bright: 8400 }),
    chh: [hatShot(sr, 304, 0.018, { bright: 9000 }), hatShot(sr, 305, 0.022, { bright: 8600 })],
    ride: hatShot(sr, 306, 0.35, { tone: 3.3, noise: 0.35, length: 1, bright: 6500 }),
    anvil: [anvilShot(sr, 734, 0.12), anvilShot(sr, 487, 0.16), anvilShot(sr, 911, 0.1)],
    hammer: [hammerShot(sr, 307, 1400, 0.12), hammerShot(sr, 308, 2600, 0.09)],
    snare: snareShot(sr, 309, 230, 0.08),
    crash: crashShot(sr, 310),
  };
}

const CHH_LEVELS = [0.06, 0.04, 0.0, 0.045] as const;

interface DrumCtx {
  readonly out: Bus;
  readonly rumble: Samples;
  readonly verb: Samples;
  readonly kit: Kit;
  readonly at: (b: number) => number;
}

function drumBar(c: DrumCtx, bar: number): void {
  const { out, kit, at } = c;
  const b0 = bar * 4;
  const pos = (st: number): number => at(b0 + st / 4);
  const peak = inPeak(bar);
  const outro = bar >= 30;

  if (kickOn(bar)) {
    for (let beat = 0; beat < 4; beat++) {
      if ((bar === 19 || bar === 29) && beat === 3) continue;
      stamp(out, kit.kick, at(b0 + beat), 1);
      if (bar >= 4 && !outro) stampMono(c.rumble, kit.kick, at(b0 + beat), 1);
    }
  }
  if (bar >= 1) for (const st of [2, 6, 10, 14]) stamp(out, kit.ohh, pos(st), inBreak(bar) ? 0.1 : 0.15, 0.15);
  if (peak || (bar >= 8 && bar < 12)) {
    for (let st = 0; st < 16; st++) {
      const g = CHH_LEVELS[st % 4];
      if (g > 0) stamp(out, kit.chh[st % 2], pos(st), g, -0.25);
    }
  }
  if (peak) {
    stamp(out, kit.clap, pos(4), 0.38, 0.05);
    stamp(out, kit.clap, pos(12), 0.38, 0.05);
    stampMono(c.verb, kit.clap, pos(4), 0.25);
    stampMono(c.verb, kit.clap, pos(12), 0.25);
    for (let st = 2; st < 16; st += 4) stamp(out, kit.ride, pos(st), bar >= 24 ? 0.08 : 0.05, 0.35);
  }
  if (bar >= 4 && !inBreak(bar) && !outro) anvilRoll(c, bar, pos);
  if (bar >= 8 && !inBreak(bar) && !outro) {
    HAMMER_STEPS.forEach((st, k) => stamp(out, kit.hammer[k % 2], pos(st), k === 0 ? 0.2 : 0.14, k % 2 === 0 ? -0.35 : 0.35));
  }
  if (bar === 4 || bar === 12 || bar === 24) stamp(out, kit.crash, at(b0), 0.22, -0.1);
  drumFill(c, bar, pos);
}

/** One anvil every ANVIL_EVERY 16ths counted from the song start, so the accent rolls. */
function anvilRoll(c: DrumCtx, bar: number, pos: (st: number) => number): void {
  for (let st = 0; st < 16; st++) {
    const step = bar * 16 + st;
    if (step % ANVIL_EVERY !== 0) continue;
    const k = step / ANVIL_EVERY;
    const s = c.kit.anvil[k % 3];
    stamp(c.out, s, pos(st), k % 4 === 0 ? 0.17 : 0.1, k % 2 === 0 ? 0.45 : -0.45);
    stampMono(c.verb, s, pos(st), 0.07);
  }
}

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
  if (bar === 11 || bar === 19 || bar === 29) roll(8, 1, 0.1, 0.36);
  if (bar === 22) roll(0, 2, 0.08, 0.2);
  if (bar === 23) roll(0, 1, 0.14, 0.42);
}

function alarmBars(out: NoteOut, sr: number, beatSec: number, at: (b: number) => number): void {
  for (let bar = 0; bar < BARS; bar++) {
    if (inBreak(bar)) {
      for (let st = 0; st < 16; st += 2) {
        const b = bar * 4 + st / 4;
        pulseStab(out, at(b), sr, [SIREN[(st / 2) % 2]], beatSec * 0.45, 0.17, alarmCutoff(b), st % 4 === 0 ? -0.4 : 0.4);
      }
      continue;
    }
    const lift = bar >= 24 && bar < 30 && bar % 2 === 1 ? 2 : 0;
    const level = bar < 2 ? 0.2 : bar < 4 ? 0.28 : 0.4;
    for (const [st, hi] of ALARM) {
      const b = bar * 4 + st / 4;
      const notes = (hi ? CLUSTER_HI : CLUSTER_LO).map((n) => n + lift);
      pulseStab(out, at(b), sr, notes, beatSec * 0.35, level, alarmCutoff(b), st % 8 < 4 ? -0.15 : 0.15);
    }
  }
}

/** Offbeat pulse bass in the peaks (the rumble carries the low end elsewhere). */
function bassBars(music: Bus, sr: number, beatSec: number, at: (b: number) => number): void {
  for (let bar = 0; bar < BARS; bar++) {
    if (!inPeak(bar) && !(bar >= 8 && bar < 12)) continue;
    const gain = inPeak(bar) ? 0.3 : 0.18 + 0.02 * (bar - 8);
    for (const st of [2, 6, 10, 14]) pulseBass(music, at(bar * 4 + st / 4), sr, 40, beatSec * 0.2, gain, 0.45, 2.6);
  }
}

const DRONE: readonly number[] = [40, 47, 52, 53]; // E B E F: open fifth with the phrygian rub

function droneBars(music: Bus, sr: number, beatSec: number, at: (b: number) => number): void {
  for (let bar = 20; bar < 24; bar++) {
    padChord(music, at(bar * 4), sr, DRONE, beatSec * 4.2, 0.38, 500 + 250 * (bar - 20));
  }
}

/** Music bus level against the drums: keeps the beat stem clearly below the full mix. */
const MUSIC_LEVEL = 1.25;
const DRUM_LEVEL = 0.4;
const RUMBLE_LEVEL = 0.42;

function renderIndustrial(bpm: number, sr: number): RawLayers {
  const { total, beatSec, at } = beatClock(bpm, sr, BEATS);
  const drums = createBus(total);
  const music = createBus(total);
  const echo = new Float32Array(total);
  const verb = new Float32Array(total);

  alarmBars({ bus: music, send: echo, sendAmt: 0.55 }, sr, beatSec, at);
  bassBars(music, sr, beatSec, at);
  droneBars(music, sr, beatSec, at);
  for (let i = 0; i < total; i++) verb[i] = echo[i] * 0.5;
  delayInto(echo, music, sr, { seconds: beatSec * 0.75, feedback: 0.5, wet: 0.45, tone: 1700, pingPong: true });
  reverbInto(verb, music, sr, { size: 0.9, damp: 0.55, wet: 0.55, tail: 2.4 });
  verb.fill(0);
  duckBus(music, sr, beatSec, 0.45, Math.min(0.2, beatSec * 0.5), (b) => kickOn(Math.floor(b / 4)));
  stamp(music, sweepShot(sr, 311, beatSec * 16), at(32), 0.42);
  stamp(music, sweepShot(sr, 312, beatSec * 8), at(88), 0.5);
  scaleBus(music, MUSIC_LEVEL);

  const rumble = new Float32Array(total);
  const ctx: DrumCtx = { out: drums, rumble, verb, kit: makeKit(sr), at };
  for (let bar = 0; bar < BARS; bar++) drumBar(ctx, bar);
  reverbInto(verb, drums, sr, { size: 0.65, damp: 0.6, wet: 0.45, tail: 1.2 });
  scaleBus(drums, DRUM_LEVEL);
  // The rumble is the sub-bass under the kick, so it lives in the music layer (see track-techno).
  rumbleInto(music, rumble, sr, beatSec, RUMBLE_LEVEL, (b) => kickOn(Math.floor(b / 4)), 100);
  return { drums, music };
}

export const INDUSTRIAL: TrackModule = { beats: BEATS, sections: INDUSTRIAL_SECTIONS, drive: 1, render: renderIndustrial };
