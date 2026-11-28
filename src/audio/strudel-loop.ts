// Pure helpers for the Strudel music source: tempo maths and turning an offline render into a
// seamless loop. No Web Audio here, so these run in tests.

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

/** Gain that brings `peak` under STRUDEL_PEAK; 1 when it already fits. Never boosts. */
export function safeGain(peak: number): number {
  return peak > STRUDEL_PEAK ? STRUDEL_PEAK / peak : 1;
}
