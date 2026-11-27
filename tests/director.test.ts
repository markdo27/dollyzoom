import { describe, expect, it } from 'vitest';
import { ADJUST_LIMITS, NEUTRAL_ADJUST, type CameraAdjust } from '../src/camera-adjust';
import {
  BIG_SHOTS,
  DRIFT_SHOTS,
  NEUTRAL_POSE,
  directedAdjust,
  directorAt,
  type DirectorPose,
} from '../src/director';
import { sanitize } from '../src/settings';

const SECTIONS = [
  { start: 0, end: 16 },
  { start: 16, end: 48 },
  { start: 48, end: 64 },
  { start: 64, end: 80 },
  { start: 80, end: 112 },
  { start: 112, end: 128 },
];

const KEYS: (keyof DirectorPose)[] = ['dx', 'dy', 'dz', 'frame', 'vx', 'vy', 'high'];
const dist = (a: DirectorPose, b: DirectorPose): number =>
  Math.max(...KEYS.map((k) => (k === 'frame' ? Math.abs(Math.log(a.frame / b.frame)) : Math.abs(a[k] - b[k]))));

describe('director', () => {
  it('is a pure function of the beat: same beat, same shot', () => {
    for (const b of [0, 3.7, 15.99, 47.5, 127.9, 300.25]) {
      expect(directorAt(b, 'bold', SECTIONS, 128)).toEqual(directorAt(b, 'bold', SECTIONS, 128));
    }
  });

  it('off gives the neutral pose, and the base placement passes through untouched', () => {
    expect(directorAt(40, 'off', SECTIONS, 128).pose).toEqual(NEUTRAL_POSE);
    expect(directedAdjust(NEUTRAL_ADJUST, NEUTRAL_POSE, 5, true)).toEqual(NEUTRAL_ADJUST);
  });

  it('opens each section with a big shot and fills phrases with drift shots', () => {
    const bigIds = new Set(BIG_SHOTS.map((t) => t.id));
    const driftIds = new Set(DRIFT_SHOTS.map((t) => t.id));
    for (const s of SECTIONS) expect(bigIds.has(directorAt(s.start + 1, 'bold', SECTIONS, 128).treatment.id)).toBe(true);
    expect(driftIds.has(directorAt(33, 'bold', SECTIONS, 128).treatment.id)).toBe(true);
  });

  it('changes the look across the song', () => {
    const ids = new Set<string>();
    for (let b = 0; b < 128; b += 4) ids.add(directorAt(b, 'bold', SECTIONS, 128).treatment.id);
    expect(ids.size).toBeGreaterThanOrEqual(6);
    // Neighbouring shots differ.
    for (let i = 1; i < SECTIONS.length; i++) {
      const a = directorAt(SECTIONS[i].start - 8, 'bold', SECTIONS, 128).treatment.id;
      const b = directorAt(SECTIONS[i].start + 1, 'bold', SECTIONS, 128).treatment.id;
      expect(a).not.toBe(b);
    }
  });

  it('moves smoothly: no jump between consecutive 60 fps frames, loop seam included', () => {
    const step = 1 / 32; // a 60 fps frame at ~112 BPM
    let prev = directorAt(0, 'bold', SECTIONS, 128).pose;
    for (let b = step; b < 400; b += step) {
      const cur = directorAt(b, 'bold', SECTIONS, 128).pose;
      expect(dist(prev, cur)).toBeLessThan(0.06);
      prev = cur;
    }
  });

  it('lands each move exactly on the downbeat of the next shot', () => {
    for (const s of SECTIONS.slice(1)) {
      const shot = directorAt(s.start, 'bold', SECTIONS, 128);
      expect(dist(shot.pose, shot.treatment.from)).toBeLessThan(1e-9);
    }
  });

  it('soft mode moves less than bold', () => {
    let soft = 0;
    let bold = 0;
    for (let b = 0; b < 128; b += 0.5) {
      soft += dist(NEUTRAL_POSE, directorAt(b, 'soft', SECTIONS, 128).pose);
      bold += dist(NEUTRAL_POSE, directorAt(b, 'bold', SECTIONS, 128).pose);
    }
    expect(soft).toBeLessThan(bold * 0.7);
  });

  it('works without song sections (own music file)', () => {
    const ids = new Set<string>();
    for (let b = 0; b < 256; b += 8) ids.add(directorAt(b, 'bold', null).treatment.id);
    expect(ids.size).toBeGreaterThan(3);
  });

  it('keeps every camera value inside the slider ranges, even from an extreme base', () => {
    const base: CameraAdjust = { x: 7.9, y: -4.9, z: -39, frame: 2.4, vx: 0.85, vy: -0.85 };
    for (let b = 0; b < 128; b += 0.25) {
      const a = directedAdjust(base, directorAt(b, 'bold', SECTIONS, 128).pose, 10, b % 2 < 1);
      for (const k of Object.keys(ADJUST_LIMITS) as (keyof CameraAdjust)[]) {
        const [lo, hi] = ADJUST_LIMITS[k];
        expect(a[k]).toBeGreaterThanOrEqual(lo);
        expect(a[k]).toBeLessThanOrEqual(hi);
      }
    }
  });

  it('never drops the bottom edge of the frame below the user placement (no void under the set)', () => {
    const scale = 10;
    const bottom = (a: CameraAdjust): number => a.y - scale * a.frame;
    const bases: CameraAdjust[] = [NEUTRAL_ADJUST, { ...NEUTRAL_ADJUST, y: 1, frame: 1.3 }, { ...NEUTRAL_ADJUST, frame: 0.7 }];
    for (const base of bases) {
      for (const t of [...BIG_SHOTS, ...DRIFT_SHOTS]) {
        for (const p of [t.from, t.to]) {
          for (const hasHigh of [true, false]) {
            expect(bottom(directedAdjust(base, p, scale, hasHigh))).toBeGreaterThanOrEqual(bottom(base) - 1e-9);
          }
        }
      }
    }
  });

  it('keeps a zoom-in free to move down (only the widening is held up)', () => {
    const a = directedAdjust(NEUTRAL_ADJUST, { ...NEUTRAL_POSE, frame: 0.7, dy: -0.2 }, 10, true);
    expect(a.y).toBeCloseTo(-2);
    expect(a.frame).toBeCloseTo(0.7);
  });

  it('settings: off by default, unknown values fall back to off', () => {
    expect(sanitize(null).director).toBe('off');
    expect(sanitize({ director: 'bold' }).director).toBe('bold');
    expect(sanitize({ director: 'crazy' }).director).toBe('off');
    expect(sanitize({ director: 2 }).director).toBe('off');
  });
});
