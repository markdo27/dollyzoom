// Motion-captured dance medleys. Mixamo clips are retargeted offline onto the shared dancer rig
// (qa/bake_mocap.mjs; the raw files never ship) and packed per style into public/mocap/<style>.json.
// A medley is the usual 32-beat routine: four 8-beat segments, one clip each, time-warped onto the
// song's beats and crossfaded into the next. Each clip carries a beat map (G:/OPENCODE/mocap/tools/
// hits.py: where the dancer really brakes on each beat), so its hits land on the song's beats instead
// of drifting with one even stretch. Pure numbers; src/scenes/dancers/rig.ts applies them.

export type MocapStyle = 'mocap-hiphop' | 'mocap-club' | 'mocap-latin' | 'mocap-party';

export const MOCAP_STYLE_IDS: readonly MocapStyle[] = ['mocap-hiphop', 'mocap-club', 'mocap-latin', 'mocap-party'];

/** Joint order of every baked frame; matches the rig's joints (L is the figure's left, +x). */
export const MOCAP_JOINTS = [
  'pelvis', 'torso', 'neck',
  'thighL', 'kneeL', 'ankleL', 'shoulderL', 'elbowL', 'wristL',
  'thighR', 'kneeR', 'ankleR', 'shoulderR', 'elbowR', 'wristR',
] as const;

export type MocapJoint = (typeof MOCAP_JOINTS)[number];

const JOINTS = MOCAP_JOINTS.length;
/** Floats in one sampled pose: a quaternion (x, y, z, w) per joint, then the pelvis position. */
export const MOCAP_POSE_SIZE = JOINTS * 4 + 3;
/** Where the pelvis position starts in a sampled pose. */
export const MOCAP_PELVIS_POS = JOINTS * 4;

const SEGMENT_BEATS = 8;
const SEGMENTS = 4;
const MEDLEY_BEATS = SEGMENT_BEATS * SEGMENTS;
/** Beats spent crossfading into the next clip. */
const BLEND_BEATS = 1;
/** Clip beats danced per song beat: a fast clip can run half-time, a slow one double-time. */
const TIME_SCALES = [0.5, 1, 2] as const;
const DEFAULT_BPM = 90;
const Q_SCALE = 1 / 32767;
const MM = 1 / 1000;

export interface MocapClip {
  readonly id: string;
  readonly frames: number;
  readonly fps: number;
  /** Seconds per beat of the clip as it was captured. */
  readonly beat: number;
  /** Seconds to the clip's first downbeat. */
  readonly phase: number;
  /** A short clip whose last frame runs into its first. */
  readonly loop: boolean;
  /** Clip seconds of each of its beats, rising; a loop's beats repeat every clip length. */
  readonly beats?: Float32Array;
  /** Tangents of the beat map (seconds per beat) for a monotone cubic through `beats`. */
  readonly slopes?: Float32Array;
  /** frames x joints x (x, y, z, w). */
  readonly q: Float32Array;
  /** frames x (x, y, z), metres in the figure's axes. */
  readonly p: Float32Array;
}

export interface PackedClip {
  readonly id: string;
  readonly frames: number;
  readonly fps: number;
  readonly beat: number;
  readonly phase: number;
  readonly loop: boolean;
  readonly beats?: readonly number[];
  readonly q: string;
  readonly p: string;
}

const clips = new Map<MocapStyle, readonly MocapClip[]>();
const pending = new Set<MocapStyle>();
let songBpm = DEFAULT_BPM;

export function isMocapStyle(style: string): style is MocapStyle {
  return (MOCAP_STYLE_IDS as readonly string[]).includes(style);
}

/** The song tempo, so each clip picks the time scale closest to how it was danced. */
export function setMocapBpm(bpm: number): void {
  if (Number.isFinite(bpm) && bpm > 0) songBpm = bpm;
}

export function mocapBpm(): number {
  return songBpm;
}

function int16(b64: string): Int16Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Int16Array(bytes.buffer);
}

