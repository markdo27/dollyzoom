import { describe, expect, test } from 'vitest';
import { beatLength, bpmFromTaps, paletteAt, swingAt, trainZAt } from '../src/timeline';

const opts = { bpm: 90, moveFraction: 0.9, easePower: 4 };

describe('swingAt', () => {
  test('alternates flat -> wide -> flat on each beat and holds at the end of the move', () => {
    const len = beatLength(90);
    expect(swingAt(0, opts).mix).toBe(0);
    expect(swingAt(len * 0.95, opts).mix).toBe(1);
    expect(swingAt(len * 1.0001, opts).mix).toBeCloseTo(1, 3);
    expect(swingAt(len * 1.95, opts).mix).toBe(0);
    expect(swingAt(len * 2.95, opts).mix).toBe(1);
  });
  test('one wide shot per round trip', () => {
    const len = beatLength(90);
    expect(swingAt(len * 0.5, opts).shotIndex).toBe(0);
    expect(swingAt(len * 1.5, opts).shotIndex).toBe(0);
    expect(swingAt(len * 2.5, opts).shotIndex).toBe(1);
  });
  test('clamps bpm', () => {
    expect(beatLength(1)).toBeCloseTo(2, 9);
    expect(beatLength(10_000)).toBeCloseTo(0.25, 9);
  });
});

describe('paletteAt', () => {
  const s = { everyBeats: 8, fadeBeats: 1, count: 3, start: 1 };
  test('holds the chosen palette, fades in the last beat, lands on the switch', () => {
    expect(paletteAt(0, s)).toEqual({ from: 1, to: 1, t: 0 });
    expect(paletteAt(7.5, s)).toEqual({ from: 1, to: 2, t: 0.5 });
    expect(paletteAt(8, s)).toEqual({ from: 2, to: 2, t: 0 });
    expect(paletteAt(16, s).from).toBe(0);
  });
  test('off means fixed', () => {
    expect(paletteAt(123, { ...s, everyBeats: 0 })).toEqual({ from: 1, to: 1, t: 0 });
  });
});

describe('bpmFromTaps', () => {
  test('averages steady taps and ignores a stale tap', () => {
    expect(bpmFromTaps([0])).toBeNull();
    expect(bpmFromTaps([10, 10.5, 11, 11.5])).toBe(120);
    expect(bpmFromTaps([0, 10, 10.5, 11])).toBe(120);
  });
});

describe('trainZAt', () => {
  const trip = { tripBeats: 24, farZ: -95, stopZ: -24, goneZ: 80 };
  test('starts far, stops at the platform, leaves past the camera', () => {
    expect(trainZAt(0, trip)).toBe(-95);
    expect(trainZAt(12, trip)).toBe(-24);
    expect(trainZAt(23.999, trip)).toBeGreaterThan(70);
    expect(trainZAt(24, trip)).toBe(-95);
  });
});
