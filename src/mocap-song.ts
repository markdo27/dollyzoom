// Captured dance moves for the song-structured choreography. The verses, mains and bridges of the
// song plan (src/dance-song.ts) play baked Mixamo clips from public/mocap/song-moves.json in 8-beat
// slots, time-warped onto the song's beats, while the intro, builds and outro keep the authored
// moves. The clips keep their floor travel: each slot is mirrored, turned and scaled so the dancer
// wanders around its spot and drifts back home instead of walking out of the set.
// Pure numbers; src/performer.ts puts them on the figure and src/scenes/dancers/rig.ts blends them.
import type { DanceStyle } from './dance';
import { smoother, songPlan, type ChoreoSegment, type SongLayout, type SongRole } from './dance-song';
import {
  beatTime,
  blendInto,
  duration,
  mocapBpm,
  MOCAP_JOINTS,
  MOCAP_PELVIS_POS,
  MOCAP_POSE_SIZE,
  sample,
  timeScale,
  unpackClip,
  usableBeats,
  type MocapClip,
  type PackedClip,
} from './mocap';

export interface SongMove {
  readonly clip: MocapClip;
  readonly name: string;
  readonly roles: readonly SongRole[];
}

export interface SongMocapFrame {
  /** Captured pose (src/mocap.ts layout, pelvis x/z zeroed: the travel is in x/z), or null. */
  readonly pose: Float32Array | null;
  /** How much of the figure the capture drives: 0 authored moves, 1 all capture. */
  readonly mix: number;
  /** Floor travel away from the dancer's spot, in the figure's axes (+z toward the audience). */
  readonly x: number;
  readonly z: number;
  /** Extra facing for the clip, radians, already weighted by the mix. */
  readonly yaw: number;
  /** Name of the clip on show, or null while an authored move leads. */
  readonly name: string | null;
}

type PackedMove = PackedClip & { readonly name?: string; readonly roles?: readonly SongRole[] };

/** Song roles danced with captured clips; the rest keep the authored moves. */
const CAPTURE_ROLES: ReadonlySet<SongRole> = new Set<SongRole>(['verse', 'main', 'bridge']);
const SLOT_BEATS = 8;
/** A leftover shorter than this joins the slot before it. */
const MIN_SLOT_BEATS = 4;
/** Crossfade between two clips inside one section. */
const INNER_BLEND = 1;
/** How far the dancer may wander from its spot: sets are narrow, deep corridors. */
const LIMIT_X = 0.55;
const LIMIT_Z = 1.6;
/** Travel is never shrunk below this; a clip that needs more is a poor pick for the slot. */
const MIN_SCALE = 0.4;
const TURNS = [0, -0.3, 0.3, -0.6, 0.6] as const;
const PATH_SAMPLES = 32;
/** Beats spent drifting home at the loop's end when it ends on a clip. */
const HOME_BEATS = 8;
const MIRROR_PAIRS = pairs();

let moves: readonly SongMove[] | null = null;
let loading = false;

function pairs(): readonly (readonly [number, number])[] {
  const out: [number, number][] = [];
  MOCAP_JOINTS.forEach((name, i) => {
    if (name.endsWith('L')) out.push([i, MOCAP_JOINTS.indexOf(`${name.slice(0, -1)}R` as (typeof MOCAP_JOINTS)[number])]);
  });
  return out;
}

export function unpackMove(c: PackedMove): SongMove {
  const roles = (c.roles ?? []).filter((r) => CAPTURE_ROLES.has(r));
  return { clip: unpackClip(c), name: c.name ?? c.id, roles };
}

/** Starts fetching the song moves once; until they arrive the song dances its authored moves. */
export function loadSongMoves(): void {
  if (moves || loading || typeof fetch !== 'function') return;
  loading = true;
  fetch(`${import.meta.env.BASE_URL}mocap/song-moves.json`)
    .then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json() as Promise<{ clips: PackedMove[] }>;
    })
    .then((data) => provideSongMoves(data.clips.map(unpackMove)))
    .catch((err: unknown) => console.warn('Song moves unavailable, dancing the authored moves:', err))
    .finally(() => {
      loading = false;
    });
}