/** Unpacks one clip: int16 quaternion xyz with w >= 0, pelvis position in millimetres. */
export function unpackClip(c: PackedClip): MocapClip {
  const qi = int16(c.q);
  const pi = int16(c.p);
  if (qi.length !== c.frames * JOINTS * 3 || pi.length !== c.frames * 3) throw new Error(`Bad mocap clip ${c.id}`);
  const q = new Float32Array(c.frames * JOINTS * 4);
  for (let i = 0, j = 0; i < qi.length; i += 3, j += 4) {
    const x = qi[i] * Q_SCALE, y = qi[i + 1] * Q_SCALE, z = qi[i + 2] * Q_SCALE;
    q[j] = x;
    q[j + 1] = y;
    q[j + 2] = z;
    q[j + 3] = Math.sqrt(Math.max(0, 1 - x * x - y * y - z * z));
  }
  const p = new Float32Array(pi.length);
  for (let i = 0; i < pi.length; i++) p[i] = pi[i] * MM;
  const base = { id: c.id, frames: c.frames, fps: c.fps, beat: c.beat, phase: c.phase, loop: c.loop, q, p };
  const map = beatMap(c);
  return map ? { ...base, ...map } : base;
}

/** A clip's beat map with Fritsch-Butland tangents, or nothing if the pack has none (or a bad one). */
function beatMap(c: PackedClip): { beats: Float32Array; slopes: Float32Array } | null {
  const list = c.beats;
  if (!list || list.length < 2) return null;
  const n = list.length;
  const d = c.frames / c.fps;
  const beats = Float32Array.from(list);
  const steps = new Float32Array(c.loop ? n : n - 1);
  for (let i = 0; i < steps.length; i++) steps[i] = (i + 1 < n ? beats[i + 1] : beats[0] + d) - beats[i];
  if (steps.some((x) => !(x > 0))) {
    console.warn(`Mocap clip ${c.id} has a beat map that does not rise; using its even beat.`);
    return null;
  }
  const slopes = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const before = i > 0 ? steps[i - 1] : c.loop ? steps[n - 1] : steps[0];
    const after = i < steps.length ? steps[i] : before;
    // Harmonic mean of the neighbouring steps keeps the warp monotone (Fritsch-Butland).
    slopes[i] = (2 * before * after) / (before + after);
  }
  return { beats, slopes };
}

/** Starts fetching a style's clips once; until they arrive the style dances its fallback moves. */
export function loadMocap(style: MocapStyle): void {
  if (clips.has(style) || pending.has(style) || typeof fetch !== 'function') return;
  pending.add(style);
  fetch(`${import.meta.env.BASE_URL}mocap/${style}.json`)
    .then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json() as Promise<{ clips: PackedClip[] }>;
    })
    .then((data) => {
      if (data.clips.length !== SEGMENTS) throw new Error(`expected ${SEGMENTS} clips, got ${data.clips.length}`);
      clips.set(style, data.clips.map(unpackClip));
    })
    .catch((err: unknown) => console.warn(`Mocap ${style} unavailable, dancing the fallback moves:`, err))
    .finally(() => pending.delete(style));
}

/** Registers already-unpacked clips (tests and offline renders). */
export function provideMocap(style: MocapStyle, list: readonly MocapClip[]): void {
  clips.set(style, list);
}

export function mocapReady(style: MocapStyle): boolean {
  return clips.has(style);
}

export const duration = (c: MocapClip): number => c.frames / c.fps;

/** Playback rate of clip `c` at time scale `k`: 1 means it plays at the speed it was danced. */
const rate = (c: MocapClip, k: number): number => (k * c.beat * songBpm) / 60;

export function timeScale(c: MocapClip): number {
  let best: number = TIME_SCALES[1];
  for (const k of TIME_SCALES) {
    if (Math.abs(Math.log(rate(c, k))) < Math.abs(Math.log(rate(c, best)))) best = k;
  }
  return best;
}

/** Whole clip beats after the downbeat that a long clip can play. */
export const usableBeats = (c: MocapClip): number =>
  c.beats ? c.beats.length - 1 : Math.floor((duration(c) - c.phase) / c.beat);

/** Clip seconds at clip beat `beat` (0 = its first downbeat), following the beat map if it has one. */
export function beatTime(c: MocapClip, beat: number): number {
  const { beats, slopes } = c;
  if (!beats || !slopes) return c.phase + beat * c.beat;
  const n = beats.length;
  const i = Math.floor(beat);
  let i0: number, i1: number, y0: number, y1: number;
  if (c.loop) {
    const lap = Math.floor(i / n);
    i0 = i - lap * n;
    i1 = (i0 + 1) % n;
    y0 = beats[i0] + lap * duration(c);
    y1 = beats[i1] + (i0 + 1 === n ? lap + 1 : lap) * duration(c);
  } else {
    // Past either end of the map the clip keeps its average beat.
    if (i < 0) return beats[0] + beat * c.beat;
    if (i >= n - 1) return beats[n - 1] + (beat - (n - 1)) * c.beat;
    i0 = i;
    i1 = i + 1;
    y0 = beats[i0];
    y1 = beats[i1];
  }
  const t = beat - i;
  const t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * slopes[i0] + (3 * t2 - 2 * t3) * y1 + (t3 - t2) * slopes[i1];
}

