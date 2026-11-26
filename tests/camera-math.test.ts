import { describe, expect, test } from 'vitest';
import { cameraPose, distanceFor, easeInOut, fovAt, project } from '../src/camera-math';

const base = { minFovDeg: 1.2, maxFovDeg: 84, halfHeight: 3.3, aspect: 16 / 9, centre: [-0.7, 1.5, 0] as const, bounds: [-7.4, 6.6, -5.2, 10.2, -96.4, 0] as const };
const straight = { vx: 0, vy: 0 };
const corner = { vx: 0.84, vy: -0.86 };

describe('fovAt', () => {
  test('hits both ends and stays monotonic', () => {
    expect(fovAt(0, 1.2, 84)).toBeCloseTo(1.2, 6);
    expect(fovAt(1, 1.2, 84)).toBeCloseTo(84, 6);
    let prev = 0;
    for (let i = 0; i <= 20; i++) {
      const f = fovAt(i / 20, 1.2, 84);
      expect(f).toBeGreaterThan(prev);
      prev = f;
    }
  });
  test('clamps mix outside 0..1', () => {
    expect(fovAt(-1, 2, 80)).toBeCloseTo(2, 6);
    expect(fovAt(3, 2, 80)).toBeCloseTo(80, 6);
  });
});

describe('cameraPose', () => {
  const hw = 3.3 * (16 / 9);
  test('the front cut window never moves on screen, at any mix or vanishing point', () => {
    for (const shot of [straight, corner, { vx: -0.76, vy: 0.1 }]) {
      for (const mix of [0, 0.25, 0.5, 0.75, 1]) {
        const p = cameraPose({ ...base, mix, shot });
        const [l, b] = project(p, [-0.7 - hw, 1.5 - 3.3, 0]);
        const [r, t] = project(p, [-0.7 + hw, 1.5 + 3.3, 0]);
        expect(l).toBeCloseTo(-1, 6);
        expect(b).toBeCloseTo(-1, 6);
        expect(r).toBeCloseTo(1, 6);
        expect(t).toBeCloseTo(1, 6);
      }
    }
  });
  test('deep lines converge on the requested vanishing point in the wide view', () => {
    const p = cameraPose({ ...base, mix: 1, shot: corner });
    const far = project(p, [-3, 0, -5000]);
    expect(far[0]).toBeCloseTo(0.84, 2);
    expect(far[1]).toBeCloseTo(-0.86, 2);
  });
  test('flat end sits far away and square on, wide end sits close', () => {
    const flat = cameraPose({ ...base, mix: 0, shot: corner });
    const wide = cameraPose({ ...base, mix: 1, shot: straight });
    expect(flat.distance).toBeGreaterThan(100);
    expect(flat.position[0]).toBeCloseTo(-0.7, 6);
    expect(wide.distance).toBeLessThan(5);
    expect(distanceFor(3.3, 84)).toBeCloseTo(wide.distance, 6);
  });
  test('the camera never turns: the frustum is shifted, not rotated', () => {
    const p = cameraPose({ ...base, mix: 1, shot: corner });
    expect(p.position[0]).toBeCloseTo(-0.7 + 0.84 * hw, 6);
    expect(p.frustum.right).toBeLessThan(-p.frustum.left);
    expect(p.frustum.top).toBeGreaterThan(-p.frustum.bottom);
  });
  test('clip range always contains the whole scene box', () => {
    for (const mix of [0, 0.3, 0.6, 1]) {
      const p = cameraPose({ ...base, mix, shot: corner });
      expect(p.near).toBeLessThan(p.position[2] - base.bounds[5]);
      expect(p.far).toBeGreaterThan(p.position[2] - base.bounds[4]);
    }
  });
});

describe('easeInOut', () => {
  test('fixed points and symmetry', () => {
    for (const p of [1, 2, 4, 7]) {
      expect(easeInOut(0, p)).toBe(0);
      expect(easeInOut(1, p)).toBe(1);
      expect(easeInOut(0.5, p)).toBeCloseTo(0.5, 9);
      expect(easeInOut(0.2, p) + easeInOut(0.8, p)).toBeCloseTo(1, 9);
    }
  });
});
