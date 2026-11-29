import { describe, expect, test } from 'vitest';
import { Vector3 } from 'three';
import { DANCE_STYLE_IDS, danceAt, travelAt } from '../src/dance';
import { RAVE_STYLE_IDS } from '../src/dance-techno';
import { performerAt, stanceOf } from '../src/performer';
import { ANKLE_Y, createSkeleton, poseSkeleton, THIGH, SHIN } from '../src/scenes/dancers/rig';
import type { Route } from '../src/route';

const ROUTE: Route = [[0, 0], [0, -20], [5, -20], [5, 0]];
const numbers = (b: number, style: (typeof RAVE_STYLE_IDS)[number]): number[] => {
  const p = performerAt(b, ROUTE, 0, style);
  return [p.pose.drop, p.pose.sway, p.pose.pitch ?? 0, p.pose.twist, p.pose.nod,
    ...Object.values(p.pose.left), ...Object.values(p.pose.right),
    ...Object.values(p.left), ...Object.values(p.right)];
};

describe.each(RAVE_STYLE_IDS)('%s rave choreography', (style) => {
  test('is selectable, stationary and loops across the full phrase', () => {
    expect(DANCE_STYLE_IDS).toContain(style);
    for (const b of [0, 7.6, 15.9, 24.3, 31.999, 128.2]) {
      expect(travelAt(b, true, style)).toBe(0);
      const p = performerAt(b, ROUTE, 0, style);
      expect([p.x, p.z]).toEqual([0, 0]);
      expect(Math.atan2(Math.sin(p.yaw), Math.cos(p.yaw))).toBeCloseTo(0, 9);
      numbers(b + 32, style).forEach((v, i) => expect(v).toBeCloseTo(numbers(b, style)[i], 8));
    }
  });

  test('has no pops at steps, gesture changes or the routine wrap', () => {
    // At 138 BPM this is a pair of samples less than 1 ms apart. Include every contact
    // boundary and all phrase seams, not just hand-picked interior poses.
    const dt = 0.001;
    for (let b = 0.25; b <= 64; b += 0.25) {
      const a = numbers(b - dt, style);
      numbers(b + dt, style).forEach((v, i) => expect(Math.abs(v - a[i]), `beat ${b}, channel ${i}`).toBeLessThan(0.025));
    }
  });

  test('always keeps one supporting foot down and both legs reachable', () => {
    for (let b = 0; b < 32; b += 0.05) {
      const p = performerAt(b, ROUTE, 0, style);
      expect(Math.min(p.left.lift, p.right.lift)).toBeCloseTo(0, 9);
      expect(p.left.lift).toBeGreaterThanOrEqual(0);
      expect(p.right.lift).toBeGreaterThanOrEqual(0);
      const st = stanceOf(p, THIGH, SHIN);
      expect(st.hipHeight).toBeGreaterThan(0.5);
      for (const f of [p.left, p.right]) {
        const reach = Math.hypot(f.forward, f.out - p.pose.sway, st.hipHeight - f.lift);
        expect(reach).toBeLessThanOrEqual(THIGH + SHIN);
      }
      for (const v of numbers(b, style)) expect(Number.isFinite(v)).toBe(true);
    }
  });

  test('compresses on the kick at every tempo without freezing the upper body', () => {
    for (const bpm of [96, 122, 138, 160]) {
      const beatSeconds = 60 / bpm;
      for (const b of [2, 10, 18, 26]) {
        const atSeconds = (t: number) => danceAt(t / beatSeconds, style);
        expect(atSeconds((b + 0.1) * beatSeconds).drop).toBeGreaterThan(atSeconds((b + 0.6) * beatSeconds).drop + 0.04);
      }
    }
    // A 4-beat groove has independent chest and arm movement, not a held pose between kicks.
    const chest = new Set(Array.from({ length: 40 }, (_, i) => danceAt(3 + i / 40, style).pitch?.toFixed(4)));
    expect(chest.size).toBeGreaterThan(15);
  });

  test('heel/toe pivots keep the supporting sole flat on the ground in the actual rig', () => {
    const sk = createSkeleton('lead');
    for (let b = 0; b < 32; b += 0.125) {
      const p = performerAt(b, ROUTE, 0, style);
      poseSkeleton(sk, p, 0.3);
      sk.root.updateMatrixWorld(true);
      sk.limbs.forEach((limb, i) => {
        if ((i === 0 ? p.left : p.right).lift > 1e-8) return;
        const normal = new Vector3(0, 1, 0).transformDirection(limb.ankle.matrixWorld);
        expect(normal.y).toBeCloseTo(1, 8);
        for (const x of [-0.095, 0.095]) {
          for (const z of [-0.1, 0.15]) {
            const corner = new Vector3(x, -ANKLE_Y, z).applyMatrix4(limb.ankle.matrixWorld);
            expect(corner.y).toBeCloseTo(0.3, 8);
          }
        }
      });
    }
  });
});

test('the three new vocabularies have visibly different footwork, not just new arm poses', () => {
  const peakLift = (style: (typeof RAVE_STYLE_IDS)[number]) => Math.max(...Array.from({ length: 80 }, (_, i) => performerAt(i / 10, ROUTE, 0, style).left.lift));
  expect(peakLift('hakken')).toBeGreaterThan(peakLift('techno') * 3);
  expect(peakLift('rave-shuffle')).toBeGreaterThan(peakLift('acid-jack'));
  const shuffle = performerAt(8.25, ROUTE, 0, 'rave-shuffle');
  expect(Math.abs(shuffle.left.yaw ?? 0)).toBeGreaterThan(0.1);
});

test('procedural dance clears captured pelvis rotation and foot pivots when changing styles', () => {
  const sk = createSkeleton('lead');
  sk.pelvis.rotation.set(0.5, 0.7, -0.6);
  poseSkeleton(sk, performerAt(8.25, ROUTE, 0, 'rave-shuffle'), 0);
  expect(sk.pelvis.rotation.toArray().slice(0, 3)).toEqual([0, 0, 0]);
  poseSkeleton(sk, performerAt(2.3, ROUTE, 0, 'cool'), 0);
  for (const limb of sk.limbs) expect(limb.ankle.rotation.y).toBe(0);
  expect(sk.torso.rotation.x).toBe(0);
});
