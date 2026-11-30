// Strudel (https://strudel.cc, AGPL-3.0-or-later) as a music source. The pattern code is evaluated
// with Strudel's own transpiler and rendered offline through its superdough synth at the app's
// tempo: the whole song when the code declares a form (`const form = { intro: 16, ... }`, see
// strudel-form.ts), else one loop of STRUDEL_BARS bars. The music engine then plays the render like
// a song file, so the beat clock comes from the audio itself, exactly as for the other music sources.
//
// Strudel is loaded on first use only, so the rest of the app does not pay for it.
import type { StrudelHap, StrudelPattern } from '@strudel/core';
import { formOf, type StrudelForm } from './strudel-form';
import {
  STRUDEL_MAX_EVENTS,
  STRUDEL_SILENCE,
  STRUDEL_TAIL_BARS,
  foldTail,
  masterLoop,
  peakOf,
  strudelCps,
} from './strudel-loop';

const SAMPLE_RATE = 44100;
const CHANNELS = 2;
const MAX_POLYPHONY = 256;
/** The render pauses this often to schedule the next slice of notes. */
const SLICE_SECONDS = 2;
/** How far ahead of its slice each pause comes. */
const SLICE_LEAD_SECONDS = 0.05;

export interface StrudelRender {
  readonly buffer: AudioBuffer;
  readonly bpm: number;
  readonly events: number;
  /** The sections the render follows (one 'Loop' section when the code declares no form). */
  readonly form: StrudelForm;
  /** First sound that failed (an unknown sound name, say), or null when all played. */
  readonly warning: string | null;
}

type Lib = {
  readonly evaluate: typeof import('@strudel/transpiler').evaluate;
  readonly audio: typeof import('@strudel/webaudio');
};

let libLoading: Promise<Lib> | null = null;
/** Renders share Strudel's one global audio context, so they run one at a time. */
let queue: Promise<unknown> = Promise.resolve();

function loadLib(): Promise<Lib> {
  libLoading ??= (async () => {
    const [core, mini, tonal, audio, transpiler] = await Promise.all([
      import('@strudel/core'),
      import('@strudel/mini'),
      import('@strudel/tonal'),
      import('@strudel/webaudio'),
      import('@strudel/transpiler'),
    ]);
    await core.evalScope(core, mini, tonal, audio);
    mini.miniAllStrings();
    await audio.registerSynthSounds();
    return { evaluate: transpiler.evaluate, audio };
  })().catch((err: unknown) => {
    libLoading = null;
    throw err;
  });
  return libLoading;
}

const isPattern = (p: unknown): p is StrudelPattern =>
  typeof p === 'object' && p !== null && typeof (p as StrudelPattern).queryArc === 'function';

const messageOf = (err: unknown): string => (err instanceof Error ? err.message : String(err));

/** Evaluates `code` and returns the pattern it ends with. Throws a readable error otherwise. */
async function patternOf(lib: Lib, code: string): Promise<StrudelPattern> {
  if (!code.trim()) throw new Error('Write a Strudel pattern first, for example s("sbd*4").');
  let pattern: unknown;
  try {
    ({ pattern } = await lib.evaluate(code));
  } catch (err) {
    throw new Error(`Strudel: ${messageOf(err)}`);
  }
  if (!isPattern(pattern)) throw new Error('The code must end with a pattern, for example s("sbd*4").');
  return pattern;
}

function onsets(pattern: StrudelPattern, cps: number, bars: number): StrudelHap[] {
  let haps: StrudelHap[];
  try {
    haps = pattern.queryArc(0, bars, { _cps: cps });
  } catch (err) {
    throw new Error(`Strudel: ${messageOf(err)}`);
  }
  const starts = haps.filter((h) => h.hasOnset() && h.whole !== undefined);
  if (starts.length === 0) throw new Error('The pattern plays no notes.');
  if (starts.length > STRUDEL_MAX_EVENTS) {
    throw new Error(`The pattern plays ${starts.length} notes in ${bars} bars; keep it under ${STRUDEL_MAX_EVENTS}.`);
  }
  // Ascending onsets matter for controls that depend on the graph state, such as `cut`.
  return [...starts].sort((a, b) => a.whole!.begin.valueOf() - b.whole!.begin.valueOf());
}

