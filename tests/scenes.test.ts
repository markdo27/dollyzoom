import { describe, expect, test } from 'vitest';
import { SCENES, SCENE_IDS } from '../src/scenes';
import { PALETTE_KEYS } from '../src/palette';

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
  test('has a framing per aspect, shots and a sane mover trip', () => {
    for (const aspect of ['16:9', '9:16', '1:1'] as const) expect(def.framings[aspect].halfHeight).toBeGreaterThan(0);
    expect(def.shots.length).toBeGreaterThan(0);
    const [x0, x1, y0, y1, z0, z1] = def.bounds;
    expect(x0 < x1 && y0 < y1 && z0 < z1).toBe(true);
    if (def.mover) {
      expect(def.mover.label.length).toBeGreaterThan(0);
      expect(def.mover.trip.farZ).toBeLessThan(def.mover.trip.stopZ);
      expect(def.mover.trip.stopZ).toBeLessThan(def.mover.trip.goneZ);
    }
  });
});