/** Registers already-unpacked moves (tests and offline renders). */
export function provideSongMoves(list: readonly SongMove[] | null): void {
  moves = list && list.length > 0 ? list : null;
  cached = null;
}

export function songMovesReady(): boolean {
  return moves !== null;
}

// ---------------------------------------------------------------------------------------------
// Timeline

interface Item {
  readonly start: number;
  readonly end: number;
  /** Beats taken to blend into this item from the one before. */
  readonly blendIn: number;
  readonly move: SongMove | null;
  /** Clip beats per song beat. */
  readonly k: number;
  /** Clip beat at the item's first song beat. */
  readonly from: number;
  readonly mirror: boolean;
  readonly turn: number;
  readonly scale: number;
  /** Travel offset at the item's start. */
  readonly ox: number;
  readonly oz: number;
}

export interface SongMocapSlot {
  readonly start: number;
  readonly end: number;
  readonly name: string | null;
  readonly role: SongRole;
}

interface Timeline {
  readonly items: readonly Item[];
  readonly beats: number;
  readonly roles: readonly SongRole[];
}

let cached: { plan: object; bpm: number; style: DanceStyle; timeline: Timeline } | null = null;

const wrap = (x: number, period: number): number => ((x % period) + period) % period;
const smoothstep = (t: number): number => {
  const k = Math.min(1, Math.max(0, t));
  return k * k * (3 - 2 * k);
};

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Splits one plan segment into clip slots of about eight beats. */
function slotsOf(seg: ChoreoSegment): [number, number][] {
  const out: [number, number][] = [];
  for (let s = seg.start; s < seg.end - 1e-6; s += SLOT_BEATS) out.push([s, Math.min(seg.end, s + SLOT_BEATS)]);
  const last = out[out.length - 1];
  if (out.length > 1 && last[1] - last[0] < MIN_SLOT_BEATS) {
    out.pop();
    out[out.length - 1][1] = last[1];
  }
  return out;
}

/** Can clip `m` fill `beats` song beats at time scale `k` without running off its end? */
const covers = (m: SongMove, beats: number, k: number): boolean => m.clip.loop || usableBeats(m.clip) >= beats * k;

interface Pick {
  readonly move: SongMove;
  readonly k: number;
}

function pickMove(pool: readonly SongMove[], cursor: number, len: number, recent: readonly SongMove[]): Pick | null {
  const order = pool.map((_, i) => pool[(cursor + i) % pool.length]);
  const fit = (m: SongMove): Pick | null => {
    const k = timeScale(m.clip);
    if (covers(m, len, k)) return { move: m, k };
    if (covers(m, len, k / 2)) return { move: m, k: k / 2 };
    return null;
  };
  for (const avoid of [2, 1, 0]) {
    for (const m of order) {
      if (recent.slice(-avoid).includes(m) && avoid > 0) continue;
      const p = fit(m);
      if (p) return p;
    }
  }
  return null;
}