/**
 * Schedules the notes on `ctx` a slice at a time and renders it; returns the raw buffer and the
 * first failure. Scheduling everything up front would put every note's filters and effects in the
 * graph for the whole render, which made even a 32-bar loop take longer than playing it. Pausing the
 * render each slice also lets superdough drop the voices that have finished.
 */
async function renderOn(lib: Lib, ctx: OfflineAudioContext, haps: StrudelHap[], cps: number): Promise<{ raw: AudioBuffer; warning: string | null }> {
  const { audio } = lib;
  audio.setAudioContext(ctx);
  audio.setSuperdoughAudioController(null); // rebuilt on `ctx` when first needed
  try {
    await audio.initAudio({ maxPolyphony: MAX_POLYPHONY });
    let warning: string | null = null;
    let next = 0;
    /** Schedules every note that starts before `end` seconds. */
    const scheduleUntil = async (end: number): Promise<void> => {
      for (; next < haps.length; next++) {
        const hap = haps[next];
        const t = hap.whole!.begin.valueOf() / cps;
        if (t >= end) return;
        try {
          hap.ensureObjectValue();
          await audio.superdough(hap.value, t, hap.duration.valueOf() / cps, cps, t);
        } catch (err) {
          warning ??= messageOf(err);
        }
      }
    };
    await scheduleUntil(SLICE_SECONDS);
    // Each pause comes a little before its slice, so its first notes are still in the future.
    for (let at = SLICE_SECONDS; at - SLICE_LEAD_SECONDS < ctx.length / ctx.sampleRate; at += SLICE_SECONDS) {
      const end = at + SLICE_SECONDS;
      void ctx.suspend(at - SLICE_LEAD_SECONDS).then(async () => {
        try {
          await scheduleUntil(end);
        } finally {
          await ctx.resume();
        }
      });
    }
    return { raw: await ctx.startRendering(), warning };
  } finally {
    audio.setAudioContext(null);
    audio.setSuperdoughAudioController(null);
    audio.resetGlobalEffects();
  }
}

async function renderNow(code: string, bpm: number): Promise<StrudelRender> {
  const form = formOf(code); // a bad form line fails here, before Strudel loads
  const lib = await loadLib();
  const pattern = await patternOf(lib, code);
  const cps = strudelCps(bpm);
  const haps = onsets(pattern, cps, form.bars);
  const loopFrames = Math.round((form.bars / cps) * SAMPLE_RATE);
  const tailFrames = Math.round((STRUDEL_TAIL_BARS / cps) * SAMPLE_RATE);
  const ctx = new OfflineAudioContext(CHANNELS, loopFrames + tailFrames, SAMPLE_RATE);
  const { raw, warning } = await renderOn(lib, ctx, haps, cps);
  const channels = Array.from({ length: raw.numberOfChannels }, (_, i) => raw.getChannelData(i));
  const looped = foldTail(channels, loopFrames);
  const peak = peakOf(looped);
  if (peak < STRUDEL_SILENCE) throw new Error(warning ? `No sound: ${warning}` : 'The pattern rendered silent.');
  // Mastered like the built-in tracks (glue, -14 LUFS, true-peak limit), so every song sits level.
  const mastered = masterLoop(looped, SAMPLE_RATE);
  const buffer = new AudioBuffer({ length: loopFrames, numberOfChannels: CHANNELS, sampleRate: SAMPLE_RATE });
  mastered.forEach((ch, i) => buffer.copyToChannel(ch, i));
  return { buffer, bpm, events: haps.length, form, warning };
}

/** Renders `code` into a seamless loop at `bpm`: its song form, or STRUDEL_BARS bars. Calls queue behind each other. */
export function renderStrudel(code: string, bpm: number): Promise<StrudelRender> {
  const run = queue.then(() => renderNow(code, bpm));
  queue = run.catch(() => undefined);
  return run;
}
