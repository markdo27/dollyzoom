import { describe, expect, test } from 'vitest';
import { FLAT, beatLength, bpmFromTaps, paletteAt, stepBeats, swingAt, swingPattern, trainZAt, vertigoAt } from '../src/timeline';

const shots = [
  { vx: 0.04, vy: 0 },
  { vx: 0.84, vy: -0.86 },
  { vx: 0.76, vy: 0.8 },
  { vx: -0.76, vy: 0.1 },
];
const opts = { bpm: 90, moveFraction: 0.3, easePower: 4, shots, varied: true };
const len = beatLength(90);
const at = (beat: number, phase: number) => swingAt(len * (beat + phase), opts);

describe('swingPattern', () => {
  test('follows the reference: wide, flat, wide, then the three other views, then flat', () => {
    expect(swingPattern(4, true)).toEqual([0, FLAT, 0, 1, 2, 3, FLAT]);
    expect(swingPattern(4, false)).toEqual([0, FLAT]);
    expect(swingPattern(1, true)).toEqual([0, FLAT]);
  });
});

describe('swingAt', () => {
  test('opens flat, moves in the first 30% of the beat, then holds', () => {
    expect(at(0, 0).mix).toBe(0);
    expect(at(0, 0.29).mix).toBeLessThan(1);
    expect(at(0, 0.31).mix).toBe(1);
    expect(at(1, 0.5).mix).toBe(0);
    expect(at(2, 0.9).mix).toBe(1);
  });
  test('wide to wide keeps the lens wide and slides the vanishing point', () => {
    for (const ph of [0, 0.1, 0.2, 0.5]) expect(at(3, ph).mix).toBe(1);
    expect(at(3, 0.31).shot.vx).toBeGreaterThan(0.84);
    expect(at(3, 0.31).shot.vy).toBeLessThan(-0.86);
    expect(at(5, 0.4).shot.vx).toBeLessThan(-0.76);
    expect(at(6, 0.5).mix).toBe(0);
    expect(at(7, 0.5).shot.vx).toBeCloseTo(0.04, 1);
  });
  test('the vanishing point is continuous across beat boundaries', () => {
    for (let b = 1; b < 14; b++) {
      const before = at(b - 1, 0.99999);
      const after = at(b, 0);
      expect(after.mix).toBeCloseTo(before.mix, 3);
      if (after.mix > 0) {
        expect(after.shot.vx).toBeCloseTo(before.shot.vx, 3);
        expect(after.shot.vy).toBeCloseTo(before.shot.vy, 3);
      }
    }
  });
  test('clamps bpm', () => {
    expect(beatLength(1)).toBeCloseTo(2, 9);
    expect(beatLength(10_000)).toBeCloseTo(0.25, 9);
  });
});

describe('vertigoAt', () => {
  test('pushes in and pulls out smoothly over the cycle', () => {
    expect(vertigoAt(0, 90, 8).mix).toBeCloseTo(0, 9);
    expect(vertigoAt(len * 4, 90, 8).mix).toBeCloseTo(1, 9);
    expect(vertigoAt(len * 8, 90, 8).mix).toBeCloseTo(0, 9);
    expect(vertigoAt(len * 2, 90, 8).mix).toBeCloseTo(0.5, 9);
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

describe('stepBeats', () => {
  test('holds each pose for a whole stop-motion frame of wall time', () => {
    // 120 BPM: a beat is 0.5 s, so at 12 fps one frame is 1/6 beat.
    expect(stepBeats(0, 120, 12)).toBe(0);
    expect(stepBeats(0.1, 120, 12)).toBe(0);
    expect(stepBeats(1 / 6 + 1e-9, 120, 12)).toBeCloseTo(1 / 6, 9);
    expect(stepBeats(4.95, 120, 12)).toBeCloseTo(29 / 6, 9);
  });

  test('never runs ahead of the clock or more than one frame behind', () => {
    for (let b = 0; b < 10; b += 0.037) {
      const s = stepBeats(b, 97, 12);
      expect(s).toBeLessThanOrEqual(b + 1e-9);
      expect(b - s).toBeLessThan((97 / 60) / 12 + 1e-9);
    }
  });

  test('passes the clock through for bad input', () => {
    expect(stepBeats(3.3, 120, 0)).toBe(3.3);
    expect(stepBeats(3.3, Number.NaN, 12)).toBe(3.3);
    expect(Number.isNaN(stepBeats(Number.NaN, 120, 12))).toBe(true);
  });
});
