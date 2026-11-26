import { describe, expect, test } from 'vitest';
import { SCENES, SCENE_IDS } from '../src/scenes';
import { PALETTE_KEYS } from '../src/palette';
import { cameraPose, project, type Bounds } from '../src/camera-math';
import { highAngleView } from '../src/camera-adjust';

describe.each(SCENE_IDS)('scene %s', (id) => {
  const def = SCENES[id];
  test('static geometry and mover use known palette keys and merged meshes', () => {
    const parts = def.mover ? [def.build(), def.mover.build()] : [def.build()];
    for (const part of parts) {
      for (const key of part.materials.keys()) expect(PALETTE_KEYS).toContain(key);
      expect(part.group.children.length).toBe(part.materials.size + 1);
      expect(part.group.children.length).toBeLessThan(30);
    }
  });
  test('has a framing per aspect, shots, route, lights and a sane mover trip', () => {
    for (const aspect of ['16:9', '9:16', '1:1'] as const) expect(def.framings[aspect].halfHeight).toBeGreaterThan(0);
    expect(def.shots.length).toBeGreaterThan(0);
    expect(def.route.length).toBeGreaterThanOrEqual(3);
    expect(def.lights && def.lights.length).toBeGreaterThan(0);
    const [x0, x1, y0, y1, z0, z1] = def.bounds;
    expect(x0 < x1 && y0 < y1 && z0 < z1).toBe(true);
    for (const [rx, rz] of def.route) {
      expect(rx > x0 && rx < x1 && rz > z0 && rz < z1).toBe(true);
    }
    if (def.mover) {
      expect(def.mover.label.length).toBeGreaterThan(0);
      expect(def.mover.trip.farZ).toBeLessThan(def.mover.trip.stopZ);
      expect(def.mover.trip.stopZ).toBeLessThan(def.mover.trip.goneZ);
    }
  });
});

describe('street high angle', () => {
  const def = SCENES.street;
  const pose = (high: boolean) => {
    const base = { framing: def.framings['16:9'], shots: def.shots };
    const v = high && def.highAngle ? highAngleView(base, def.highAngle) : base;
    return cameraPose({
      mix: 1,
      minFovDeg: 4,
      maxFovDeg: 90,
      halfHeight: v.framing.halfHeight,
      aspect: 16 / 9,
      centre: v.framing.centre,
      shot: v.shots[0],
      bounds: def.bounds as Bounds,
    });
  };

  test('open-air scenes offer the high angle, indoor scenes do not', () => {
    expect(def.highAngle).toBeDefined();
    expect(SCENES.rooftop.highAngle).toBeDefined();
    expect(SCENES.alley.highAngle).toBeDefined();
    expect(SCENES.cybercity.highAngle).toBeDefined();
    expect(SCENES.corridor.highAngle).toBeUndefined();
    expect(SCENES.station.highAngle).toBeUndefined();
  });

  test('lifts the eye above the rooftops of the shops and looks down the road', () => {
    const low = pose(false);
    const high = pose(true);
    expect(high.position[1]).toBeGreaterThan(10);
    // A point far down the road sits below centre at eye level, but high in the frame from above.
    expect(project(low, [0, 0, -80])[1]).toBeLessThan(0);
    expect(project(high, [0, 0, -80])[1]).toBeGreaterThan(0.3);
  });

  test('keeps every shot looking down while still swinging left and right', () => {
    const v = highAngleView({ framing: def.framings['16:9'], shots: def.shots }, def.highAngle!);
    expect(v.shots.length).toBe(def.shots.length);
    for (const s of v.shots) expect(s.vy).toBeGreaterThan(0.5);
    expect(new Set(v.shots.map((s) => Math.sign(s.vx))).size).toBeGreaterThan(1);
  });
});
