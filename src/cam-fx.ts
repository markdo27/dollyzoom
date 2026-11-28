// Eye-candy camera moves, fired one at a time at the end of a phrase so each lands on the next
// downbeat: whip pan, crash zoom, speed ramp with step-printing, snorricam, freeze frame with echo
// print. Pure maths: src/main.ts turns a CamFxFrame into camera, clock and post changes.
import type { CameraPose } from './camera-math';

export type CamFxId = 'whip' | 'crash' | 'ramp' | 'snorri' | 'freeze';
export const CAM_FX_IDS: readonly CamFxId[] = ['whip', 'crash', 'ramp', 'snorri', 'freeze'];
export const CAM_FX_LABELS: Readonly<Record<CamFxId, string>> = {
  whip: 'Whip pan',
  crash: 'Crash zoom',
  ramp: 'Speed ramp + step-print',
  snorri: 'Snorricam',
  freeze: 'Freeze frame + echo',
};
/** Bars between two moves. */
export const CAM_FX_EVERY: readonly number[] = [1, 2, 4, 8];
export const BEATS_PER_BAR = 4;

/** How long each move runs, in beats, ending on the downbeat. */
export const CAM_FX_BEATS: Readonly<Record<CamFxId, number>> = { whip: 1, crash: 1, ramp: 4, snorri: 8, freeze: 2 };

/**
 * Whip: how far the camera swings out each way before the hidden cut, in frame widths, so a long
 * lens and a wide one both pan the same share of the picture.
 */
export const WHIP_PAN = 0.55;
/** Never turn further than this, so a wide lens does not swing off the set into the void. */
export const PAN_MAX_YAW = (32 * Math.PI) / 180;
/** Whip: peak sideways smear, as a share of the frame width. */
export const WHIP_BLUR = 0.09;
/** Crash: the zoom it snaps to, the share of the beat the snap takes, and its radial smear. */
export const CRASH_ZOOM = 1.85;
export const CRASH_SNAP = 0.16;
export const CRASH_BLUR = 0.07;
const CRASH_CREEP = 0.05;
const CRASH_SHAKE = (0.9 * Math.PI) / 180;
/** Ramp: 0..1 depth of the slow-motion dip (middle speed = 1 - 2k), the step-print rate, its smear. */
export const RAMP_DEPTH = 0.45;
export const RAMP_FPS = 8;
const RAMP_SMEAR = 0.7;
/** Snorricam: sway each way per step, and the bob, as a share of the frame half height. */
export const SNORRI_ROLL = (6.5 * Math.PI) / 180;
const SNORRI_BOB = 0.05;
/** Freeze: share of the window held still, the slow push while held, and the echo after. */
export const FREEZE_HOLD = 0.6;
const FREEZE_PUSH = 0.07;
const FREEZE_FPS = 6;
const FREEZE_SMEAR = 0.88;

export interface CamFxFrame {
  readonly id: CamFxId | null;
  /** 0..1 through the move. */
  readonly progress: number;
  /** Added camera turn about +y, in frame widths (see panYaw). */
  readonly pan: number;
  /** Added camera roll, radians. */
  readonly roll: number;
  /** Lens crop factor (1 = none). */
  readonly zoom: number;
  /** 0..1 share of the zoom crop pulled toward the dancer instead of the frame centre. */
  readonly zoomPull: number;
  /** 0..1 weight of the snorricam lock on the dancer. */
  readonly follow: number;
  /** Snorricam bob, as a share of the frame half height. */
  readonly bob: number;
  /** When set, the whole picture shows this beat (freeze frame). */
  readonly hold: number | null;
  /** Added to the picture clock, beats (speed ramp). */
  readonly warp: number;
  /** Step-print rate for the set and dancers, frames per second (0 = smooth). */
  readonly stepFps: number;
  /** 0..1 frame smear (echo print). */
  readonly smear: number;
  /** Sideways smear, share of the frame width. */
  readonly blurX: number;
  /** Radial (zoom) smear, share of the frame. */
  readonly blurRadial: number;
}

export const NO_CAM_FX: CamFxFrame = {
  id: null,
  progress: 0,
  pan: 0,
  roll: 0,
  zoom: 1,
  zoomPull: 0,
  follow: 0,
  bob: 0,
  hold: null,
  warp: 0,
  stepFps: 0,
  smear: 0,
  blurX: 0,
  blurRadial: 0,
};

