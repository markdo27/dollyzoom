import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { mocapAt, MOCAP_PELVIS_POS, MOCAP_STYLE_IDS, provideMocap, setMocapBpm, unpackClip, type MocapStyle, type PackedClip } from '../src/mocap';
import { HIP_HALF } from '../src/performer';
import { FOREARM, NECK_Y, SHIN, SHOULDER, THIGH, UPPER_ARM } from '../src/scenes/dancers/rig';

// Does the medley hit the song's beats? Same yardstick as the AIST++ beat alignment work: a dancer's
// "kinematic beats" are the moments the body brakes (local minima of mean joint speed). For every
// song beat we look for the nearest such hit; a medley in time has one within a few frames.

type V3 = [number, number, number];
type Q = [number, number, number, number];

const rot = (q: Q, v: V3): V3 => {
  const [x, y, z, w] = q;
  const tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)];
};
const mul = (a: Q, b: Q): Q => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

/** World positions of the pelvis, head, knees, ankles, elbows and wrists for one sampled pose. */
function joints(pose: Float32Array): V3[] {
  const q = (j: number): Q => [pose[j * 4], pose[j * 4 + 1], pose[j * 4 + 2], pose[j * 4 + 3]];
  const pelvisP: V3 = [pose[MOCAP_PELVIS_POS], pose[MOCAP_PELVIS_POS + 1], pose[MOCAP_PELVIS_POS + 2]];
  const pelvisQ = q(0);
  const torsoQ = mul(pelvisQ, q(1));
  const neckP = add(pelvisP, rot(torsoQ, [0, NECK_Y, 0]));
  const out: V3[] = [pelvisP, add(neckP, rot(mul(torsoQ, q(2)), [0, 0.2, 0]))];
  for (const [side, base] of [[1, 3], [-1, 9]] as const) {
    const thighQ = mul(pelvisQ, q(base));
    const hipP = add(pelvisP, rot(pelvisQ, [side * HIP_HALF, 0, 0]));
    const kneeP = add(hipP, rot(thighQ, [0, -THIGH, 0]));
    const ankleP = add(kneeP, rot(mul(thighQ, q(base + 1)), [0, -SHIN, 0]));
    const shoulderQ = mul(torsoQ, q(base + 3));
    const shoulderP = add(pelvisP, rot(torsoQ, [side * SHOULDER[0], SHOULDER[1], SHOULDER[2]]));
    const elbowP = add(shoulderP, rot(shoulderQ, [0, -UPPER_ARM, 0]));
    const wristP = add(elbowP, rot(mul(shoulderQ, q(base + 4)), [0, -FOREARM, 0]));
    out.push(kneeP, ankleP, elbowP, wristP);
  }
  return out;
}

const FPS = 60;
const SMOOTH_S = 0.05;

/** Seconds of the kinematic beats in `seconds` of the medley danced at `bpm`. */
function kinematicBeats(style: MocapStyle, bpm: number, seconds: number): number[] {
  setMocapBpm(bpm);
  const n = Math.round(seconds * FPS);
  let prev = joints(mocapAt(style, 0)!);
  const speed: number[] = [];
  for (let i = 1; i <= n; i++) {
    const cur = joints(mocapAt(style, (i / FPS) * (bpm / 60))!);
    let s = 0;
    for (let j = 0; j < cur.length; j++) s += Math.hypot(cur[j][0] - prev[j][0], cur[j][1] - prev[j][1], cur[j][2] - prev[j][2]);
    speed.push((s / cur.length) * FPS);
    prev = cur;
  }
  const r = Math.ceil(3 * SMOOTH_S * FPS);
  const kernel = Array.from({ length: 2 * r + 1 }, (_, k) => Math.exp(-(((k - r) / (SMOOTH_S * FPS)) ** 2) / 2));
  const sm = speed.map((_, i) => {
    let a = 0, w = 0;
    for (let k = -r; k <= r; k++) {
      const j = i + k;
      if (j >= 0 && j < speed.length) { a += speed[j] * kernel[k + r]; w += kernel[k + r]; }
    }
    return a / w;
  });
  const hits: number[] = [];
  // speed[i] is the motion from frame i to frame i + 1, centred at (i + 0.5) / FPS.
  for (let i = 1; i < sm.length - 1; i++) if (sm[i] < sm[i - 1] && sm[i] <= sm[i + 1]) hits.push((i + 0.5) / FPS);
  return hits;
}

interface SyncReport {
  /** Median distance from a song beat to the nearest hit, ms. */
  readonly medianMs: number;
  /** Share of song beats with a hit within 50 ms. */
  readonly within50: number;
}

/** `offset` (in beats) slides the song's beats: half a beat off is the control a real sync must beat. */
function syncReport(style: MocapStyle, bpm: number, offset = 0, routines = 4): SyncReport {
  const beat = 60 / bpm;
  const hits = kinematicBeats(style, bpm, routines * 32 * beat);
  const d: number[] = [];
  for (let b = 1; b < routines * 32 - 1; b++) {
    const t = (b + offset) * beat;
    let best = Infinity;
    for (const h of hits) best = Math.min(best, Math.abs(h - t));
    d.push(best * 1000);
  }
  d.sort((a, b) => a - b);
  return { medianMs: d[Math.floor(d.length / 2)], within50: d.filter((x) => x <= 50).length / d.length };
}

const load = (style: MocapStyle): void => {
  const data = JSON.parse(readFileSync(new URL(`../public/mocap/${style}.json`, import.meta.url), 'utf8')) as { clips: PackedClip[] };
  provideMocap(style, data.clips.map(unpackClip));
};

const BPMS = [96, 110, 122, 128, 138];

describe('mocap beat sync', () => {
  for (const style of MOCAP_STYLE_IDS) {
    it(`${style} brakes on the song's beats`, () => {
      load(style);
      const reports = BPMS.map((bpm) => syncReport(style, bpm));
      const offbeat = BPMS.map((bpm) => syncReport(style, bpm, 0.5));
      const line = (rs: SyncReport[]): string => rs.map((r, i) => `${BPMS[i]}: ${r.medianMs.toFixed(0)} ms ${(r.within50 * 100).toFixed(0)}%`).join(' | ');
      console.log(`${style} on ${line(reports)}
${style} off ${line(offbeat)}`);
      setMocapBpm(90);
      // Before the beat maps every style sat at 80-130 ms, with about 30% of beats hit.
      const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
      expect(mean(reports.map((r) => r.medianMs))).toBeLessThan(45);
      expect(Math.max(...reports.map((r) => r.medianMs))).toBeLessThan(75);
      expect(mean(reports.map((r) => r.within50))).toBeGreaterThan(0.55);
      // And the hits sit on the beats, not just everywhere.
      expect(mean(offbeat.map((r) => r.within50))).toBeLessThan(mean(reports.map((r) => r.within50)) / 2);
    });
  }
});
