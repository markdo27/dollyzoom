// Hero props in every scene: inside the set, off the dancers' route and the locals' spots, and never
// between a camera and the dancer.
import { describe, expect, test, vi } from 'vitest';
import { PartBuilder, type Box } from '../src/builder';
import { cameraPose } from '../src/camera-math';
import { VERTIGO_FOV } from '../src/config';
import { laneOffset, routeLength, routePoint } from '../src/route';
import { SCENES } from '../src/scenes';
import { placeHeroes, type HeroSpot } from '../src/scenes/hero-props';
import type { SceneDef } from '../src/scenes/types';

type Vec3 = readonly [number, number, number];

const ASPECTS = { '16:9': 16 / 9, '9:16': 9 / 16, '1:1': 1 } as const;
const SWING_FOV = { min: 1.2, max: 84 } as const;
const BODY_RADIUS = 0.35;
const BODY_Y: readonly [number, number] = [0.15, 1.9];
/** A local's body plus elbow room. */
const LOCAL_R = 0.45;

const norm = (b: Box): Box => [
  Math.min(b[0], b[1]),
  Math.max(b[0], b[1]),
  Math.min(b[2], b[3]),
  Math.max(b[2], b[3]),
  Math.min(b[4], b[5]),
  Math.max(b[4], b[5]),
];

function heroBoxes(spots: readonly HeroSpot[]): Box[] {
  const out: Box[] = [];
  const orig = PartBuilder.prototype.box;
  const spy = vi.spyOn(PartBuilder.prototype, 'box').mockImplementation(function (
    this: PartBuilder,
    ...args: Parameters<typeof orig>
  ) {
    out.push(norm(args[1]));
    return orig.apply(this, args);
  });
  placeHeroes(new PartBuilder(), spots);
  spy.mockRestore();
  return out;
}

/** Does the segment a -> b pass through the box (slab test)? */
function hits(a: Vec3, b: Vec3, box: Box): boolean {
  let t0 = 0;
  let t1 = 1;
  for (let k = 0; k < 3; k++) {
    const d = b[k] - a[k];
    const [lo, hi] = [box[k * 2], box[k * 2 + 1]];
    if (Math.abs(d) < 1e-9) {
      if (a[k] < lo || a[k] > hi) return false;
      continue;
    }
    let u0 = (lo - a[k]) / d;
    let u1 = (hi - a[k]) / d;
    if (u0 > u1) [u0, u1] = [u1, u0];
    t0 = Math.max(t0, u0);
    t1 = Math.min(t1, u1);
    if (t0 > t1) return false;
  }
  return true;
}

const flatGap = (b: Box, x: number, z: number): number =>
  Math.hypot(Math.max(b[0] - x, 0, x - b[1]), Math.max(b[4] - z, 0, z - b[5]));
const fmt = (b: Box): string => b.map((v) => v.toFixed(2)).join(',');

test('a prop turns about its own centre, its front following the turn', () => {
  const front = (turn: HeroSpot['turn']): Box => {
    const boxes = heroBoxes([{ kind: 'hydrant', x: 10, z: -5, turn }]);
    // The pumper outlet is the box reaching furthest forward in the prop's own frame.
    const far = (b: Box) => Math.max(Math.abs(b[0] - 10), Math.abs(b[1] - 10), Math.abs(b[4] + 5), Math.abs(b[5] + 5));
    return boxes.reduce((a, b) => (far(b) > far(a) ? b : a));
  };
  expect(front(0)[5]).toBeGreaterThan(-5 + 0.2);
  expect(front(1)[1]).toBeGreaterThan(10 + 0.2);
  expect(front(2)[4]).toBeLessThan(-5 - 0.2);
  expect(front(3)[0]).toBeLessThan(10 - 0.2);
  const raised = heroBoxes([{ kind: 'hydrant', x: 0, z: 0, y: 0.5, turn: 0 }]);
  expect(Math.min(...raised.map((b) => b[2]))).toBeCloseTo(0.5);
});