export interface CamFxOptions {
  /** Moves that take turns, in this order. */
  readonly enabled: readonly CamFxId[];
  /** Bars between moves. */
  readonly everyBars: number;
}

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const smooth = (v: number): number => {
  const x = clamp01(v);
  return x * x * (3 - 2 * x);
};

/** Which move owns phrase `k`, and the direction it swings (alternates every other turn). */
function moveFor(k: number, enabled: readonly CamFxId[]): { id: CamFxId; side: number } {
  const n = enabled.length;
  const i = ((k % n) + n) % n;
  return { id: enabled[i] as CamFxId, side: Math.floor(k / n) % 2 === 0 ? 1 : -1 };
}

/** The move playing at beat `b`, or NO_CAM_FX between moves. */
export function camFxAt(b: number, opts: CamFxOptions): CamFxFrame {
  if (!Number.isFinite(b) || b < 0 || opts.enabled.length === 0) return NO_CAM_FX;
  const period = Math.max(1, Math.round(opts.everyBars)) * BEATS_PER_BAR;
  const k = Math.floor(b / period);
  const { id, side } = moveFor(k, opts.enabled);
  const len = Math.min(CAM_FX_BEATS[id], period);
  const end = (k + 1) * period;
  const start = end - len;
  // A move never spans the loop start, so the loop always opens on the plain shot.
  if (b < start || start <= 0) return NO_CAM_FX;
  const u = (b - start) / len;
  return MOVES[id](u, { side, start, len });
}

interface Window {
  readonly side: number;
  readonly start: number;
  readonly len: number;
}

const MOVES: Readonly<Record<CamFxId, (u: number, w: Window) => CamFxFrame>> = {
  whip: whipAt,
  crash: crashAt,
  ramp: rampAt,
  snorri: snorriAt,
  freeze: freezeAt,
};

/**
 * Whip pan: speeds out to one side, cuts behind the smear and comes in from the other side,
 * settling exactly on the downbeat.
 */
export function whipAt(u: number, w: Window): CamFxFrame {
  const half = u < 0.5;
  const v = half ? u / 0.5 : (u - 0.5) / 0.5;
  // Ease in (cubic) on the way out, ease out on the way in: fastest at the hidden cut.
  const swing = half ? v * v * v : 1 - (1 - v) ** 3;
  const pan = half ? w.side * WHIP_PAN * swing : -w.side * WHIP_PAN * (1 - swing);
  const speed = half ? 3 * v * v : 3 * (1 - v) ** 2;
  return { ...NO_CAM_FX, id: 'whip', progress: u, pan, blurX: (WHIP_BLUR * speed) / 3, smear: 0.35 * (speed / 3) };
}

/** Crash zoom: snaps in toward the dancer, creeps and shakes, and cuts back out on the downbeat. */
export function crashAt(u: number, w: Window): CamFxFrame {
  const snap = clamp01(u / CRASH_SNAP);
  const inZoom = 1 - (1 - snap) ** 3;
  const after = Math.max(0, u - CRASH_SNAP) / (1 - CRASH_SNAP);
  const zoom = 1 + (CRASH_ZOOM - 1) * inZoom + CRASH_CREEP * after;
  const shake = u > CRASH_SNAP ? CRASH_SHAKE * Math.exp(-6 * after) * Math.sin(after * Math.PI * 14) : 0;
  const rate = u < CRASH_SNAP ? 3 * (1 - snap) ** 2 : 0;
  return {
    ...NO_CAM_FX,
    id: 'crash',
    progress: u,
    zoom,
    zoomPull: inZoom,
    roll: shake * w.side,
    blurRadial: (CRASH_BLUR * rate) / 3,
  };
}

/**
 * Speed ramp: the picture clock runs fast, dips into slow motion and races back, landing on the
 * real clock at both ends (speed 1 at the edges). The set step-prints while it runs.
 */
export function rampAt(u: number, w: Window): CamFxFrame {
  const k = RAMP_DEPTH;
  const twoPi = 2 * Math.PI;
  const offset = -k * (Math.sin(2 * twoPi * u) / (2 * twoPi) - Math.sin(twoPi * u) / twoPi);
  const env = Math.sin(Math.PI * clamp01(u));
  return { ...NO_CAM_FX, id: 'ramp', progress: u, warp: w.len * offset, stepFps: RAMP_FPS, smear: RAMP_SMEAR * env };
}

