import { describe, expect, test } from 'vitest';
import { Vector3 } from 'three';
import { TRACKS, TRACK_IDS } from '../src/audio/tracks';
import { formOf } from '../src/audio/strudel-form';
import { STRUDEL_PRESETS } from '../src/audio/strudel-presets';
import {
  DEFAULT_SONG_LAYOUT,
  buildSongPlan,
  classifySection,
  songChoreoAt,
  type SongLayout,
} from '../src/dance-song';
import { songPerformerAt, stanceOf } from '../src/performer';
import { ANKLE_Y, SHIN, THIGH, createSkeleton, poseSkeleton } from '../src/scenes/dancers/rig';
import { DEFAULT_SETTINGS, sanitize } from '../src/settings';
import type { Route } from '../src/route';
import type { DanceStyle } from '../src/dance';

const ROUTE: Route = [
  [0, 0],
  [0, -20],
  [5, -20],
  [5, 0],
];

const STRUDEL_STANDARD: SongLayout = (() => {
  const form = formOf(STRUDEL_PRESETS[0].code);
  return { sections: form.sections, beats: form.bars * 4 };
})();

const channels = (b: number, layout: SongLayout | null, style: DanceStyle): number[] => {
  const p = songPerformerAt(b, ROUTE, 0, style, layout);
  return [
    p.yaw,
    p.pose.drop,
    p.pose.sway,
    p.pose.pitch ?? 0,
    p.pose.twist,
    p.pose.lean,
    p.pose.nod,
    p.pose.left.swing,
    p.pose.left.lift,
    p.pose.left.elbow,
    p.pose.right.swing,
    p.pose.right.lift,
    p.pose.right.elbow,
    p.left.forward,
    p.left.out,
    p.left.lift,
    p.left.yaw ?? 0,
    p.right.forward,
    p.right.out,
    p.right.lift,
    p.right.yaw ?? 0,
  ];
};

describe('section classification', () => {
  test('maps built-in, Strudel, and custom section names to musical roles', () => {
    expect(classifySection('Intro', 0, 7)).toBe('intro');
    expect(classifySection('Verse', 1, 6)).toBe('verse');
    expect(classifySection('Groove', 1, 6)).toBe('verse');
    expect(classifySection('Build', 1, 7)).toBe('build');
    expect(classifySection('Build-up', 2, 6)).toBe('build');
    expect(classifySection('Acid Rise', 1, 6)).toBe('build');
    expect(classifySection('Swell', 1, 4)).toBe('build');
    expect(classifySection('Main', 2, 7)).toBe('main');
    expect(classifySection('Main 2', 5, 7)).toBe('main');
    expect(classifySection('Drop', 3, 6)).toBe('main');
    expect(classifySection('Peak II', 4, 6)).toBe('main');
    expect(classifySection('Chorus', 2, 5)).toBe('main');
    expect(classifySection('Break', 3, 7)).toBe('bridge');
    expect(classifySection('Breakdown', 4, 6)).toBe('bridge');
    expect(classifySection('Bridge', 3, 5)).toBe('bridge');
    expect(classifySection('Outro', 6, 7)).toBe('outro');
    expect(classifySection('Fade', 3, 4)).toBe('outro');
    expect(classifySection('Finale & Outro', 5, 6)).toBe('outro');
  });
});

