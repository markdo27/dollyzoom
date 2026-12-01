import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_SONG_LAYOUT } from '../src/dance-song';
import { MOCAP_PELVIS_POS, MOCAP_POSE_SIZE, setMocapBpm } from '../src/mocap';
import { mirrorPose, provideSongMoves, songMocapAt, songMocapSlots, songTravelSteady, unpackMove, type SongMove } from '../src/mocap-song';
import { songPerformerAt } from '../src/performer';
import type { Route } from '../src/route';

const ROUTE: Route = [[0, -50], [0, 50]];
const STEP = 0.05;
/** Slack over the steering limits (0.55 m across, 1.6 m deep) before a test calls it a walk-off. */
const LIMIT_X = 0.55 * 1.35;
const LIMIT_Z = 1.6 * 1.35;

const load = (): SongMove[] => {
  const raw = readFileSync(new URL('../public/mocap/song-moves.json', import.meta.url), 'utf8');
  return (JSON.parse(raw) as { clips: Parameters<typeof unpackMove>[0][] }).clips.map(unpackMove);
};

const LAYOUTS = [null, DEFAULT_SONG_LAYOUT] as const;
const STYLES = ['techno', 'street', 'cool'] as const;

describe('song moves pack', () => {
  it('unpacks twenty roled clips of unit quaternions with the hips off the floor', () => {
    const moves = load();
    expect(moves).toHaveLength(20);
    for (const m of moves) {
      expect(m.roles.length).toBeGreaterThan(0);
      const c = m.clip;
      for (let i = 0; i < c.q.length; i += 4) expect(Math.hypot(c.q[i], c.q[i + 1], c.q[i + 2], c.q[i + 3])).toBeCloseTo(1, 3);
      for (let f = 0; f < c.frames; f++) {
        // Brooklyn Uprock dives lowest, its hips about 0.27 m up.
        expect(c.p[f * 3 + 1]).toBeGreaterThan(0.25);
        expect(c.p[f * 3 + 1]).toBeLessThan(1.3);
      }
    }
  });
});

describe('song mocap timeline', () => {
  beforeAll(() => {
    setMocapBpm(120);
    provideSongMoves(load());
  });

  for (const layout of LAYOUTS) {
    for (const style of STYLES) {
      const tag = `${layout ? 'song layout' : 'default plan'} / ${style}`;

      it(`${tag}: slots tile the loop, clips vary and never repeat back to back`, () => {
        const slots = songMocapSlots(layout, style);
        expect(slots.length).toBeGreaterThan(4);
        expect(slots[0].start).toBe(0);
        for (let i = 1; i < slots.length; i++) expect(slots[i].start).toBeCloseTo(slots[i - 1].end, 6);
        const clips = slots.filter((s) => s.name);
        for (const s of clips) expect(['verse', 'main', 'bridge']).toContain(s.role);
        for (const s of slots.filter((x) => !x.name)) expect(['verse', 'main', 'bridge']).not.toContain(s.role);
        expect(new Set(clips.map((s) => s.name)).size).toBeGreaterThanOrEqual(Math.min(6, clips.length));
        for (let i = 1; i < slots.length; i++) {
          if (slots[i].name) expect(slots[i].name).not.toBe(slots[i - 1].name);
        }
      });

      it(`${tag}: travels round the spot, stays in the set and moves without pops`, () => {
        const end = songMocapSlots(layout, style).at(-1)?.end ?? 0;
        let prev = songMocapAt(0, layout, style);
        let far = 0;
        for (let b = STEP; b <= end + 8; b += STEP) {
          const m = songMocapAt(b, layout, style);
          expect(m).not.toBeNull();
          if (!m || !prev) continue;
          expect(Math.abs(m.x)).toBeLessThan(LIMIT_X);
          expect(Math.abs(m.z)).toBeLessThan(LIMIT_Z);
          // A dancer covers well under 4 m/s; at 120 bpm one STEP is 25 ms.
          expect(Math.hypot(m.x - prev.x, m.z - prev.z)).toBeLessThan(0.1);
          // Authored blends can be under a beat, so the fade may take ~0.1 per step.
          expect(Math.abs(m.mix - prev.mix)).toBeLessThan(0.2);
          expect(Math.abs(m.yaw - prev.yaw)).toBeLessThan(0.05);
          if (m.pose) {
            expect(m.pose).toHaveLength(MOCAP_POSE_SIZE);
            expect(m.pose[MOCAP_PELVIS_POS]).toBe(0);
            expect(m.pose[MOCAP_PELVIS_POS + 1]).toBeGreaterThan(0.25);
          }
          far = Math.max(far, Math.hypot(m.x, m.z));
          prev = m;
        }
        expect(far).toBeGreaterThan(0.3);
      });
    }
  }

  it('joins the loop seam at home', () => {
    const end = songMocapSlots(null, 'techno').at(-1)?.end ?? 0;
    const a = songMocapAt(end - 1e-4, null, 'techno');
    const b = songMocapAt(0, null, 'techno');
    expect(a && b && Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(0.02);
  });

  it('mirrors a pose back onto itself when mirrored twice', () => {
    const m = songMocapAt(40, null, 'techno');
    const pose = Float32Array.from(m?.pose ?? new Float32Array(MOCAP_POSE_SIZE));
    pose[MOCAP_PELVIS_POS] = 0.1;
    const copy = Float32Array.from(pose);
    mirrorPose(pose);
    expect(pose[MOCAP_PELVIS_POS]).toBeCloseTo(-0.1, 6);
    mirrorPose(pose);
    for (let i = 0; i < pose.length; i++) expect(pose[i]).toBeCloseTo(copy[i], 6);
  });

  it('drives the song performer with the clip and its travel', () => {
    const slots = songMocapSlots(null, 'techno');
    const s = slots.find((x) => x.name && x.end - x.start >= 4);
    expect(s).toBeDefined();
    const mid = ((s?.start ?? 0) + (s?.end ?? 0)) / 2;
    const p = songPerformerAt(mid, ROUTE, 0, 'techno', null);
    expect(p.mocap).toBeDefined();
    expect(p.mocapMix).toBeCloseTo(1, 6);
    expect(p.move).toBe(s?.name);
    const raw = songMocapAt(mid, null, 'techno');
    const [x, z] = songTravelSteady(mid, null, 'techno');
    // The camera's smoothed travel sits near the dancer's own offset.
    expect(raw && Math.hypot(x - raw.x, z - raw.z)).toBeLessThan(0.25);
  });
});
