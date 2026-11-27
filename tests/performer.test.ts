import { describe, expect, test } from 'vitest';
import { laneOffset, routeLength, routePoint, type Route } from '../src/route';
import { performerAt, solveLeg, stanceOf } from '../src/performer';
import { ACT_BEATS, ACT_TITLES, STORY_BEATS, storyAt, storyPaletteEvery, storyPunchAt } from '../src/story';

const BOX_ROUTE: Route = [
  [0, 0],
  [0, -10],
  [4, -10],
  [4, 0],
];

describe('route', () => {
  test('computes closed perimeter and wraps distances smoothly', () => {
    const total = routeLength(BOX_ROUTE);
    expect(total).toBeCloseTo(28, 9);
    const a = routePoint(BOX_ROUTE, 3.5);
    const b = routePoint(BOX_ROUTE, 3.5 + total);
    const c = routePoint(BOX_ROUTE, 3.5 - total);
    expect(b.x).toBeCloseTo(a.x, 9);
    expect(b.z).toBeCloseTo(a.z, 9);
    expect(c.x).toBeCloseTo(a.x, 9);
    expect(c.z).toBeCloseTo(a.z, 9);
  });

  test('laneOffset shifts perpendicular to heading', () => {
    const p = routePoint(BOX_ROUTE, 5); // heading PI (walking toward -z)
    const offset = laneOffset(p, -0.5);
    expect(offset.x).toBeCloseTo(0.5, 6);
    expect(offset.z).toBeCloseTo(-5, 6);
  });
});

describe('performer and 2-bone leg IK', () => {
  test('solveLeg puts the ankle exactly at the requested foot target when in reach', () => {
    const thigh = 0.41;
    const shin = 0.39;
    for (const [fwd, out, down] of [
      [0, 0, 0.72],
      [0.25, 0.08, 0.65],
      [-0.22, -0.1, 0.68],
    ]) {
      const s = solveLeg(thigh, shin, fwd, out, down);
      // Forward reach in the leg plane = thigh*sin(hip) + shin*sin(hip - knee)
      const gotFwd = thigh * Math.sin(s.hip) + shin * Math.sin(s.hip - s.knee);
      const gotDepth = thigh * Math.cos(s.hip) + shin * Math.cos(s.hip - s.knee);
      expect(gotFwd).toBeCloseTo(fwd, 5);
      expect(gotDepth * Math.sin(s.side)).toBeCloseTo(out, 5);
      expect(gotDepth * Math.cos(s.side)).toBeCloseTo(down, 5);
    }
  });

  test('performerAt travels along the route with finite legs at every beat', () => {
    const p0 = performerAt(0, BOX_ROUTE);
    const p8 = performerAt(8, BOX_ROUTE);
    expect(Math.hypot(p8.x - p0.x, p8.z - p0.z)).toBeGreaterThan(2);
    for (let b = 0; b < 40; b += 0.25) {
      const p = performerAt(b, BOX_ROUTE, -0.5);
      const st = stanceOf(p, 0.41, 0.39);
      expect(Number.isFinite(p.x) && Number.isFinite(p.z) && Number.isFinite(p.yaw)).toBe(true);
      expect(st.hipHeight).toBeGreaterThan(0.3);
      expect(st.hipHeight).toBeLessThanOrEqual(0.8);
    }
  });
});

describe('storyAt', () => {
  test('runs four 16-beat acts with titles and loops every 64 beats', () => {
    expect(ACT_TITLES.length).toBe(4);
    expect(STORY_BEATS).toBe(ACT_BEATS * 4);
    const act1 = storyAt(4);
    const act2 = storyAt(ACT_BEATS + 8);
    const act3 = storyAt(ACT_BEATS * 2 + 8);
    const act4 = storyAt(ACT_BEATS * 3 + 10);
    expect([act1.act, act2.act, act3.act, act4.act]).toEqual([0, 1, 2, 3]);
    expect(act1.close).toBeCloseTo(0, 5);
    expect(act2.close).toBeCloseTo(1, 5);
    expect(act3.duet).toBeCloseTo(1, 5);
    expect(act4.close).toBeCloseTo(0, 5);
    // Follower starts far back, catches up for the duet, then falls behind again.
    expect(act1.lag).toBeGreaterThan(act2.lag);
    expect(act2.lag).toBeGreaterThan(act3.lag);
    expect(act4.lag).toBeGreaterThan(act3.lag);
    expect(storyAt(STORY_BEATS + 7.5)).toEqual(storyAt(7.5));
  });
});

describe('story camera', () => {
  test('the lens moves in one continuous curve: no per-beat cuts anywhere in the loop', () => {
    let worst = 0;
    for (let b = 0; b < STORY_BEATS * 2; b += 0.05) worst = Math.max(worst, Math.abs(storyAt(b + 0.05).mix - storyAt(b).mix));
    expect(worst).toBeLessThan(0.02);
  });

  test('opens flat, is wide by act two, tightens on the dancer, widens for the duet, ends flat', () => {
    expect(storyAt(0).mix).toBeCloseTo(0, 5);
    expect(storyAt(ACT_BEATS).mix).toBeCloseTo(1, 5);
    expect(storyAt(ACT_BEATS * 2).mix).toBeLessThan(0.4);
    expect(storyAt(ACT_BEATS * 3).mix).toBeGreaterThan(0.8);
    expect(storyAt(STORY_BEATS - 0.01).mix).toBeLessThan(0.01);
  });

  test('palette changes land only on act starts', () => {
    expect(storyPaletteEvery(0)).toBe(0);
    expect(storyPaletteEvery(8)).toBe(ACT_BEATS);
    expect(storyPaletteEvery(40)).toBe(ACT_BEATS * 3);
  });

  test('the lens punch hits once per bar, on the downbeat, softer than outside the story', () => {
    expect(storyPunchAt(4.0, 0.12)).toBeGreaterThan(1);
    expect(storyPunchAt(4.0, 0.12)).toBeLessThan(1.12);
    for (const b of [1, 2.2, 3.5, 5, 6.9]) expect(storyPunchAt(b, 0.12)).toBe(1);
  });
});
