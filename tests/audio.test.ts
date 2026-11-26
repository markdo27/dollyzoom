import { describe, expect, test } from 'vitest';
import { LOOP_BEATS, renderLoop } from '../src/audio/synth';
import { detectBeats } from '../src/audio/beat-detect';

const SR = 22050;

/** Repeats the built-in loop to `seconds`, optionally delayed by `lead` seconds of silence. */
function song(bpm: number, seconds: number, lead = 0): Float32Array {
  const loop = renderLoop(bpm, SR);
  const out = new Float32Array(Math.round(seconds * SR));
  const skip = Math.round(lead * SR);
  for (let i = skip; i < out.length; i++) out[i] = loop[(i - skip) % loop.length];
  return out;
}

describe('built-in loop', () => {
  test('is exactly LOOP_BEATS beats long and peaks safely', () => {
    const data = renderLoop(120, SR);
    expect(data.length).toBe(Math.round(LOOP_BEATS * 0.5 * SR));
    let peak = 0;
    for (const v of data) peak = Math.max(peak, Math.abs(v));
    expect(peak).toBeCloseTo(0.8, 3);
  });
});

describe('beat detection', () => {
  test.each([90, 97, 120, 128, 140])('finds %s BPM in the built-in loop', (bpm) => {
    const grid = detectBeats([song(bpm, 30)], SR);
    expect(grid).not.toBeNull();
    expect(Math.abs(grid!.bpm - bpm)).toBeLessThan(0.5);
  });
  test('finds the first beat after a silent lead-in', () => {
    const lead = 0.73;
    const bpm = 110;
    const grid = detectBeats([song(bpm, 30, lead)], SR)!;
    const period = 60 / bpm;
    const err = Math.abs(((grid.offset - lead) % period + period * 1.5) % period - period / 2);
    expect(err).toBeLessThan(0.03);
  });
  test('returns null for silence or very short audio', () => {
    expect(detectBeats([new Float32Array(SR * 10)], SR)).toBeNull();
    expect(detectBeats([song(120, 2)], SR)).toBeNull();
  });
});
