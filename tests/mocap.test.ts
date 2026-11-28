import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { performerAt } from '../src/performer';
import {
  clipTime,
  mocapAt,
  MOCAP_PELVIS_POS,
  MOCAP_POSE_SIZE,
  MOCAP_STYLE_IDS,
  provideMocap,
  setMocapBpm,
  timeScale,
  unpackClip,
  type MocapClip,
  type PackedClip,
} from '../src/mocap';
import type { Route } from '../src/route';

const ROUTE: Route = [[0, -50], [0, 50]];
const load = (style: string): MocapClip[] => {
  const data = JSON.parse(readFileSync(new URL(`../public/mocap/${style}.json`, import.meta.url), 'utf8')) as { clips: PackedClip[] };
  return data.clips.map(unpackClip);
};

describe('mocap packs', () => {
  for (const style of MOCAP_STYLE_IDS) {
    it(`${style} unpacks four clips of unit quaternions with the hips standing`, () => {
      const clips = load(style);
      expect(clips).toHaveLength(4);
      for (const c of clips) {
        for (let i = 0; i < c.q.length; i += 4) {
          expect(Math.hypot(c.q[i], c.q[i + 1], c.q[i + 2], c.q[i + 3])).toBeCloseTo(1, 3);
        }
        for (let f = 0; f < c.frames; f++) {
          const y = c.p[f * 3 + 1];
          expect(y).toBeGreaterThan(0.35);
          expect(y).toBeLessThan(1.3);
        }
      }
    });
  }
});

describe('mocap timing', () => {
  const clip = (over: Partial<MocapClip>): MocapClip => ({
    id: 't', frames: 300, fps: 30, beat: 0.6, phase: 0.2, loop: false, q: new Float32Array(300 * 60), p: new Float32Array(900), ...over,
  });

  it('plays a clip at the speed it was danced when the song matches it', () => {
    setMocapBpm(100);
    const c = clip({ beat: 0.6 });
    expect(timeScale(c)).toBe(1);
    expect(clipTime(c, 0, 1) - clipTime(c, 0, 0)).toBeCloseTo(0.6);
    expect(clipTime(c, 0, 0)).toBeCloseTo(0.2);
  });

  it('halves or doubles a clip far from the song tempo', () => {
    setMocapBpm(180);
    expect(timeScale(clip({ beat: 0.6 }))).toBe(0.5);
    setMocapBpm(50);
    expect(timeScale(clip({ beat: 0.6 }))).toBe(2);
    setMocapBpm(100);
  });

  it('moves a long clip on to fresh material each routine and wraps a loop', () => {
    setMocapBpm(100);
    const long = clip({ frames: 900 });
    expect(clipTime(long, 1, 0)).toBeGreaterThan(clipTime(long, 0, 7.9));
    const loop = clip({ frames: 60, loop: true });
    for (let u = 0; u < 8; u += 0.37) {
      const t = clipTime(loop, 0, u);
      expect(t).toBeGreaterThanOrEqual(0);
      expect(t).toBeLessThan(2);
    }
  });
});

describe('mocap medley', () => {
  it('returns a full pose that changes smoothly across a segment change', () => {
    setMocapBpm(100);
    provideMocap('mocap-latin', load('mocap-latin'));
    const step = 1 / 30;
    let prev = mocapAt('mocap-latin', 6)!;
    expect(prev).toHaveLength(MOCAP_POSE_SIZE);
    let worst = 0;
    for (let b = 6 + step; b < 10; b += step) {
      const pose = mocapAt('mocap-latin', b)!;
      for (let i = 0; i < MOCAP_PELVIS_POS; i += 4) {
        const dot = Math.abs(prev[i] * pose[i] + prev[i + 1] * pose[i + 1] + prev[i + 2] * pose[i + 2] + prev[i + 3] * pose[i + 3]);
        worst = Math.max(worst, 2 * Math.acos(Math.min(1, dot)));
      }
      prev = pose;
    }
    // No joint jumps more than ~23 degrees in a 30th of a beat, even through the crossfade.
    expect(worst).toBeLessThan(0.4);
  });

  it('puts the captured pose on the performer, facing the audience on the spot', () => {
    provideMocap('mocap-club', load('mocap-club'));
    const a = performerAt(3, ROUTE, 0, 'mocap-club');
    const b = performerAt(40, ROUTE, 0, 'mocap-club');
    expect(a.mocap).toBeDefined();
    expect(b.z).toBeCloseTo(a.z);
    expect(Math.cos(a.yaw)).toBeCloseTo(1);
  });

  it('falls back to the procedural moves while a style is still loading', () => {
    const p = performerAt(3, ROUTE, 0, 'mocap-party');
    expect(p.mocap).toBeUndefined();
  });
});
