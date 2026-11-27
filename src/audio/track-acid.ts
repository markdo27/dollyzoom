// Acid house / techno in A minor (128 beats = 32 bars). A 303-style line squelches through a
// resonant ladder whose cutoff sweeps across the sections, over a 909-style kit.
//
//   0..16   Intro      - kick and hats, the acid line creeps in almost closed
//  16..48   Acid Rise  - clap and open hats enter, cutoff opens bar by bar, snare roll + sweep
//  48..80   Drop       - ride, percussion, pad, the line wide open and swelling
//  80..96   Break      - drums drop out, square-wave acid with long slides, roll into the drop
//  96..120  Drop 2     - darker phrygian line, filter at its widest, double claps on the turns
// 120..128  Outro      - the filter closes back down into the intro
import { beatClock, createBus, scaleBus, stamp, stampMono, type Bus, type Samples } from './dsp';
import { clapShot, crashShot, hatShot, KICK_909, kickShot, snareShot, sweepShot, tickShot } from './drums';
import { delayInto, duckBus, reverbInto } from './fx';
import { parseAcid, renderAcidLine, type AcidKnobs, type AcidStep } from './tb303';
import type { RawLayers, TrackModule, TrackSection } from './track-types';
import { padChord } from './voices';

const BEATS = 128;
const BARS = BEATS / 4;
const ROOT = 45; // A2
// Stem balance: the 303 leads the mix, so the beat stem is a clear step down from the full song.
const DRUM_LEVEL = 0.62;
const MUSIC_LEVEL = 1.4;

export const ACID_SECTIONS: readonly TrackSection[] = [
  { start: 0, end: 16, name: 'Intro' },
  { start: 16, end: 48, name: 'Acid Rise' },
  { start: 48, end: 80, name: 'Drop' },
  { start: 80, end: 96, name: 'Break' },
  { start: 96, end: 120, name: 'Drop 2' },
  { start: 120, end: 128, name: 'Outro' },
];

const PAT = {
  a: ['0a', '0', '12s', '0', '3', '-', '0a', '7s', '5', '0', '12a', '10s', '7', '0', '3as', '0'],
  a2: ['0a', '0', '12s', '0', '3', '-', '0a', '7s', '5', '-', '15as', '12s', '10', '7s', '5a', '3s'],
  b: ['0a', '12s', '0', '1', '0a', '-', '7', '12as', '10s', '7', '0', '3a', '0', '15s', '12', '1s'],
  b2: ['0a', '12s', '0', '1', '0a', '-', '7', '12as', '10s', '7', '-', '3a', '5s', '7s', '10a', '12s'],
  brk: ['0a', '-', '-', '12s', '10s', '7', '-', '-', '0a', '-', '3s', '5s', '7', '-', '-', '-'],
  tail: ['0a', '0', '12s', '0', '3', '-', '0a', '7', '-', '-', '-', '-', '-', '-', '-', '-'],
  rest: Array.from({ length: 16 }, () => '-'),
} as const;

const AM9: readonly number[] = [57, 60, 64, 71]; // A C E B
const DM7: readonly number[] = [50, 57, 60, 65]; // D A C F

// Root movement inside each 8-bar phrase: A A A A D D A A (stays inside A natural minor).
const PHRASE_SHIFT = [0, 0, 0, 0, 5, 5, 0, 0] as const;

function patternFor(bar: number): { tokens: readonly string[]; shift: number } {
  const shift = PHRASE_SHIFT[bar % 8];
  if (bar < 2) return { tokens: PAT.rest, shift: 0 };
  if (bar < 4) return { tokens: PAT.a, shift: 0 };
  if (bar < 20) return { tokens: bar % 4 === 3 ? PAT.a2 : PAT.a, shift };
  if (bar < 24) return { tokens: bar === 23 ? PAT.a2 : PAT.brk, shift: 0 };
  if (bar < 30) return { tokens: bar % 2 === 1 && bar !== 25 ? PAT.b2 : PAT.b, shift: 0 };
  return { tokens: bar === 30 ? PAT.a : PAT.tail, shift: 0 };
}

function acidSteps(): AcidStep[] {
  const steps: AcidStep[] = [];
  for (let bar = 0; bar < BARS; bar++) {
    const { tokens, shift } = patternFor(bar);
    steps.push(...parseAcid(tokens, ROOT + shift));
  }
  return steps;
}

