// The locals (src/extras.ts): they keep clear of the dancers, the mover, the props and the camera,
// and they react to the lead the way their act says.
import { describe, expect, test, vi } from 'vitest';
import { PartBuilder, type Box } from '../src/builder';
import { cameraPose } from '../src/camera-math';
import { VERTIGO_FOV } from '../src/config';
import { attentionOf, extraAt, moverNear, walkLegBeats, type ExtraSpot, type ExtraWorld } from '../src/extras';
import { laneOffset, routeLength, routePoint } from '../src/route';
import { SCENES } from '../src/scenes';
import { EXTRA_LOOKS, girthOf } from '../src/scenes/dancers/extra';
import { buildExtra } from '../src/scenes/extra-rig';
import type { SceneDef } from '../src/scenes/types';

type Vec3 = readonly [number, number, number];

const ASPECTS = { '16:9': 16 / 9, '9:16': 9 / 16, '1:1': 1 } as const;
const SWING_FOV = { min: 1.2, max: 84 } as const;
const BODY_RADIUS = 0.35;
/** Room between a local and a dancer's body, metres. */
const MARGIN = 0.15;
/** Locals stand on these, so they never count as a collision. */
const GROUND_TOP = 0.16;
/** Standing body column, scaled by the look: radius and height above the feet. */
const STAND_R = 0.28;
const BACKPACK_R = 0.31;
const STAND_TOP = 1.85;
/** Sitting: only the torso and head band is tested, the legs go under or over the seat edge. */
const SIT_R = 0.2;
const SIT_BAND: readonly [number, number] = [0.66, 1.45];
/** The scene hides a local nearer the lens than this (src/scene.ts EXTRA_NEAR). */
const EXTRA_NEAR = 1.5;
const NO_WORLD: ExtraWorld = { lead: null, mover: null };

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

/** Every place a local stands over its cycle (one spot, or samples along its walk). */
function stations(s: ExtraSpot): [number, number][] {
  if (s.act !== 'walk' || !s.to) return [[s.x, s.z]];
  const out: [number, number][] = [];
  for (let t = 0; t <= 1.0001; t += 0.05) out.push([s.x + (s.to[0] - s.x) * t, s.z + (s.to[1] - s.z) * t]);
  return out;
}

/** The body as a box at one station, for collisions and sightlines. */
function bodyBox(s: ExtraSpot, x: number, z: number): Box {
  const look = EXTRA_LOOKS[s.look];
  const k = look.scale;
  const g = s.y ?? 0;
  if (s.act === 'sit') return [x - SIT_R, x + SIT_R, SIT_BAND[0] + g, SIT_BAND[1] + g, z - SIT_R, z + SIT_R];
  // A stocky build or a backpack (0.31 m behind the spine) takes more room than the plain column.
  const r = STAND_R * k * Math.max(1, girthOf(look), look.backpack ? BACKPACK_R / STAND_R : 1);
  return [x - r, x + r, g + GROUND_TOP, g + STAND_TOP * k, z - r, z + r];
}

const fmt = (b: Box): string => b.map((v) => v.toFixed(2)).join(',');
const overlaps = (a: Box, b: Box): boolean =>
  a[0] < b[1] && b[0] < a[1] && a[2] < b[3] && b[2] < a[3] && a[4] < b[5] && b[4] < a[5];

