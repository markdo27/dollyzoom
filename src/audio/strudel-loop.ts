// Pure helpers for the Strudel music source: tempo maths and turning an offline render into a
// seamless, mastered loop. No Web Audio here, so these run in tests.
import { masterLayers } from './master';

/** Bars rendered per loop. 32 bars = 128 beats, the length of the built-in songs and of Story. */
export const STRUDEL_BARS = 32;
/** Extra bars rendered after the loop so reverb and delay tails can wrap onto its start. */
export const STRUDEL_TAIL_BARS = 2;
/** A pattern busier than this over the loop would take too long to render in the browser. */
export const STRUDEL_MAX_EVENTS = 12000;
/** Quieter than this everywhere counts as silence. */
export const STRUDEL_SILENCE = 1e-4;
/** Louder than this gets scaled down so the loop does not clip. */
export const STRUDEL_PEAK = 0.95;

/** Strudel counts cycles per second; one cycle is one 4/4 bar here. */
export function strudelCps(bpm: number): number {
  if (!Number.isFinite(bpm) || bpm <= 0) throw new Error('BPM must be a positive number.');
  return bpm / 60 / 4;
}

/** Seconds of one loop at `bpm`. */
export function loopSeconds(bpm: number, bars = STRUDEL_BARS): number {
  return bars / strudelCps(bpm);
}

/**
 * Cuts each channel to `loopFrames` and adds what rang on past the end back onto the start, so the
 * loop sounds like the pattern kept going. Returns new arrays; the input is left as it was.
 */
export function foldTail(channels: readonly Float32Array[], loopFrames: number): Float32Array<ArrayBuffer>[] {
  if (!Number.isInteger(loopFrames) || loopFrames <= 0) throw new Error('The loop must be at least one frame long.');
  return channels.map((src) => {
    const out = new Float32Array(loopFrames);
    out.set(src.subarray(0, Math.min(loopFrames, src.length)));
    for (let i = loopFrames; i < src.length; i++) out[i % loopFrames] += src[i];
    return out;
  });
}

/** Largest absolute sample over all channels. */
export function peakOf(channels: readonly Float32Array[]): number {
  let peak = 0;
  for (const ch of channels) {
    for (let i = 0; i < ch.length; i++) {
      const v = Math.abs(ch[i]);
      if (v > peak) peak = v;
    }
  }
  return peak;
}

/** Soft-clip glue on the loop, set on a render scaled to a peak of 1 (the built-in tracks use 0.9-1.1). */
export const STRUDEL_DRIVE = 1;

/**
 * Masters a loop the way the built-in tracks are: soft-clip glue, DC blocking, loudness matched to
 * TARGET_LUFS and a true-peak limiter, all wrapping round the loop so the seam stays seamless. The
 * raw level does not matter, so a pattern sits at the same loudness as every other song. Returns
 * new arrays; the input is left as it was.
 */
export function masterLoop(channels: readonly Float32Array[], sampleRate: number): Float32Array<ArrayBuffer>[] {
  if (channels.length < 1 || channels.length > 2) throw new Error('A loop has one or two channels.');
  const peak = peakOf(channels);
  if (!(peak >= STRUDEL_SILENCE)) throw new Error('The pattern rendered silent.');
  const scaled = channels.map((ch) => Float32Array.from(ch, (v) => v / peak));
  const [l, r = l.slice()] = scaled;
  const silent = { l: new Float32Array(l.length), r: new Float32Array(l.length) };
  const { rest } = masterLayers({ drums: silent, music: { l, r } }, STRUDEL_DRIVE, sampleRate);
  return channels.length === 1 ? [rest.left] : [rest.left, rest.right];
}

/** Gain that brings `peak` under STRUDEL_PEAK; 1 when it already fits. Never boosts. */
export function safeGain(peak: number): number {
  return peak > STRUDEL_PEAK ? STRUDEL_PEAK / peak : 1;
}