describe('song choreography plan', () => {
  test('covers a full 96-bar Strudel song with varied section-matched moves', () => {
    const plan = buildSongPlan(STRUDEL_STANDARD, 'techno');
    expect(plan.beats).toBe(384);
    expect(plan.segments[0].start).toBe(0);
    expect(plan.segments[plan.segments.length - 1].end).toBe(384);

    // Every segment connects flush to the next with zero gaps.
    for (let i = 1; i < plan.segments.length; i++) {
      expect(plan.segments[i].start).toBe(plan.segments[i - 1].end);
    }

    // Multiple distinct moves across the whole song (not just 1 move).
    const uniqueMoves = new Set(plan.segments.map((s) => s.moveId));
    expect(uniqueMoves.size).toBeGreaterThanOrEqual(10);

    // Intro warms up across 2 moves; Build ends with drop-coil on its final bar;
    // Main 1 and Main 2 each chain 4 moves and differ in peak sequence;
    // Break shifts to float + turn; Outro winds down through afterglow + cool-down.
    const bySection = (name: string) => plan.segments.filter((s) => s.sectionName === name);
    expect(bySection('Intro').map((s) => s.moveId)).toEqual(['pulse-breathe', 'pocket-groove']);
    expect(bySection('Build').map((s) => s.moveId)).toEqual(['tension-climb', 'drop-coil']);
    expect(bySection('Build')[1].end - bySection('Build')[1].start).toBe(4);
    expect(bySection('Main').length).toBe(4);
    expect(new Set(bySection('Main').map((s) => s.moveId)).size).toBe(4);
    expect(bySection('Break').map((s) => s.moveId)).toEqual(['break-float', 'break-turn']);
    expect(bySection('Build 2').map((s) => s.moveId)).toEqual(['double-build', 'drop-coil']);
    expect(bySection('Main 2').length).toBe(4);
    expect(bySection('Main 2').map((s) => s.moveId)).not.toEqual(bySection('Main').map((s) => s.moveId));
    expect(bySection('Outro').map((s) => s.moveId)).toEqual(['afterglow', 'cool-down']);
  });

  test('covers every built-in track and every Strudel preset with multi-move arcs', () => {
    for (const id of TRACK_IDS) {
      const t = TRACKS[id];
      const plan = buildSongPlan({ sections: t.sections, beats: t.beats }, 'cool');
      expect(plan.beats).toBe(t.beats);
      expect(plan.segments[0].start).toBe(0);
      expect(plan.segments[plan.segments.length - 1].end).toBe(t.beats);
      expect(new Set(plan.segments.map((s) => s.moveId)).size).toBeGreaterThanOrEqual(6);
    }
    for (const preset of STRUDEL_PRESETS) {
      const f = formOf(preset.code);
      const plan = buildSongPlan({ sections: f.sections, beats: f.bars * 4 }, 'techno');
      expect(plan.beats).toBe(f.bars * 4);
      expect(plan.segments[0].start).toBe(0);
      expect(plan.segments[plan.segments.length - 1].end).toBe(f.bars * 4);
      expect(new Set(plan.segments.map((s) => s.moveId)).size).toBeGreaterThanOrEqual(5);
    }
  });

  test('falls back to a full 32-bar club arc when no song sections exist', () => {
    const plan = buildSongPlan(null, 'techno');
    expect(plan.beats).toBe(DEFAULT_SONG_LAYOUT.beats);
    expect(new Set(plan.segments.map((s) => s.role)).size).toBeGreaterThanOrEqual(5);
  });
});

