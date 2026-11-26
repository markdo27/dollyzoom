import { describe, expect, test } from 'vitest';
import { cameraPose, distanceFor, easeInOut, fovAt } from '../src/camera-math';

const base = { minFovDeg: 1.2, maxFovDeg: 84, halfHeight: 3.3, centre: [-0.7, 1.5, -6] as const, bounds: [-7.4, 6.6, -5.2, 10.2, -96.4, 0] as const };
const straight = { x: 0, y: 0, yaw: 0, pitch: 0 };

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
  test('keeps the aim plane framed the same at every mix (the dolly zoom invariant)', () => {
    for (const mix of [0, 0.25, 0.5, 0.75, 1]) {
      const p = cameraPose({ ...base, mix, shot: straight });
      const dz = p.position[2] - p.target[2];
      const half = dz * Math.tan((p.fovDeg * Math.PI) / 360);
      expect(half).toBeCloseTo(3.3, 6);
    }
  });
  test('flat end sits far away, wide end sits close', () => {
    const flat = cameraPose({ ...base, mix: 0, shot: straight });
    const wide = cameraPose({ ...base, mix: 1, shot: straight });
    expect(flat.distance).toBeGreaterThan(100);
    expect(wide.distance).toBeLessThan(5);
    expect(distanceFor(3.3, 84)).toBeCloseTo(wide.distance, 6);
  });
  test('shot offsets only apply in the wide view', () => {
    const shot = { x: 2, y: 1, yaw: 10, pitch: 5 };
    const flat = cameraPose({ ...base, mix: 0, shot });
    expect(flat.target).toEqual([-0.7, 1.5, -6]);
    expect(flat.position[0]).toBeCloseTo(-0.7, 6);
    const wide = cameraPose({ ...base, mix: 1, shot });
    expect(wide.target[0]).toBeCloseTo(1.3, 6);
    expect(wide.position[0]).toBeGreaterThan(wide.target[0]); // yaw left means camera sits to the right
  });
  test('clip range always contains the whole scene box, even when turned', () => {
    for (const turn of [undefined, { yaw: 25, pitch: -15 }]) {
      for (const mix of [0, 0.3, 0.6, 1]) {
        const p = cameraPose({ ...base, mix, shot: { x: 1, y: 0, yaw: 12, pitch: -4 }, turn });
        const dir = p.target.map((t, i) => (t - p.position[i]) / p.distance);
        const b = base.bounds;
        for (const x of [b[0], b[1]]) for (const y of [b[2], b[3]]) for (const z of [b[4], b[5]]) {
          const d = (x - p.position[0]) * dir[0] + (y - p.position[1]) * dir[1] + (z - p.position[2]) * dir[2];
          if (d > 0) expect(p.near).toBeLessThan(d);
          expect(p.far).toBeGreaterThan(d);
        }
      }
    }
  });
  test('user turn applies even in the flat view', () => {
    const flat = cameraPose({ ...base, mix: 0, shot: straight, turn: { yaw: 20, pitch: 0 } });
    expect(flat.target).toEqual([-0.7, 1.5, -6]);
    expect(flat.position[0]).toBeGreaterThan(50);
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