function buildTimeline(segments: readonly ChoreoSegment[], beats: number, list: readonly SongMove[], style: DanceStyle): Timeline {
  const items: Item[] = [];
  const roles: SongRole[] = [];
  const recent: SongMove[] = [];
  const uses = new Map<SongMove, number>();
  const cursors = new Map<SongRole, number>();
  const seed = hash(style);
  let ox = 0, oz = 0;

  segments.forEach((seg, si) => {
    const prev = segments[(si - 1 + segments.length) % segments.length];
    const segLen = seg.end - seg.start;
    // The same blend songChoreoAt uses, so authored and captured blends start together.
    const segBlend = Math.min(seg.blendIn, (prev.end - prev.start) * 0.5, segLen * 0.5);
    const pool = CAPTURE_ROLES.has(seg.role) ? list.filter((m) => m.roles.includes(seg.role)) : [];
    if (pool.length === 0) {
      items.push({ start: seg.start, end: seg.end, blendIn: segBlend, move: null, k: 1, from: 0, mirror: false, turn: 0, scale: 1, ox, oz });
      roles.push(seg.role);
      ox = 0;
      oz = 0;
      return;
    }
    slotsOf(seg).forEach(([start, end], n) => {
      const len = end - start;
      const cursor = cursors.get(seg.role) ?? seed % pool.length;
      const pick = pickMove(pool, cursor, len, recent);
      cursors.set(seg.role, cursor + 1);
      const blendIn = n === 0 ? segBlend : Math.min(INNER_BLEND, len * 0.5);
      if (!pick) {
        items.push({ start, end, blendIn, move: null, k: 1, from: 0, mirror: false, turn: 0, scale: 1, ox, oz });
        roles.push(seg.role);
        ox = 0;
        oz = 0;
        return;
      }
      const { move, k } = pick;
      const used = uses.get(move) ?? 0;
      uses.set(move, used + 1);
      recent.push(move);
      const span = len * k;
      const room = move.clip.loop ? 0 : Math.max(0, usableBeats(move.clip) - span);
      const from = move.clip.loop ? 0 : (used % (Math.floor(room / span) + 1)) * span;
      const steer = steerSlot(move.clip, from, k, len, ox, oz);
      const item: Item = { start, end, blendIn, move, k, from, ox, oz, ...steer };
      items.push(item);
      roles.push(seg.role);
      const [ex, ez] = travelAt(item, end);
      ox = ex;
      oz = ez;
    });
  });
  return { items, beats, roles };
}

/** Picks mirror, turn and scale so the slot stays inside the set and ends near the spot. */
function steerSlot(c: MocapClip, from: number, k: number, len: number, ox: number, oz: number): Pick2 {
  let best: Pick2 & { score: number } = { mirror: false, turn: 0, scale: MIN_SCALE, score: Infinity };
  const raw: [number, number][] = [];
  const t0 = clipSeconds(c, from);
  const [x0, z0] = pelvisXZ(c, t0);
  for (let i = 0; i <= PATH_SAMPLES; i++) {
    const [x, z] = pelvisXZ(c, clipSeconds(c, from + ((i / PATH_SAMPLES) * len) * k));
    raw.push([x - x0, z - z0]);
  }
  for (const mirror of [false, true]) {
    for (const turn of TURNS) {
      const path = raw.map(([x, z]) => turned(mirror ? -x : x, z, turn));
      let scale = 1;
      for (const [dx, dz] of path) {
        scale = Math.min(scale, room(ox, dx, LIMIT_X), room(oz, dz, LIMIT_Z));
      }
      scale = Math.max(0, scale);
      const [ex, ez] = path[path.length - 1];
      const fx = ox + ex * scale, fz = oz + ez * scale;
      const score =
        (fx / LIMIT_X) ** 2 + (fz / LIMIT_Z) ** 2 + (1 - scale) * 0.6 + Math.abs(turn) * 0.4 + (scale < MIN_SCALE ? 4 : 0);
      // A boxed-in slot keeps its full pose but dances in place rather than leaving the set.
      if (score < best.score) best = { mirror, turn, scale, score };
    }
  }
  return { mirror: best.mirror, turn: best.turn, scale: best.scale };
}

interface Pick2 {
  readonly mirror: boolean;
  readonly turn: number;
  readonly scale: number;
}

/** Largest scale of step `d` from `o` that stays within +-`limit`. */
function room(o: number, d: number, limit: number): number {
  if (d > 1e-6) return (limit - o) / d;
  if (d < -1e-6) return (-limit - o) / d;
  return 1;
}