const expLerp = (a: number, b: number, u: number): number => a * (b / a) ** Math.min(1, Math.max(0, u));

/** Panel automation: the slow cutoff journey that makes the line squelch differently per section. */
function acidKnobs(step: number): AcidKnobs {
  const b = step / 4;
  if (b < 16) return { cutoff: expLerp(150, 330, b / 16), reso: 0.82, envMod: 1.6, decay: 0.22, square: false, send: 0.1 };
  if (b < 48) {
    const u = (b - 16) / 32;
    return { cutoff: expLerp(280, 1000, u), reso: 0.86, envMod: 2 + 0.6 * u, decay: 0.26 + 0.18 * u, square: false, send: 0.2 };
  }
  if (b < 80) {
    const swell = 0.5 - 0.5 * Math.cos((2 * Math.PI * (b - 48)) / 32);
    return { cutoff: 650 + 1100 * swell, reso: 0.88, envMod: 2.6, decay: 0.38, square: false, send: 0.3 };
  }
  if (b < 96) {
    const u = (b - 80) / 16;
    const cutoff = u < 0.5 ? expLerp(1500, 240, u * 2) : expLerp(240, 1300, (u - 0.5) * 2);
    return { cutoff, reso: 0.93, envMod: 3, decay: 0.55, square: b < 92, send: 0.45 };
  }
  if (b < 120) {
    const u = (b - 96) / 24;
    const wobble = 1 + 0.3 * Math.sin((2 * Math.PI * (b - 96)) / 16);
    return { cutoff: expLerp(850, 2300, u) * wobble, reso: 0.9, envMod: 3, decay: 0.34, square: false, send: 0.32 };
  }
  return { cutoff: expLerp(1400, 170, (b - 120) / 8), reso: 0.85, envMod: 2, decay: 0.25, square: false, send: 0.25 };
}

interface Kit {
  readonly kick: Samples;
  readonly claps: readonly Samples[];
  readonly chh: readonly Samples[];
  readonly ohh: Samples;
  readonly ride: Samples;
  readonly snare: Samples;
  readonly crash: Samples;
  readonly tick: Samples;
}

function makeKit(sr: number): Kit {
  return {
    kick: kickShot(sr, KICK_909, 21),
    claps: [clapShot(sr, 31), clapShot(sr, 32)],
    chh: [hatShot(sr, 41, 0.026), hatShot(sr, 42, 0.03), hatShot(sr, 43, 0.024)],
    ohh: hatShot(sr, 44, 0.16, { length: 0.55 }),
    ride: hatShot(sr, 45, 0.36, { tone: 2.9, noise: 0.35, length: 1.3, bright: 5200 }),
    snare: snareShot(sr, 46, 205, 0.11),
    crash: crashShot(sr, 47),
    tick: tickShot(sr, 1650),
  };
}

const inDrop = (bar: number): boolean => (bar >= 12 && bar < 20) || (bar >= 24 && bar < 30);
const inBreak = (bar: number): boolean => bar >= 20 && bar < 24;
const HAT_LEVELS = [0.15, 0.07, 0.2, 0.09] as const;
const SWING = 0.03; // beats added to every odd 16th

