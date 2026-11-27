// Auto director: moves the user's camera placement through a library of shot treatments in time
// with the music. Everything is a pure function of the beat position (no clock, no Math.random),
// so a recording made from the same beat always gets the same camera.
import { ADJUST_LIMITS, sanitizeAdjust, type CameraAdjust } from './camera-adjust';

export type DirectorMode = 'off' | 'soft' | 'bold';
export const DIRECTOR_MODES: readonly DirectorMode[] = ['off', 'soft', 'bold'];
export const DEFAULT_DIRECTOR: DirectorMode = 'off';

/**
 * A camera offset on top of the user's own placement. Moves are in units of the frame's half
 * height (so they read the same in a small corridor and a wide city), `frame` multiplies the
 * frame size, `vx`/`vy` shift the vanishing point (screen units), `high` raises the camera to the
 * scene's top view (0..1).
 */
export interface DirectorPose {
  readonly dx: number;
  readonly dy: number;
  readonly dz: number;
  readonly frame: number;
  readonly vx: number;
  readonly vy: number;
  readonly high: number;
}

export interface Treatment {
  readonly id: string;
  /** Vietnamese name shown while the shot runs. */
  readonly name: string;
  /** Pose on the downbeat the shot starts... */
  readonly from: DirectorPose;
  /** ...and where it has drifted to by the end of its phrase. */
  readonly to: DirectorPose;
}

export const NEUTRAL_POSE: DirectorPose = { dx: 0, dy: 0, dz: 0, frame: 1, vx: 0, vy: 0, high: 0 };
const pose = (p: Partial<DirectorPose>): DirectorPose => ({ ...NEUTRAL_POSE, ...p });

/** Big statements, picked on a new song section. */
export const BIG_SHOTS: readonly Treatment[] = [
  { id: 'hero', name: 'Góc thấp anh hùng', from: pose({ dy: -0.3, vy: -0.32, frame: 0.85 }), to: pose({ dy: -0.36, vy: -0.4, frame: 0.78 }) },
  { id: 'overhead', name: 'Nhìn từ trên cao', from: pose({ high: 1, vy: 0.08, frame: 1.08 }), to: pose({ high: 1, vy: 0.14, frame: 0.96 }) },
  { id: 'vertigo', name: 'Khung cực rộng', from: pose({ frame: 1.75, dz: -0.5 }), to: pose({ frame: 1.55, dz: -0.35 }) },
  { id: 'offaxis', name: 'Lệch điểm tụ', from: pose({ vx: 0.5, vy: 0.18, dx: -0.2 }), to: pose({ vx: 0.38, vy: 0.12, dx: -0.12 }) },
  { id: 'wide-high', name: 'Toàn cảnh cao', from: pose({ high: 0.7, frame: 1.32, dy: 0.12 }), to: pose({ high: 0.7, frame: 1.2, dy: 0.08 }) },
  { id: 'offaxis-left', name: 'Lệch điểm tụ trái', from: pose({ vx: -0.48, vy: -0.12, dx: 0.2 }), to: pose({ vx: -0.36, vy: -0.08, dx: 0.12 }) },
];

/** Quieter moves, picked inside a section. */
export const DRIFT_SHOTS: readonly Treatment[] = [
  { id: 'push-in', name: 'Đẩy máy vào', from: pose({ frame: 1 }), to: pose({ frame: 0.68, dz: 0.2 }) },
  { id: 'pull-out', name: 'Kéo máy ra', from: pose({ frame: 0.8 }), to: pose({ frame: 1.18 }) },
  { id: 'truck-right', name: 'Trượt ngang phải', from: pose({ dx: -0.32, vx: -0.06 }), to: pose({ dx: 0.32, vx: 0.06 }) },
  { id: 'truck-left', name: 'Trượt ngang trái', from: pose({ dx: 0.32, vx: 0.06 }), to: pose({ dx: -0.32, vx: -0.06 }) },
  { id: 'crane-up', name: 'Cần cẩu lên', from: pose({ dy: -0.15, vy: -0.1 }), to: pose({ dy: 0.25, vy: 0.2 }) },
  { id: 'level', name: 'Chính diện', from: pose({ frame: 0.95 }), to: pose({ frame: 0.9 }) },
];

