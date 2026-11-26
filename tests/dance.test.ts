import { describe, expect, test } from 'vitest';
import { IDLE_POSE, MOVE_BEATS, ROUTINE_BEATS, danceAt, legAngles, type DancePose } from '../src/dance';

const values = (p: DancePose): number[] => [
  p.drop,
  p.sway,
  p.hop,
  p.lean,
  p.twist,
  p.nod,
  p.left.swing,
  p.left.lift,
  p.left.elbow,
  p.right.swing,
  p.right.lift,
  p.right.elbow,
];

describe('danceAt', () => {
  test('loops every routine', () => {
    for (const b of [0, 1.25, 9.5, 17.75, 30.1]) {
      const a = values(danceAt(b));
      values(danceAt(b + ROUTINE_BEATS)).forEach((v, i) => expect(v).toBeCloseTo(a[i], 9));
    }
  });

  test('sinks on the beat and rises between beats', () => {
    for (let beat = 0; beat < ROUTINE_BEATS; beat++) {
      if (beat % MOVE_BEATS === MOVE_BEATS - 1) continue; // blending into the next move
      expect(danceAt(beat).drop).toBeGreaterThan(danceAt(beat + 0.5).drop);
    }
  });

  test('lands on the beat during the hop move', () => {
    const start = MOVE_BEATS * 3;
    for (let beat = start; beat < start + MOVE_BEATS - 1; beat++) {
      expect(danceAt(beat).hop).toBeCloseTo(0, 6);
      expect(danceAt(beat + 0.5).hop).toBeGreaterThan(0.1);
    }
  });

  test('changes moves, so the figure never repeats one gesture for the whole song', () => {
    const lifts = [0, 1, 2, 3].map((m) => danceAt(m * MOVE_BEATS + 2).left.swing.toFixed(2));
    expect(new Set(lifts).size).toBe(4);
  });

  test('blends smoothly across a move change', () => {
    const edge = MOVE_BEATS;
    const step = 1 / 240;
    for (const key of ['drop', 'sway', 'hop', 'lean', 'twist', 'nod'] as const) {
      const jump = Math.abs(danceAt(edge + step)[key] - danceAt(edge - step)[key]);
      expect(jump).toBeLessThan(0.02);
    }
  });

  test('moves continuously inside every move, arms included', () => {
    const step = 1 / 240;
    for (let b = step; b < ROUTINE_BEATS - step; b += 0.25) {
      const a = values(danceAt(b - step));
      values(danceAt(b + step)).forEach((v, i) => expect(Math.abs(v - a[i])).toBeLessThan(0.1));
    }
  });

  test('stays finite and inside a sensible range', () => {
    for (let b = 0; b < ROUTINE_BEATS; b += 0.05) {
      const p = danceAt(b);
      for (const v of values(p)) expect(Number.isFinite(v)).toBe(true);
      expect(p.drop).toBeGreaterThanOrEqual(0);
      expect(p.drop).toBeLessThan(0.15);
      expect(p.hop).toBeGreaterThanOrEqual(0);
      expect(Math.abs(p.left.swing)).toBeLessThan(Math.PI);
      expect(Math.abs(p.right.swing)).toBeLessThan(Math.PI);
    }
  });

  test('falls back to idle for bad input', () => {
    expect(danceAt(Number.NaN)).toBe(IDLE_POSE);
    expect(values(danceAt(-3))).toEqual(values(danceAt(0)));
  });
});

describe('legAngles', () => {
  const leg = 0.78;

  test('keeps the ankle under its standing spot', () => {
    for (const [drop, sway] of [
      [0, 0],
      [0.08, 0],
      [0.05, 0.11],
      [0.09, -0.11],
    ]) {
      const a = legAngles(drop, sway, leg);
      const reach = leg * Math.cos(a.knee);
      expect(sway + reach * Math.sin(a.side)).toBeCloseTo(0, 9);
      expect(a.hipAboveAnkle).toBeCloseTo(reach * Math.cos(a.side), 9);
    }
  });

  test('sinks the hips by the asked drop when not swaying', () => {
    expect(leg - legAngles(0.08, 0, leg).hipAboveAnkle).toBeCloseTo(0.08, 9);
    expect(legAngles(0, 0, leg).knee).toBe(0);
  });

  test('caps the knee bend', () => {
    expect(legAngles(5, 0, leg).hipAboveAnkle).toBeGreaterThan(leg * 0.6);
  });
});
