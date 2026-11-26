import { describe, expect, test } from 'vitest';
import { LOOP_BEATS, TRACK_SECTIONS, renderLoop, renderTrackStereo, sectionAt } from '../src/audio/synth';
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

describe('built-in full-structure track', () => {
  test('is 128 beats long with 6 musical sections, stereo width, and safe peak', () => {
    expect(LOOP_BEATS).toBe(128);
    expect(TRACK_SECTIONS.length).toBe(6);
    expect(sectionAt(0).name).toBe('Intro');
    expect(sectionAt(24).name).toBe('Verse');
    expect(sectionAt(52).name).toBe('Build-up');
    expect(sectionAt(72).name).toBe('Drop');
    expect(sectionAt(100).name).toBe('Breakdown');
    expect(sectionAt(120).name).toBe('Finale & Outro');

    const [l, r] = renderTrackStereo(120, SR);
    expect(l.length).toBe(Math.round(LOOP_BEATS * 0.5 * SR));
    expect(r.length).toBe(l.length);
    let peak = 0;
    let stereoDiff = 0;
    for (let i = 0; i < l.length; i++) {
      peak = Math.max(peak, Math.abs(l[i]), Math.abs(r[i]));
      stereoDiff += Math.abs(l[i] - r[i]);
    }
    expect(peak).toBeCloseTo(0.8, 3);
    expect(stereoDiff / l.length).toBeGreaterThan(0.005);

    // Drop (beats 64..96) has higher RMS energy than Intro (beats 0..16).
    const rms = (fromBeat: number, toBeat: number) => {
      const a = Math.round(fromBeat * 0.5 * SR);
      const b = Math.round(toBeat * 0.5 * SR);
      let s = 0;
      for (let i = a; i < b; i++) s += l[i] * l[i];
      return Math.sqrt(s / (b - a));
    };
    expect(rms(64, 96)).toBeGreaterThan(rms(0, 16) * 1.15);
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