describe('musical contrast & flow continuity', () => {
  test('energy contrasts clearly: Main > Intro & Break, Build coils at the drop, Outro tapers down', () => {
    const avgPeakLift = (start: number, end: number): number => {
      let sum = 0;
      let n = 0;
      for (let b = start; b < end; b += 0.25) {
        const c = songChoreoAt(b, STRUDEL_STANDARD, 'techno');
        sum += Math.max(c.left.lift, c.right.lift);
        n++;
      }
      return sum / n;
    };
    const introLift = avgPeakLift(4, 28);
    const mainLift = avgPeakLift(104, 152);
    const breakLift = avgPeakLift(164, 212);
    const main2Lift = avgPeakLift(264, 312);

    expect(mainLift).toBeGreaterThan(introLift * 2.5);
    expect(mainLift).toBeGreaterThan(breakLift * 4);
    expect(main2Lift).toBeGreaterThan(breakLift * 4);

    // Drop coil at the end of Build (beat 94.5) raises both arms high and drops deep before Main (beat 96).
    const coil = songChoreoAt(94.5, STRUDEL_STANDARD, 'techno');
    expect(coil.moveId).toBe('drop-coil');
    expect(coil.pose.left.lift).toBeGreaterThan(1.8);
    expect(coil.pose.right.lift).toBeGreaterThan(1.8);
    expect(coil.pose.drop).toBeGreaterThan(0.08);

    // Outro cool-down tapers arm lift & sway down toward the end of the song.
    const outroEarly = songChoreoAt(354, STRUDEL_STANDARD, 'techno');
    const outroLate = songChoreoAt(381, STRUDEL_STANDARD, 'techno');
    expect(outroEarly.pose.left.lift + outroEarly.pose.right.lift).toBeGreaterThan(
      outroLate.pose.left.lift + outroLate.pose.right.lift,
    );
  });

  test.each(['techno', 'cool', 'street', 'acid-jack', 'rave-shuffle', 'hakken', 'rat'] as const)(
    'has zero pops across all phrase seams, section seams, and loop wrap in %s flavor',
    (style) => {
      const dt = 0.001;
      const plan = buildSongPlan(STRUDEL_STANDARD, style);
      // Check every segment seam AND the loop wrap at beat 384 (into second pass of the song).
      const edges = [...plan.segments.map((s) => s.end), plan.beats, plan.beats + 16];
      for (const edge of edges) {
        const a = channels(edge - dt, STRUDEL_STANDARD, style);
        const b = channels(edge + dt, STRUDEL_STANDARD, style);
        b.forEach((v, i) => {
          expect(Math.abs(v - a[i]), `${style} seam beat ${edge} ch ${i}`).toBeLessThan(0.03);
        });
      }
      // Also sweep across the full 384-beat song on quarter-beats.
      for (let beat = 0.25; beat <= 384; beat += 0.5) {
        const a = channels(beat - dt, STRUDEL_STANDARD, style);
        const b = channels(beat + dt, STRUDEL_STANDARD, style);
        b.forEach((v, i) => {
          expect(Math.abs(v - a[i]), `${style} beat ${beat} ch ${i}`).toBeLessThan(0.035);
        });
      }
    },
  );

  test('stays continuous across odd-length custom Strudel song loop seams', () => {
    const oddSong: SongLayout = {
      beats: 20, // 5 bars: not a multiple of 8
      sections: [
        { name: 'Intro', start: 0, end: 8 },
        { name: 'Main', start: 8, end: 16 },
        { name: 'Outro', start: 16, end: 20 },
      ],
    };
    const dt = 0.001;
    const a = channels(20 - dt, oddSong, 'techno');
    const b = channels(20 + dt, oddSong, 'techno');
    b.forEach((v, i) => expect(Math.abs(v - a[i]), `odd loop wrap ch ${i}`).toBeLessThan(0.03));
  });

  test('always keeps one supporting foot flat on the floor and both legs reachable in the 3D rig', () => {
    const sk = createSkeleton('lead');
    const groundY = 0.3;
    for (let b = 0; b < 384; b += 0.5) {
      const p = songPerformerAt(b, ROUTE, 0, 'techno', STRUDEL_STANDARD);
      expect(Math.min(p.left.lift, p.right.lift)).toBeCloseTo(0, 9);
      expect(p.left.lift).toBeGreaterThanOrEqual(0);
      expect(p.right.lift).toBeGreaterThanOrEqual(0);
      const st = stanceOf(p, THIGH, SHIN);
      expect(st.hipHeight).toBeGreaterThan(0.5);
      for (const f of [p.left, p.right]) {
        const reach = Math.hypot(f.forward, f.out - p.pose.sway, st.hipHeight - f.lift);
        expect(reach).toBeLessThanOrEqual(THIGH + SHIN);
      }
      poseSkeleton(sk, p, groundY);
      sk.root.updateMatrixWorld(true);
      sk.limbs.forEach((limb, i) => {
        if ((i === 0 ? p.left : p.right).lift > 1e-8) return;
        const normal = new Vector3(0, 1, 0).transformDirection(limb.ankle.matrixWorld);
        expect(normal.y).toBeCloseTo(1, 8);
        for (const x of [-0.095, 0.095]) {
          for (const z of [-0.1, 0.15]) {
            const corner = new Vector3(x, -ANKLE_Y, z).applyMatrix4(limb.ankle.matrixWorld);
            expect(corner.y).toBeCloseTo(groundY, 8);
          }
        }
      });
    }
  });
});

describe('songDance setting', () => {
  test('defaults to on and sanitizes non-booleans safely', () => {
    expect(DEFAULT_SETTINGS.songDance).toBe(true);
    expect(sanitize({ songDance: false }).songDance).toBe(false);
    expect(sanitize({ songDance: 'yes' }).songDance).toBe(true);
    expect(sanitize(null).songDance).toBe(true);
  });
});