/** Picture speed of the ramp at `u`, as a multiple of real time (derivative of rampAt's clock). */
export function rampSpeed(u: number): number {
  const twoPi = 2 * Math.PI;
  return 1 - RAMP_DEPTH * (Math.cos(2 * twoPi * u) - Math.cos(twoPi * u));
}

/**
 * Snorricam: the frame locks on the dancer, who stays put while the world sways one way per step
 * and bobs with it. Eases in and out over one beat.
 */
export function snorriAt(u: number, w: Window): CamFxFrame {
  const at = u * w.len;
  const env = smooth(at) * smooth(w.len - at);
  const beat = w.start + at;
  const sway = Math.sin(Math.PI * beat);
  return {
    ...NO_CAM_FX,
    id: 'snorri',
    progress: u,
    follow: env,
    roll: env * SNORRI_ROLL * sway * w.side,
    bob: env * SNORRI_BOB * Math.abs(sway),
  };
}

/**
 * Freeze frame: the picture stops on the window's first beat and slowly pushes in, then lets go
 * with an echo print (step-printed frames smeared together) that lands on the downbeat.
 */
export function freezeAt(u: number, w: Window): CamFxFrame {
  if (u < FREEZE_HOLD) {
    const held = u / FREEZE_HOLD;
    return { ...NO_CAM_FX, id: 'freeze', progress: u, hold: w.start, zoom: 1 + FREEZE_PUSH * smooth(held) };
  }
  const after = (u - FREEZE_HOLD) / (1 - FREEZE_HOLD);
  return {
    ...NO_CAM_FX,
    id: 'freeze',
    progress: u,
    zoom: 1 + FREEZE_PUSH * (1 - smooth(after)),
    stepFps: FREEZE_FPS,
    smear: FREEZE_SMEAR * (1 - after * after),
  };
}

/**
 * Crops the frustum by `factor` (> 1 zooms in) like zoomFrustum, with the crop centre pulled
 * toward `focus` (near-plane x, y) by `pull`, so a crash zoom lands on the dancer.
 */
export function zoomFrustumToward(
  f: CameraPose['frustum'],
  factor: number,
  focus: readonly [number, number] | null,
  pull: number,
): CameraPose['frustum'] {
  const k = factor > 0 && Number.isFinite(factor) ? 1 / factor : 1;
  const cx = (f.left + f.right) / 2;
  const cy = (f.bottom + f.top) / 2;
  // A focus off the frame (the dancer is out of shot) falls back to a centre crop.
  const inFrame =
    focus !== null &&
    Number.isFinite(focus[0]) &&
    Number.isFinite(focus[1]) &&
    focus[0] >= f.left &&
    focus[0] <= f.right &&
    focus[1] >= f.bottom &&
    focus[1] <= f.top;
  const p = inFrame ? clamp01(pull) : 0;
  // Never pull the crop past the original edges: the subject can sit near a side.
  const hx = ((f.right - f.left) / 2) * k;
  const hy = ((f.top - f.bottom) / 2) * k;
  const nx = inFrame ? cx + (focus[0] - cx) * p : cx;
  const ny = inFrame ? cy + (focus[1] - cy) * p : cy;
  const x = Math.min(f.right - hx, Math.max(f.left + hx, nx));
  const y = Math.min(f.top - hy, Math.max(f.bottom + hy, ny));
  return { left: x - hx, right: x + hx, bottom: y - hy, top: y + hy };
}

/** Where a world point lands on the near plane of an un-turned camera (it faces -z), or null behind it. */
export function nearPlanePoint(
  point: readonly [number, number, number],
  eye: readonly [number, number, number],
  near: number,
): [number, number] | null {
  const depth = eye[2] - point[2];
  if (!(depth > near)) return null;
  return [((point[0] - eye[0]) * near) / depth, ((point[1] - eye[1]) * near) / depth];
}

/** Turns a pan in frame widths into a yaw for a frustum (near-plane half width over near). */
export function panYaw(pan: number, frustum: CameraPose['frustum'], near: number): number {
  if (!Number.isFinite(pan) || pan === 0 || !(near > 0)) return 0;
  const hfov = 2 * Math.atan((frustum.right - frustum.left) / 2 / near);
  return Math.max(-PAN_MAX_YAW, Math.min(PAN_MAX_YAW, pan * hfov));
}