describe.each(Object.keys(SCENES))('%s hero props', (id) => {
  const def: SceneDef = SCENES[id as keyof typeof SCENES];
  const spots = def.heroes ?? [];
  const boxes = heroBoxes(spots);

  test('the scene has a hero prop or two, inside the bounds', () => {
    expect(spots.length).toBeGreaterThanOrEqual(1);
    expect(spots.length).toBeLessThanOrEqual(3);
    const [x0, x1, y0, y1, z0, z1] = def.bounds;
    for (const b of boxes) {
      expect(b[0]).toBeGreaterThanOrEqual(x0);
      expect(b[1]).toBeLessThanOrEqual(x1);
      expect(b[2]).toBeGreaterThanOrEqual(y0);
      expect(b[3]).toBeLessThanOrEqual(y1);
      expect(b[4]).toBeGreaterThanOrEqual(z0);
      expect(b[5]).toBeLessThanOrEqual(z1);
    }
  });

  test('the route and the follower lane stay clear', () => {
    const near = boxes.filter((b) => b[3] > BODY_Y[0] && b[2] < BODY_Y[1]);
    const blocked: string[] = [];
    for (let d = 0; d < routeLength(def.route); d += 0.1) {
      const p = routePoint(def.route, d);
      for (const lane of [0, def.followerLane]) {
        const { x, z } = laneOffset(p, lane);
        for (const b of near) if (flatGap(b, x, z) < BODY_RADIUS) blocked.push(`lane ${lane} at ${x.toFixed(2)},${z.toFixed(2)}: ${fmt(b)}`);
      }
    }
    expect(blocked.slice(0, 5)).toEqual([]);
  });

  test('no local stands or walks into a prop', () => {
    const blocked: string[] = [];
    for (const e of def.extras ?? []) {
      const [tx, tz] = e.to ?? [e.x, e.z];
      for (let t = 0; t <= 1; t += 0.05) {
        const [x, z] = [e.x + (tx - e.x) * t, e.z + (tz - e.z) * t];
        for (const b of boxes) if (flatGap(b, x, z) < LOCAL_R) blocked.push(`${e.look} at ${x.toFixed(2)},${z.toFixed(2)}: ${fmt(b)}`);
      }
    }
    expect(blocked.slice(0, 5)).toEqual([]);
  });

  test('no prop comes between a camera and the dancer', () => {
    const [sx, , sz] = def.vertigo.subject;
    const blocked: string[] = [];
    for (const [aspect, ratio] of Object.entries(ASPECTS) as [keyof typeof ASPECTS, number][]) {
      const framing = def.framings[aspect];
      for (const shot of def.shots) {
        for (const mix of [0.35, 0.7, 1]) {
          const pose = cameraPose({
            mix,
            minFovDeg: SWING_FOV.min,
            maxFovDeg: SWING_FOV.max,
            halfHeight: framing.halfHeight,
            aspect: ratio,
            centre: framing.centre,
            shot,
            bounds: def.bounds,
          });
          for (const y of [0.4, 1.0, 1.6]) {
            for (const b of boxes) if (hits(pose.position, [sx, y, sz], b)) blocked.push(`swing ${aspect} mix ${mix}: ${fmt(b)}`);
          }
        }
      }
    }
    for (let d = 0; d < routeLength(def.route); d += 0.5) {
      const p = routePoint(def.route, d);
      for (const fov of [VERTIGO_FOV.min, VERTIGO_FOV.max]) {
        const dist = 1.7 / Math.tan((fov * Math.PI) / 360);
        const eye: Vec3 = [p.x, def.vertigo.subject[1] + 1.05, p.z + dist];
        for (const y of [0.5, 1.6]) for (const b of boxes) if (hits(eye, [p.x, y, p.z], b)) blocked.push(`vertigo d ${d}: ${fmt(b)}`);
      }
    }
    expect(blocked.slice(0, 5)).toEqual([]);
  });
});