function drumBar(out: Bus, clapSend: Samples, kit: Kit, bar: number, at: (b: number) => number): void {
  const b0 = bar * 4;
  const pos = (st: number): number => at(b0 + st / 4 + (st % 2 === 1 ? SWING : 0));
  const clap = (st: number, g: number, pan = 0.05): void => {
    const s = kit.claps[(bar + st) % 2];
    stamp(out, s, pos(st), g, pan);
    stampMono(clapSend, s, pos(st), g);
  };
  const brk = inBreak(bar);
  const drop = inDrop(bar);

  // Kick: four on the floor, out in the break, a gap before the break and before the loop end.
  for (let beat = 0; beat < 4; beat++) {
    if (brk) break;
    if ((bar === 19 || bar === 29) && beat === 3) continue;
    stamp(out, kit.kick, at(b0 + beat), bar < 2 ? 0.85 : 1);
  }
  if (drop && bar % 4 === 2) stamp(out, kit.kick, pos(14), 0.45);

  // Claps on 2 and 4 once the rise starts; a lonely wet clap in the break.
  if (bar >= 4 && !brk) {
    clap(4, 0.5);
    clap(12, 0.5);
    if (drop && bar % 8 === 7) clap(15, 0.28, -0.2);
  } else if (brk && bar < 23) {
    clap(12, 0.42, 0.25);
  }

  // Hats: 8ths in the intro, 16ths after, open hats on the offbeat from mid-rise.
  for (let st = 0; st < 16; st++) {
    if (bar < 2 && st % 4 !== 2) continue;
    if (bar < 4 && st % 2 === 1) continue;
    if (brk && bar < 22) continue;
    const open = st % 4 === 2 && bar >= 8 && !brk;
    if (open) stamp(out, kit.ohh, pos(st), 0.16, 0.18);
    else stamp(out, kit.chh[(st + bar) % 3], pos(st), HAT_LEVELS[st % 4] * (bar < 4 ? 0.8 : 1), -0.22);
  }

  if (drop) {
    for (let st = 0; st < 16; st += 2) stamp(out, kit.ride, pos(st), st % 4 === 2 ? 0.1 : 0.065, 0.35);
    for (const st of [3, 6, 11, 14]) stamp(out, kit.tick, pos(st), 0.11, st < 8 ? -0.45 : 0.45);
  }

  if (bar === 4 || bar === 12 || bar === 24) stamp(out, kit.crash, at(b0), 0.24, -0.1);
  drumFill(out, kit, bar, pos, clap);
}

/** Fills on the last bar before every section change. */
function drumFill(out: Bus, kit: Kit, bar: number, pos: (st: number) => number, clap: (st: number, g: number, pan?: number) => void): void {
  if (bar === 3) for (let st = 12; st < 16; st++) clap(st, 0.2 + 0.08 * (st - 12));
  if (bar === 11 || bar === 23) {
    for (let st = 0; st < 16; st++) {
      if (bar === 23 && st < 8 && st % 2 === 1) continue;
      stamp(out, kit.snare, pos(st), 0.12 + 0.3 * (st / 15), st % 2 === 0 ? -0.15 : 0.15);
    }
  }
  if (bar === 19 || bar === 29) {
    stamp(out, kit.ohh, pos(12), 0.2, 0.2);
    for (const st of [13, 14, 15]) clap(st, 0.32, st === 14 ? -0.25 : 0.2);
  }
}

function renderAcid(bpm: number, sr: number): RawLayers {
  const clock = beatClock(bpm, sr, BEATS);
  const { total, beatSec, at } = clock;
  const drums = createBus(total);
  const music = createBus(total);
  const send = new Float32Array(total);

  // The acid line with its ping-pong dotted-8th delay.
  renderAcidLine(music, sr, beatSec / 4, acidSteps(), acidKnobs, { gain: 0.5, pan: 0, drive: 1.5 }, send);
  delayInto(send, music, sr, { seconds: beatSec * 0.75, feedback: 0.42, wet: 0.55, tone: 2400, pingPong: true });
  send.fill(0);

  // Dark pad underneath the drops and the break.
  for (let bar = 8; bar < BARS; bar++) {
    const chord = PHRASE_SHIFT[bar % 8] === 5 ? DM7 : AM9;
    const gain = inBreak(bar) ? 0.17 : bar < 12 ? 0.06 : bar >= 30 ? 0.05 : 0.1;
    const cut = inBreak(bar) ? 1100 : 760;
    padChord(music, at(bar * 4), sr, chord, beatSec * 4.1, gain, cut);
  }
  duckBus(music, sr, beatSec, 0.38, Math.min(0.2, beatSec * 0.55), (b) => {
    const bar = Math.floor(b / 4);
    return !inBreak(bar);
  });
  // Sweeps are FX, so they ride with the music layer.
  stamp(music, sweepShot(sr, 51, beatSec * 8), at(40), 0.5);
  stamp(music, sweepShot(sr, 52, beatSec * 8), at(88), 0.55);
  scaleBus(music, MUSIC_LEVEL);

  const kit = makeKit(sr);
  for (let bar = 0; bar < BARS; bar++) drumBar(drums, send, kit, bar, at);
  reverbInto(send, drums, sr, { size: 0.55, damp: 0.5, wet: 0.6, tail: 1.2 });
  scaleBus(drums, DRUM_LEVEL);
  return { drums, music };
}

export const ACID: TrackModule = { beats: BEATS, sections: ACID_SECTIONS, drive: 0.9, render: renderAcid };