/** Rotates a step in the figure's axes by `a` about y (three.js convention). */
function turned(x: number, z: number, a: number): [number, number] {
  const c = Math.cos(a), s = Math.sin(a);
  return [x * c + z * s, -x * s + z * c];
}

/** Clip seconds at a clip beat; a loop keeps counting laps so its travel can accumulate. */
function clipSeconds(c: MocapClip, beat: number): number {
  const t = beatTime(c, beat);
  if (c.loop) return t;
  return Math.min(duration(c) - 1 / c.fps, Math.max(0, t));
}

/** Pelvis x/z at clip seconds `t`; a loop carries its per-lap drift on into the next lap. */
function pelvisXZ(c: MocapClip, t: number): [number, number] {
  const { p, frames, fps } = c;
  const last = (frames - 1) * 3;
  if (!c.loop) {
    const f = Math.min(frames - 1, Math.max(0, t * fps));
    const f0 = Math.min(frames - 2, Math.floor(f));
    const a = f - f0;
    return [p[f0 * 3] * (1 - a) + p[f0 * 3 + 3] * a, p[f0 * 3 + 2] * (1 - a) + p[f0 * 3 + 5] * a];
  }
  const d = duration(c);
  const dx = ((p[last] - p[0]) * frames) / (frames - 1);
  const dz = ((p[last + 2] - p[2]) * frames) / (frames - 1);
  const lap = Math.floor(t / d);
  const f = (t - lap * d) * fps;
  const f0 = Math.min(frames - 1, Math.floor(f));
  const a = f - f0;
  const nx = f0 + 1 < frames ? p[f0 * 3 + 3] : p[0] + dx;
  const nz = f0 + 1 < frames ? p[f0 * 3 + 5] : p[2] + dz;
  return [p[f0 * 3] * (1 - a) + nx * a + lap * dx, p[f0 * 3 + 2] * (1 - a) + nz * a + lap * dz];
}

/** Travel offset of an item at song beat `local` (may run before its start, for a blend). */
function travelAt(item: Item, local: number): [number, number] {
  const m = item.move;
  if (!m) {
    // Authored moves stay on the floor where the last clip left the dancer and drift home.
    const home = 1 - smoothstep((local - item.start) / Math.max(1e-6, item.end - item.start));
    return [item.ox * home, item.oz * home];
  }
  const c = m.clip;
  const [x0, z0] = pelvisXZ(c, clipSeconds(c, item.from));
  const [x, z] = pelvisXZ(c, clipSeconds(c, item.from + (local - item.start) * item.k));
  const [dx, dz] = turned(item.mirror ? x0 - x : x - x0, z - z0, item.turn);
  return [item.ox + dx * item.scale, item.oz + dz * item.scale];
}

/** The item's captured pose at song beat `local`, mirrored and with the pelvis travel removed. */
function poseAt(item: Item, local: number): Float32Array {
  const m = item.move as SongMove;
  const c = m.clip;
  const out = new Float32Array(MOCAP_POSE_SIZE);
  const t = clipSeconds(c, item.from + (local - item.start) * item.k);
  sample(c, c.loop ? wrap(t, duration(c)) : t, out);
  if (item.mirror) mirrorPose(out);
  out[MOCAP_PELVIS_POS] = 0;
  out[MOCAP_PELVIS_POS + 2] = 0;
  return out;
}

/** Swaps left and right across the figure's mid plane (x -> -x). */
export function mirrorPose(q: Float32Array): void {
  for (const [l, r] of MIRROR_PAIRS) {
    for (let k = 0; k < 4; k++) {
      const a = q[l * 4 + k];
      q[l * 4 + k] = q[r * 4 + k];
      q[r * 4 + k] = a;
    }
  }
  for (let j = 0; j < MOCAP_JOINTS.length; j++) {
    q[j * 4 + 1] = -q[j * 4 + 1];
    q[j * 4 + 2] = -q[j * 4 + 2];
  }
  q[MOCAP_PELVIS_POS] = -q[MOCAP_PELVIS_POS];
}