/** Beats per phrase when a section is longer than one: a 4-bar phrase. */
export const PHRASE_BEATS = 16;
/** Beats a move takes into the next phrase's shot, arriving on its downbeat. */
const MOVE_BEATS = 4;
/** A section change moves in this many beats: a faster, harder swing into the new look. */
const SECTION_MOVE_BEATS = 2;
/** Without song sections (the user's own file), a "section" is this many beats. */
const DEFAULT_SECTION_BEATS = 32;
/** Share of each treatment the soft mode keeps. */
const SOFT_AMOUNT = 0.55;

export interface DirectorSection {
  readonly start: number;
  readonly end: number;
}

export interface DirectorShot {
  readonly pose: DirectorPose;
  /** The treatment holding the frame now (the one being moved to during a move). */
  readonly treatment: Treatment;
}

interface Segment {
  readonly start: number;
  readonly end: number;
  readonly sectionStart: boolean;
  /** Running count of section-start (or drift) segments before this one, for the pickers. */
  readonly rank: number;
}

/** Splits one loop into shots: every section start, then every phrase inside the section. */
function segments(sections: readonly DirectorSection[], loop: number): Segment[] {
  const secs = sections.length ? sections : [{ start: 0, end: loop }];
  const out: Segment[] = [];
  let bigs = 0;
  let drifts = 0;
  for (const s of secs) {
    for (let start = s.start; start < s.end; start += PHRASE_BEATS) {
      const sectionStart = start === s.start;
      out.push({ start, end: Math.min(s.end, start + PHRASE_BEATS), sectionStart, rank: sectionStart ? bigs++ : drifts++ });
    }
  }
  return out;
}

