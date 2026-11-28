import { describe, expect, test } from 'vitest';
import { cameraPose, type Bounds, type CameraPose } from '../src/camera-math';
import { ORBIT_MAX_FOV, orbitForward, orbitPose } from '../src/orbit';
import { storyAt } from '../src/story';

const BOUNDS: Bounds = [-20, 20, -2, 24, -168, 0];
const PIVOT = [-1.5, 1.05, -20] as const;

function basePose(mix = 0.5): CameraPose {
  return cameraPose({
    mix,
    minFovDeg: 12,
    maxFovDeg: 78,
    halfHeight: 2.3,
    aspect: 16 / 9,
    centre: PIVOT,
    shot: { vx: 0, vy: 0 },
    bounds: BOUNDS,
  });
}

/** Screen position (-1..1) of a world point for an orbited pose. */
function projectYaw(p: CameraPose, yaw: number, point: readonly [number, number, number]): [number, number] {
  const d = [point[0] - p.position[0], point[1] - p.position[1], point[2] - p.position[2]];
  // Camera space: undo the yaw about +y.
  const c = Math.cos(-yaw);
  const s = Math.sin(-yaw);
  const x = d[0] * c + d[2] * s;
  const z = -d[0] * s + d[2] * c;
  const depth = -z;
  const sx = (x * p.near) / depth;
  const sy = (d[1] * p.near) / depth;
  const f = p.frustum;
  return [(2 * (sx - f.left)) / (f.right - f.left) - 1, (2 * (sy - f.bottom)) / (f.top - f.bottom) - 1];
}

const horiz = (p: CameraPose): number => Math.hypot(p.position[0] - PIVOT[0], p.position[2] - PIVOT[2]);

describe('orbitPose', () => {
  test('with no weight and no turn it is the plain pose', () => {
    const base = basePose();
    const o = orbitPose({ pose: base, pivot: PIVOT, turns: 0, weight: 0, radius: 4, halfHeight: 2.3, bounds: BOUNDS });
    expect(o.yaw).toBe(0);
    o.position.forEach((v, i) => expect(v).toBeCloseTo(base.position[i], 9));
    expect(o.near).toBeCloseTo(base.near, 9);
    expect(o.far).toBeCloseTo(base.far, 9);
    expect(o.frustum.top).toBeCloseTo(base.frustum.top, 9);
    expect(o.frustum.left).toBeCloseTo(base.frustum.left, 9);
  });

  test('a full turn lands back on the start, so the loop has no seam', () => {
    const base = basePose();
    const a = orbitPose({ pose: base, pivot: PIVOT, turns: 0, weight: 1, radius: 4, halfHeight: 2.3, bounds: BOUNDS });
    const b = orbitPose({ pose: base, pivot: PIVOT, turns: 1, weight: 1, radius: 4, halfHeight: 2.3, bounds: BOUNDS });
    a.position.forEach((v, i) => expect(b.position[i]).toBeCloseTo(v, 9));
    const [fa, fb] = [orbitForward(a.yaw), orbitForward(b.yaw)];
    fa.forEach((v, i) => expect(fb[i]).toBeCloseTo(v, 9));
  });

  test('the rig tucks inside the free radius and keeps the subject the same size', () => {
    const base = basePose(0.25);
    expect(base.distance).toBeGreaterThan(6);
    const o = orbitPose({ pose: base, pivot: PIVOT, turns: 0.3, weight: 1, radius: 4, halfHeight: 2.3, bounds: BOUNDS });
    expect(horiz(o)).toBeCloseTo(4, 6);
    // The window on the pivot plane is still 2.3 m half height.
    expect((o.frustum.top / o.near) * o.distance).toBeCloseTo(2.3, 6);
  });

  test('half a turn puts the camera behind the pair, looking back up the set', () => {
    const o = orbitPose({ pose: basePose(), pivot: PIVOT, turns: 0.5, weight: 1, radius: 4, halfHeight: 2.3, bounds: BOUNDS });
    expect(o.position[2]).toBeLessThan(PIVOT[2]);
    expect(orbitForward(o.yaw)[2]).toBeCloseTo(1, 9);
  });

  test('the pivot stays in the middle of the frame all the way round', () => {
    for (const turns of [0, 0.125, 0.25, 0.5, 0.8]) {
      const o = orbitPose({ pose: basePose(0.7), pivot: PIVOT, turns, weight: 1, radius: 4, halfHeight: 2.3, bounds: BOUNDS });
      const [x, y] = projectYaw(o, o.yaw, PIVOT);
      expect(Math.abs(x)).toBeLessThan(1e-6);
      expect(Math.abs(y)).toBeLessThan(1e-6);
    }
  });

  test('a tight street tightens the frame instead of going fisheye', () => {
    const o = orbitPose({ pose: basePose(0.25), pivot: PIVOT, turns: 0.2, weight: 1, radius: 1.4, halfHeight: 2.3, bounds: BOUNDS });
    expect(o.fovDeg).toBeLessThanOrEqual(ORBIT_MAX_FOV + 1e-6);
    expect(horiz(o)).toBeCloseTo(1.4, 6);
  });

  test('the clip range always holds the pivot', () => {
    for (const turns of [0, 0.25, 0.5, 0.75]) {
      const o = orbitPose({ pose: basePose(), pivot: PIVOT, turns, weight: 1, radius: 4, halfHeight: 2.3, bounds: BOUNDS });
      const fwd = orbitForward(o.yaw);
      const depth = (PIVOT[0] - o.position[0]) * fwd[0] + (PIVOT[2] - o.position[2]) * fwd[2];
      expect(depth).toBeGreaterThan(o.near);
      expect(depth).toBeLessThan(o.far);
    }
  });

  test('tucked in, the set nearer than the clearance is cut away but the pivot is kept', () => {
    const o = orbitPose({ pose: basePose(), pivot: PIVOT, turns: 0.3, weight: 1, radius: 4, halfHeight: 2.3, bounds: BOUNDS, clearance: 1.5 });
    expect(o.near).toBeCloseTo(2.5, 6);
    const free = orbitPose({ pose: basePose(), pivot: PIVOT, turns: 0, weight: 0, radius: 4, halfHeight: 2.3, bounds: BOUNDS, clearance: 1.5 });
    expect(free.near).toBeCloseTo(basePose().near, 9);
  });

  test('bad numbers fall back to the plain pose', () => {
    const base = basePose();
    const o = orbitPose({ pose: base, pivot: PIVOT, turns: Number.NaN, weight: Number.NaN, radius: -1, halfHeight: 2.3, bounds: BOUNDS });
    expect(o.yaw).toBe(0);
    o.position.forEach((v, i) => expect(v).toBeCloseTo(base.position[i], 9));
  });
});

describe('story orbit', () => {
  test('the duet makes one turn and the rig is home outside it', () => {
    expect(storyAt(20).orbitIn).toBe(0);
    expect(storyAt(31).orbit).toBe(0);
    expect(storyAt(40).orbitIn).toBe(1);
    expect(storyAt(39).orbit).toBeCloseTo(0.5, 6);
    expect(storyAt(46).orbit).toBe(1);
    expect(storyAt(50).orbitIn).toBe(0);
    expect(storyAt(60).orbit).toBe(0);
  });

  test('the turn only moves while the rig is tucked in', () => {
    for (let b = 0; b < 64; b += 0.25) {
      const s = storyAt(b);
      const turning = s.orbit > 0 && s.orbit < 1;
      if (turning) expect(s.orbitIn).toBe(1);
    }
  });
});
