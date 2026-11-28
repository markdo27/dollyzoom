// Clearance and sign checks for the tube, Ben Thanh and Santa's workshop scenes, in the pattern of market.test.ts.
import { describe, expect, test, vi } from 'vitest';
import { PartBuilder, type Box } from '../src/builder';
import { cameraPose } from '../src/camera-math';
import { VERTIGO_FOV } from '../src/config';
import { laneOffset, routeLength, routePoint } from '../src/route';
import { SCENES } from '../src/scenes';
import type { SceneDef, SignSpot } from '../src/scenes/types';
import { SIGN_MAX_CHARS, SIGN_SLOTS } from '../src/sign-text';

type Vec3 = readonly [number, number, number];

const ASPECTS = { '16:9': 16 / 9, '9:16': 9 / 16, '1:1': 1 } as const;
const SWING_FOV = { min: 1.2, max: 84 } as const;
const BODY_RADIUS = 0.35;
const BODY_Y: readonly [number, number] = [0.15, 1.9];
/** Sidewalks, rugs, track sleepers and rails: the dancer stands on or beside these, so they never block. */
const GROUND_TOP = 0.16;

const norm = (b: Box): Box => [
  Math.min(b[0], b[1]),
  Math.max(b[0], b[1]),
  Math.min(b[2], b[3]),
  Math.max(b[2], b[3]),
  Math.min(b[4], b[5]),
  Math.max(b[4], b[5]),
];

function collect(build: () => unknown): Box[] {
  const out: Box[] = [];
  const orig = PartBuilder.prototype.box;
  const spy = vi.spyOn(PartBuilder.prototype, 'box').mockImplementation(function (
    this: PartBuilder,
    ...args: Parameters<typeof orig>
  ) {
    out.push(norm(args[1]));
    return orig.apply(this, args);
  });
  build();
  spy.mockRestore();
  return out;
}