/** Small integer hash, so each loop of the song shuffles its shots differently but repeatably. */
function hash(n: number): number {
  let h = (n | 0) ^ 0x9e3779b9;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/** Seeded shuffle of 0..n-1: a permutation, so neighbouring picks in one loop never repeat. */
function order(n: number, seed: number): number[] {
  const idx = Array.from({ length: n }, (_, i) => i);
  let s = hash(seed);
  for (let i = n - 1; i > 0; i--) {
    s = hash(s + i);
    const j = s % (i + 1);
    [idx[i], idx[j]] = [idx[j], idx[i]];
  }
  return idx;
}

function pick(seg: Segment, loopIndex: number): Treatment {
  const pool = seg.sectionStart ? BIG_SHOTS : DRIFT_SHOTS;
  const round = Math.floor(seg.rank / pool.length);
  const seed = loopIndex * 7919 + round * 104729 + (seg.sectionStart ? 1 : 2);
  return pool[order(pool.length, seed)[seg.rank % pool.length]];
}

/** Ease in and out (smootherstep): no jolt at either end of a move. */
const ease = (t: number): number => {
  const k = Math.min(1, Math.max(0, t));
  return k * k * k * (k * (6 * k - 15) + 10);
};

export function mixPose(a: DirectorPose, b: DirectorPose, t: number): DirectorPose {
  const m = (x: number, y: number): number => x + (y - x) * t;
  return {
    dx: m(a.dx, b.dx),
    dy: m(a.dy, b.dy),
    dz: m(a.dz, b.dz),
    // Frame size blends in log space so a zoom moves evenly.
    frame: Math.exp(m(Math.log(a.frame), Math.log(b.frame))),
    vx: m(a.vx, b.vx),
    vy: m(a.vy, b.vy),
    high: m(a.high, b.high),
  };
}

/** The pose scaled toward neutral (soft mode). */
export function scalePose(p: DirectorPose, amount: number): DirectorPose {
  return amount === 1 ? p : mixPose(NEUTRAL_POSE, p, amount);
}

/**
 * The director's camera at beat `b`. Each shot drifts from its `from` to its `to` pose over its
 * phrase; the last beats of a phrase move into the next shot, arriving exactly on its downbeat.
 */
export function directorAt(
  b: number,
  mode: DirectorMode,
  sections: readonly DirectorSection[] | null,
  loopBeats = DEFAULT_SECTION_BEATS * 4,
): DirectorShot {
  const loop = loopBeats > 0 ? loopBeats : DEFAULT_SECTION_BEATS * 4;
  const secs =
    sections && sections.length
      ? sections
      : Array.from({ length: Math.ceil(loop / DEFAULT_SECTION_BEATS) }, (_, i) => ({
          start: i * DEFAULT_SECTION_BEATS,
          end: Math.min(loop, (i + 1) * DEFAULT_SECTION_BEATS),
        }));
  const segs = segments(secs, loop);
  const beat = Number.isFinite(b) ? Math.max(0, b) : 0;
  const loopIndex = Math.floor(beat / loop);
  const local = beat - loopIndex * loop;
  const i = Math.max(0, segs.findIndex((s) => local >= s.start && local < s.end));
  const seg = segs[i];
  const now = pick(seg, loopIndex);
  const nextSeg = i + 1 < segs.length ? segs[i + 1] : segs[0];
  const next = pick(nextSeg, i + 1 < segs.length ? loopIndex : loopIndex + 1);

  const len = seg.end - seg.start;
  const drift = mixPose(now.from, now.to, ease((local - seg.start) / len));
  const moveBeats = Math.min(len / 2, nextSeg.sectionStart ? SECTION_MOVE_BEATS : MOVE_BEATS);
  const into = (local - (seg.end - moveBeats)) / moveBeats;
  const raw = into > 0 ? mixPose(drift, next.from, ease(into)) : drift;
  if (mode === 'off') return { pose: NEUTRAL_POSE, treatment: now };
  return { pose: scalePose(raw, mode === 'soft' ? SOFT_AMOUNT : 1), treatment: into > 0.5 ? next : now };
}

/** How much the top view lifts a scene that has none: a steeper look down and a wider frame. */
const NO_HIGH_VY = 0.32;
const NO_HIGH_FRAME = 0.18;

/**
 * The user's placement with the director's move on top, clamped to the slider ranges. `scale` is
 * the half height (metres) of the frame the move applies to. A scene without a top view gets the
 * `high` part as a steeper tilt and a wider frame instead.
 *
 * The bottom edge of the window never drops below where the user's placement puts it: the set is
 * cut at the aim plane, so a wide frame or a low move would otherwise show the void under the
 * floor as a black band. A widening frame grows upward instead.
 */
export function directedAdjust(base: CameraAdjust, p: DirectorPose, scale: number, hasHigh: boolean): CameraAdjust {
  const extraVy = hasHigh ? 0 : p.high * NO_HIGH_VY;
  const extraFrame = hasHigh ? 1 : 1 + p.high * NO_HIGH_FRAME;
  const moved = sanitizeAdjust({
    x: base.x + p.dx * scale,
    y: base.y + p.dy * scale,
    z: base.z + p.dz * scale,
    frame: base.frame * p.frame * extraFrame,
    vx: base.vx + p.vx,
    vy: base.vy + p.vy + extraVy,
  });
  const floorY = base.y + scale * (moved.frame - base.frame);
  if (moved.y >= floorY) return moved;
  // Out of room to lift: widen only as far as the lift allows.
  const yMax = ADJUST_LIMITS.y[1];
  const frame = floorY <= yMax ? moved.frame : base.frame + (yMax - base.y) / scale;
  return sanitizeAdjust({ ...moved, frame, y: Math.min(floorY, yMax) });
}