/**
 * Clip time at `u` song beats into the segment danced in routine `routine`. A long clip moves on
 * to its next stretch each routine so a repeat shows new material; a loop just keeps looping.
 */
export function clipTime(c: MocapClip, routine: number, u: number): number {
  const k = timeScale(c);
  const span = SEGMENT_BEATS * k;
  const room = c.loop ? 0 : Math.max(0, usableBeats(c) - span);
  const slots = Math.floor(room / span) + 1;
  const start = c.loop ? 0 : (routine % slots) * span;
  const t = beatTime(c, start + u * k);
  const d = duration(c);
  if (c.loop) return ((t % d) + d) % d;
  return Math.min(d - 1 / c.fps, Math.max(0, t));
}

function normalise(q: Float32Array, i: number): void {
  const n = Math.hypot(q[i], q[i + 1], q[i + 2], q[i + 3]) || 1;
  for (let k = 0; k < 4; k++) q[i + k] /= n;
}

/** nlerp of quaternion `b[ib]` into `a[ia]`, taking the short way round. */
export function mixQuat(out: Float32Array, io: number, a: Float32Array, ia: number, b: Float32Array, ib: number, t: number): void {
  const dot = a[ia] * b[ib] + a[ia + 1] * b[ib + 1] + a[ia + 2] * b[ib + 2] + a[ia + 3] * b[ib + 3];
  const s = dot < 0 ? -t : t;
  for (let k = 0; k < 4; k++) out[io + k] = a[ia + k] * (1 - t) + b[ib + k] * s;
  normalise(out, io);
}

export function sample(c: MocapClip, t: number, out: Float32Array): void {
  const f = Math.max(0, t * c.fps);
  const f0 = Math.min(c.frames - 1, Math.floor(f));
  const f1 = c.loop ? (f0 + 1) % c.frames : Math.min(c.frames - 1, f0 + 1);
  const a = f - f0;
  for (let j = 0; j < JOINTS; j++) mixQuat(out, j * 4, c.q, (f0 * JOINTS + j) * 4, c.q, (f1 * JOINTS + j) * 4, a);
  for (let k = 0; k < 3; k++) out[MOCAP_PELVIS_POS + k] = c.p[f0 * 3 + k] * (1 - a) + c.p[f1 * 3 + k] * a;
}

/** Blends pose `b` into `a` by `t` (nlerp per joint, lerp for the pelvis position). */
export function blendInto(a: Float32Array, b: Float32Array, t: number): void {
  for (let j = 0; j < JOINTS; j++) mixQuat(a, j * 4, a, j * 4, b, j * 4, t);
  for (let k = 0; k < 3; k++) a[MOCAP_PELVIS_POS + k] = a[MOCAP_PELVIS_POS + k] * (1 - t) + b[MOCAP_PELVIS_POS + k] * t;
}

const smooth = (t: number): number => t * t * (3 - 2 * t);

/**
 * The medley pose at a beat position, or null while the style's clips are still loading.
 * Returns a fresh array: the lead and partner sample different beats in the same frame.
 */
export function mocapAt(style: MocapStyle, beats: number): Float32Array | null {
  const list = clips.get(style);
  if (!list) {
    loadMocap(style);
    return null;
  }
  const b = Number.isFinite(beats) ? Math.max(0, beats) : 0;
  const routine = Math.floor(b / MEDLEY_BEATS);
  const inRoutine = b - routine * MEDLEY_BEATS;
  const seg = Math.min(SEGMENTS - 1, Math.floor(inRoutine / SEGMENT_BEATS));
  const u = inRoutine - seg * SEGMENT_BEATS;
  const out = new Float32Array(MOCAP_POSE_SIZE);
  sample(list[seg], clipTime(list[seg], routine, u), out);
  const into = u - (SEGMENT_BEATS - BLEND_BEATS);
  if (into > 0) {
    // The next clip starts its segment already moving, so the blend lands on beat 0 of it.
    const nextSeg = (seg + 1) % SEGMENTS;
    const nextRoutine = nextSeg === 0 ? routine + 1 : routine;
    const next = new Float32Array(MOCAP_POSE_SIZE);
    sample(list[nextSeg], clipTime(list[nextSeg], nextRoutine, into - BLEND_BEATS), next);
    blendInto(out, next, smooth(into / BLEND_BEATS));
  }
  return out;
}