/** The sign's back box, as signage.ts builds it. */
function signBox(s: SignSpot): Box {
  const depth = { neon: 0.08, board: 0.22, blade: 0.26, marquee: 0.3 }[s.style];
  const bw = s.style === 'neon' ? s.w * 0.92 : s.w + 0.16;
  const bh = s.style === 'neon' ? s.h * 0.28 : s.h + 0.16;
  const [y0, y1] = [s.y - bh / 2, s.y + bh / 2];
  if (s.face === 'front') return [s.x - bw / 2, s.x + bw / 2, y0, y1, s.z, s.z + depth];
  const x1 = s.face === 'left' ? s.x + depth : s.x - depth;
  return norm([s.x, x1, y0, y1, s.z - bw / 2, s.z + bw / 2]);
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

const fmt = (b: Box): string => b.map((v) => v.toFixed(2)).join(',');

describe.each(['tube', 'benthanh', 'workshop'] as const)('%s scene', (id) => {
  const def: SceneDef = SCENES[id];
  const boxes = collect(() => def.build());
  const solid = [...boxes.filter((b) => b[3] > GROUND_TOP), ...(def.signs ?? []).map(signBox)];
  const blockers = (eye: Vec3, target: Vec3): Box[] => solid.filter((b) => hits(eye, target, b));

  test('open air and the high angle only outdoors', () => {
    expect(Boolean(def.highAngle)).toBe(id === 'benthanh');
    expect(Boolean(def.openAir)).toBe(id === 'benthanh');
  });

  test('route is a closed loop inside the bounds', () => {
    const [x0, x1, , , z0, z1] = def.bounds;
    for (const [x, z] of def.route) {
      expect(x).toBeGreaterThan(x0);
      expect(x).toBeLessThan(x1);
      expect(z).toBeGreaterThan(z0);
      expect(z).toBeLessThan(z1);
    }
    const [first, last] = [def.route[0], def.route[def.route.length - 1]];
    expect(Math.hypot(first[0] - last[0], first[1] - last[1])).toBeLessThan(2.5);
  });

  test('route legs and the follower lane are clear of every prop', () => {
    const near = boxes.filter((b) => b[3] > BODY_Y[0] && b[2] < BODY_Y[1]);
    const blocked: string[] = [];
    for (let d = 0; d < routeLength(def.route); d += 0.1) {
      const p = routePoint(def.route, d);
      for (const lane of [0, def.followerLane]) {
        const { x, z } = laneOffset(p, lane);
        for (const b of near) {
          const dx = Math.max(b[0] - x, 0, x - b[1]);
          const dz = Math.max(b[4] - z, 0, z - b[5]);
          if (Math.hypot(dx, dz) < BODY_RADIUS) blocked.push(`lane ${lane} at ${x.toFixed(2)},${z.toFixed(2)}: ${fmt(b)}`);
        }
      }
    }
    expect(blocked.slice(0, 5)).toEqual([]);
  });

  test('the mover passes beside the dancers, never through them', () => {
    const xs = collect(() => def.mover?.build()).flatMap((b) => [b[0], b[1]]);
    let routeMax = -Infinity;
    for (let d = 0; d < routeLength(def.route); d += 0.1) {
      const p = routePoint(def.route, d);
      routeMax = Math.max(routeMax, p.x, laneOffset(p, def.followerLane).x);
    }
    expect(xs.length).toBeGreaterThan(0);
    expect(Math.min(...xs)).toBeGreaterThan(routeMax + BODY_RADIUS);
  });

  test('nothing stands between the swing camera and the vertigo subject', () => {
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
            for (const b of blockers(pose.position, [sx, y, sz])) {
              blocked.push(`${aspect} ${shot.vx},${shot.vy} mix ${mix} y ${y}: ${fmt(b)}`);
            }
          }
        }
      }
    }
    expect(blocked.slice(0, 5)).toEqual([]);
  });

  test('the vertigo camera sees the dancer all along the route', () => {
    const blocked: string[] = [];
    for (let d = 0; d < routeLength(def.route); d += 0.5) {
      const p = routePoint(def.route, d);
      for (const fov of [VERTIGO_FOV.min, VERTIGO_FOV.max]) {
        const dist = 1.7 / Math.tan((fov * Math.PI) / 360);
        const eye: Vec3 = [p.x, def.vertigo.subject[1] + 1.05, p.z + dist];
        for (const y of [0.5, 1.6]) {
          for (const b of blockers(eye, [p.x, y, p.z])) blocked.push(`d ${d} fov ${fov}: ${fmt(b)}`);
        }
      }
    }
    expect(blocked.slice(0, 5)).toEqual([]);
  });

  test('signs use valid slots, fixed texts fit a sign, editable signs remain', () => {
    const signs = def.signs ?? [];
    expect(signs.length).toBeGreaterThanOrEqual(3);
    for (const s of signs) {
      expect(Number.isInteger(s.slot)).toBe(true);
      expect(s.slot).toBeGreaterThanOrEqual(0);
      expect(s.slot).toBeLessThan(SIGN_SLOTS);
      if (s.text !== undefined) {
        expect(s.text.trim().length).toBeGreaterThan(0);
        expect(Array.from(s.text).length).toBeLessThanOrEqual(SIGN_MAX_CHARS);
      }
    }
    expect(signs.filter((s) => s.text === undefined).length).toBeGreaterThanOrEqual(3);
  });

  test('signs and beams sit inside the bounds', () => {
    const [x0, x1, y0, y1, z0, z1] = def.bounds;
    const inside = (x: number, y: number, z: number): boolean =>
      x >= x0 && x <= x1 && y >= y0 && y <= y1 && z >= z0 && z <= z1;
    for (const s of def.signs ?? []) expect(inside(s.x, s.y, s.z)).toBe(true);
    for (const l of def.lights ?? []) expect(inside(l.x, l.y, l.z)).toBe(true);
  });
});

test('each new scene carries its fixed name board', () => {
  expect(SCENES.benthanh.signs?.some((s) => s.text === 'CHỢ BẾN THÀNH')).toBe(true);
  expect(SCENES.workshop.signs?.some((s) => s.text === 'NORTH POLE')).toBe(true);
  expect(SCENES.tube.signs?.some((s) => s.text === 'BAKER STREET')).toBe(true);
});
