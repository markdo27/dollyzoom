import { describe, expect, test } from 'vitest';
import {
  DANCE_STYLE_IDS,
  IDLE_POSE,
  MOVE_BEATS,
  ROUTINE_BEATS,
  ROUTINE_TRAVEL,
  danceAt,
  faceAnchorAt,
  faceAt,
  routineTravel,
  stepAt,
  travelAt,
  turnAt,
  type DancePose,
} from '../src/dance';

const values = (p: DancePose): number[] => [
  p.drop,
  p.sway,
  p.hop,
  p.lean,
  p.twist,
  p.nod,
  p.stride,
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

describe('travel, step, spin and audience facing', () => {
  test('travelAt advances monotonically and adds ROUTINE_TRAVEL per routine', () => {
    let prev = -1;
    for (let b = 0; b <= ROUTINE_BEATS * 2; b += 0.1) {
      const d = travelAt(b, true);
      expect(d).toBeGreaterThanOrEqual(prev - 1e-9);
      prev = d;
    }
    expect(travelAt(ROUTINE_BEATS, false)).toBeCloseTo(ROUTINE_TRAVEL, 9);
    expect(travelAt(ROUTINE_BEATS + 5.2, true) - travelAt(5.2, true)).toBeCloseTo(ROUTINE_TRAVEL, 9);
  });

  test('stepAt spans 0..1 on every beat', () => {
    for (let beat = 0; beat < ROUTINE_BEATS; beat++) {
      expect(stepAt(beat)).toBeCloseTo(0, 9);
      expect(stepAt(beat + 0.5)).toBeCloseTo(0.5, 6);
      expect(stepAt(beat + 0.999)).toBeGreaterThan(0.99);
    }
  });

  test('turnAt makes one full spin across the hop move and stays 0 elsewhere', () => {
    expect(turnAt(4)).toBe(0);
    expect(turnAt(MOVE_BEATS * 3 + 0.2)).toBe(0);
    expect(turnAt(MOVE_BEATS * 3 + 7.999)).toBeCloseTo(Math.PI * 2, 2);
  });

  test('faceAt turns toward the audience only during the sway move and anchors cleanly', () => {
    expect(faceAt(2)).toBe(0);
    expect(faceAt(MOVE_BEATS * 2 + 4)).toBeCloseTo(1, 9);
    expect(faceAnchorAt(MOVE_BEATS * 2 + 4.5)).toBe(MOVE_BEATS * 2);
  });
});

describe('dance styles (cool, chill, street, upbeat)', () => {
  test.each(DANCE_STYLE_IDS)('style %s loops cleanly, stays finite and advances monotonically', (style) => {
    let prev = -1;
    for (let b = 0; b < ROUTINE_BEATS; b += 0.25) {
      const p = danceAt(b, style);
      for (const v of values(p)) expect(Number.isFinite(v)).toBe(true);
      const d = travelAt(b, true, style);
      expect(d).toBeGreaterThanOrEqual(prev - 1e-9);
      prev = d;
    }
    expect(travelAt(ROUTINE_BEATS, false, style)).toBeCloseTo(routineTravel(style), 9);
    const a = values(danceAt(3.5, style));
    values(danceAt(3.5 + ROUTINE_BEATS, style)).forEach((v, i) => expect(v).toBeCloseTo(a[i], 9));
  });

  test('cool, chill and street styles keep feet grounded (zero happy hop) while grooving on the beat', () => {
    for (const style of ['cool', 'chill', 'street'] as const) {
      for (let b = 0; b < ROUTINE_BEATS; b += 0.25) {
        expect(danceAt(b, style).hop).toBe(0);
      }
      // Still pulses downward on beat 2 compared to mid-beat 2.5.
      expect(danceAt(2, style).drop).toBeGreaterThan(danceAt(2.5, style).drop);
    }
    // Chill covers less ground per routine than energetic upbeat.
    expect(routineTravel('chill')).toBeLessThan(routineTravel('upbeat'));
  });
});

describe('Berlin techno style', () => {
  const at = (move: number, beat: number, phase: number): DancePose =>
    danceAt(move * MOVE_BEATS + beat + phase, 'techno');

  test('is offered as a style', () => {
    expect(DANCE_STYLE_IDS).toContain('techno');
  });

  test('dances on the spot: least ground of any style', () => {
    for (const other of DANCE_STYLE_IDS.filter((s) => s !== 'techno')) {
      expect(routineTravel('techno')).toBeLessThan(routineTravel(other));
    }
  });

  test('knees sink hardest just after the kick, not between kicks', () => {
    for (const move of [0, 1]) {
      expect(at(move, 2, 0.1).drop).toBeGreaterThan(at(move, 2, 0.5).drop + 0.04);
    }
  });

  test('the stomp move hits twice per beat (on the kick and the off-beat)', () => {
    const onKick = at(3, 2, 0.1).drop;
    const offBeat = at(3, 2, 0.6).drop;
    const between = at(3, 2, 0.3).drop;
    expect(Math.abs(onKick - offBeat)).toBeLessThan(0.01);
    expect(onKick).toBeGreaterThan(between + 0.03);
  });

  test('stays grounded and never spins', () => {
    for (let b = 0; b < ROUTINE_BEATS; b += 0.05) {
      expect(danceAt(b, 'techno').hop).toBeLessThanOrEqual(0.05);
      expect(turnAt(b, 'techno')).toBe(0);
    }
  });
});