function timelineFor(layout: SongLayout | null, style: DanceStyle): Timeline | null {
  if (!moves) {
    loadSongMoves();
    return null;
  }
  const plan = songPlan(layout, style);
  const bpm = mocapBpm();
  if (cached && cached.plan === plan && cached.bpm === bpm && cached.style === style) return cached.timeline;
  const timeline = buildTimeline(plan.segments, plan.beats, moves, style);
  cached = { plan, bpm, style, timeline };
  return timeline;
}

/** The clip slots of the song loop, for tests and the dance panel. */
export function songMocapSlots(layout: SongLayout | null, style: DanceStyle): readonly SongMocapSlot[] {
  const tl = timelineFor(layout, style);
  if (!tl) return [];
  return tl.items.map((it, i) => ({ start: it.start, end: it.end, name: it.move?.name ?? null, role: tl.roles[i] }));
}

/**
 * The captured layer of the song choreography at beat `beats`, or null while the moves load.
 * Mirrors songChoreoAt's segment blends so the authored and captured layers cross together.
 */
export function songMocapAt(
  beats: number,
  layout: SongLayout | null,
  style: DanceStyle = 'techno',
  withPose = true,
): SongMocapFrame | null {
  const tl = timelineFor(layout, style);
  if (!tl) return null;
  const b = Number.isFinite(beats) ? Math.max(0, beats) : 0;
  const local = wrap(b, tl.beats);
  const { items } = tl;
  let i = items.findIndex((it) => local >= it.start && local < it.end);
  if (i < 0) i = 0;
  const a = items[i];
  const next = items[(i + 1) % items.length];
  const blend = next.blendIn;
  const into = blend > 0 ? (local - (a.end - blend)) / blend : 0;
  let [x, z] = travelAt(a, local);
  let pose = a.move && withPose ? poseAt(a, local) : null;
  let mix = a.move ? 1 : 0;
  let yaw = a.move ? a.turn : 0;
  let name = a.move?.name ?? null;
  if (into > 0) {
    const t = smoother(into);
    const localB = next.start + (local - a.end);
    const [bx, bz] = travelAt(next, localB);
    x += (bx - x) * t;
    z += (bz - z) * t;
    const poseB = next.move && withPose ? poseAt(next, localB) : null;
    if (pose && poseB) blendInto(pose, poseB, t);
    else if (poseB) pose = poseB;
    mix += ((next.move ? 1 : 0) - mix) * t;
    yaw += ((next.move ? next.turn : 0) - yaw) * t;
    if (t > 0.5) name = next.move?.name ?? null;
  }
  const last = items[items.length - 1];
  if (last.move) {
    // A loop that ends mid-clip drifts home over its last bars so the seam does not jump.
    const home = 1 - smoothstep((local - (tl.beats - HOME_BEATS)) / HOME_BEATS);
    x *= home;
    z *= home;
  }
  return { pose, mix, x, z, yaw, name: mix > 0.5 ? name : null };
}

/** Samples across one beat either side: enough to iron out the step-by-step sway of the hips. */
const STEADY_SPAN = 1;
const STEADY_TAPS = 5;

/**
 * The dancer's travel smoothed over a couple of beats, for a camera that follows where the dancer
 * goes without bobbing with every step. Zero while the moves load.
 */
export function songTravelSteady(beats: number, layout: SongLayout | null, style: DanceStyle = 'techno'): readonly [number, number] {
  let x = 0, z = 0;
  for (let i = 0; i < STEADY_TAPS; i++) {
    const b = beats + ((i / (STEADY_TAPS - 1)) * 2 - 1) * STEADY_SPAN;
    const m = songMocapAt(Math.max(0, b), layout, style, false);
    if (!m) return [0, 0];
    x += m.x;
    z += m.z;
  }
  return [x / STEADY_TAPS, z / STEADY_TAPS];
}