describe.each(Object.keys(SCENES) as (keyof typeof SCENES)[])('%s locals', (id) => {
  const def: SceneDef = SCENES[id];
  const extras = def.extras ?? [];
  const props = collect(() => def.build()).filter((b) => b[3] > GROUND_TOP);
  const bodies = extras.flatMap((s) => stations(s).map(([x, z]) => ({ s, x, z, box: bodyBox(s, x, z) })));

  test('the scene has a handful of locals', () => {
    expect(extras.length).toBeGreaterThanOrEqual(5);
    expect(extras.length).toBeLessThanOrEqual(12);
  });

  test('locals keep clear of the route and the follower lane', () => {
    const blocked: string[] = [];
    for (let d = 0; d < routeLength(def.route); d += 0.2) {
      const p = routePoint(def.route, d);
      for (const lane of [0, def.followerLane]) {
        const { x, z } = laneOffset(p, lane);
        for (const b of bodies) {
          const r = (b.box[1] - b.box[0]) / 2;
          if (Math.hypot(b.x - x, b.z - z) < BODY_RADIUS + r + MARGIN) blocked.push(`${b.s.look} ${b.x.toFixed(2)},${b.z.toFixed(2)} lane ${lane}`);
        }
      }
    }
    expect([...new Set(blocked)].slice(0, 5)).toEqual([]);
  });

  test('locals keep clear of the mover', () => {
    const parts = collect(() => def.mover?.build());
    const xs = parts.flatMap((b) => [b[0], b[1]]);
    const [lo, hi] = [Math.min(...xs), Math.max(...xs)];
    // A flying mover (helicopter, patrol car) passes overhead, so only its height range counts.
    const floor = Math.min(...parts.map((b) => b[2]));
    for (const b of bodies) {
      if (b.box[3] < floor - 0.1) continue;
      expect(b.box[1] < lo - 0.1 || b.box[0] > hi + 0.1, `${b.s.look} at ${b.x}`).toBe(true);
    }
  });

  test('locals do not stand inside the props', () => {
    const clash: string[] = [];
    for (const b of bodies) for (const p of props) if (overlaps(b.box, p)) clash.push(`${b.s.look} ${b.x.toFixed(2)},${b.z.toFixed(2)}: ${fmt(p)}`);
    expect(clash.slice(0, 5)).toEqual([]);
  });

  test('locals do not crowd each other', () => {
    for (let i = 0; i < extras.length; i++) {
      for (let j = i + 1; j < extras.length; j++) {
        const [a, b] = [extras[i], extras[j]];
        if (a.act === 'walk' || b.act === 'walk') continue;
        expect(Math.hypot(a.x - b.x, a.z - b.z), `${a.look} / ${b.look}`).toBeGreaterThan(0.6);
      }
    }
  });

  test('no local stands between the swing camera and the vertigo subject', () => {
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
          for (const b of bodies) {
            if (Math.hypot(b.x - pose.position[0], b.z - pose.position[2]) < EXTRA_NEAR) continue;
            for (const y of [0.4, 1.0, 1.6]) {
              if (hits(pose.position, [sx, y, sz], b.box)) blocked.push(`${aspect} ${shot.vx},${shot.vy} mix ${mix}: ${b.s.look}`);
            }
          }
        }
      }
    }
    expect([...new Set(blocked)].slice(0, 5)).toEqual([]);
  });

  test('the vertigo camera sees the dancer past every local', () => {
    const blocked: string[] = [];
    for (let d = 0; d < routeLength(def.route); d += 0.5) {
      const p = routePoint(def.route, d);
      for (const fov of [VERTIGO_FOV.min, VERTIGO_FOV.max]) {
        const dist = 1.7 / Math.tan((fov * Math.PI) / 360);
        const eye: Vec3 = [p.x, def.vertigo.subject[1] + 1.05, p.z + dist];
        for (const b of bodies) {
          for (const y of [0.5, 1.6]) if (hits(eye, [p.x, y, p.z], b.box)) blocked.push(`d ${d} fov ${fov}: ${b.s.look}`);
        }
      }
    }
    expect([...new Set(blocked)].slice(0, 5)).toEqual([]);
  });

  test('every local builds into a light rig and poses to finite numbers', () => {
    for (const s of extras) {
      const rig = buildExtra(s);
      expect(rig.parts.length).toBeGreaterThan(0);
      expect(rig.parts.length).toBeLessThan(80);
      for (const beats of [0, 3.3, 17.75, 64.5]) {
        rig.apply(beats, { lead: { x: s.x + 1, z: s.z + 1 }, mover: [s.z - 5, s.z + 5] });
        rig.root.updateMatrixWorld(true);
        rig.root.traverse((o) => {
          for (const v of o.matrixWorld.elements) expect(Number.isFinite(v)).toBe(true);
        });
      }
    }
  });
});

describe('local behaviour', () => {
  const at = (act: ExtraSpot['act'], extra: Partial<ExtraSpot> = {}): ExtraSpot => ({ x: 0, z: 0, yaw: 0, look: 'commuter', act, ...extra });

  test('attention ramps in as the lead walks up', () => {
    expect(attentionOf(0, 0, NO_WORLD)).toBe(0);
    expect(attentionOf(0, 0, { lead: { x: 20, z: 0 }, mover: null })).toBe(0);
    expect(attentionOf(0, 0, { lead: { x: 1, z: 0 }, mover: null })).toBe(1);
    const mid = attentionOf(0, 0, { lead: { x: 4.2, z: 0 }, mover: null });
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(1);
  });

  test('the mover is noticed inside its span and not far away', () => {
    expect(moverNear(-10, { lead: null, mover: [-12, -8] })).toBe(1);
    expect(moverNear(-40, { lead: null, mover: [-12, -8] })).toBe(0);
    expect(moverNear(0, NO_WORLD)).toBe(0);
  });

  test.each(['wait', 'sit', 'work', 'vend', 'cheer', 'photo', 'busk', 'groove'] as const)('%s turns toward a lead close by', (act) => {
    const spot = at(act, { seat: 0.5, style: 'chill' });
    const lead = { x: 2, z: 0 };
    const near = extraAt(spot, 5.25, { lead, mover: null });
    const away = extraAt(spot, 5.25, NO_WORLD);
    const toward = Math.atan2(lead.x, lead.z);
    const facing = (p: typeof near): number => {
      const a = toward - p.yaw - p.pose.twist;
      return Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
    };
    expect(facing(near)).toBeLessThan(facing(away));
    for (const v of [near.x, near.z, near.yaw, near.pose.drop, near.pose.twist, near.left.lift, near.right.lift]) {
      expect(Number.isFinite(v)).toBe(true);
    }
  });

  test('a walker stays on its beat and comes back', () => {
    const spot = at('walk', { x: 1, z: -2, to: [1, -12] });
    const legs = walkLegBeats(spot);
    let farthest = 0;
    for (let b = 0; b < 2 * legs + 2; b += 0.25) {
      const p = extraAt(spot, b, NO_WORLD);
      expect(p.x).toBeCloseTo(1, 6);
      expect(p.z).toBeLessThanOrEqual(-2 + 1e-6);
      expect(p.z).toBeGreaterThanOrEqual(-12 - 1e-6);
      farthest = Math.min(farthest, p.z);
    }
    expect(farthest).toBeLessThan(-11.5);
    expect(extraAt(spot, 2 * legs + 2, NO_WORLD).z).toBeCloseTo(-2, 1);
  });

  test('a sitter drops its hips to the seat', () => {
    const p = extraAt(at('sit', { seat: 0.5 }), 1, NO_WORLD);
    expect(p.pose.drop).toBeGreaterThan(0.2);
  });
});
