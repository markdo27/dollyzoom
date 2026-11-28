// Lens tricks layered on top of the camera pose: a zoom punch on every beat and the zolly roll.
// Pure numbers, no three.js, so they stay testable.
import type { CameraPose } from './camera-math';

const DEG = Math.PI / 180;
/** How sharply the punch falls away after the beat; higher is snappier. */
const PUNCH_DECAY_POWER = 4;
export const MAX_PUNCH = 0.4;
export const MAX_ROLL_DEG = 90;

/**
 * Zoom factor for a punch-in that snaps on each beat and eases back out before the next one.
 * 1 means no zoom; `amount` 0.15 gives a 15% crop right on the beat.
 */
export function punchAt(beats: number, amount: number): number {
  if (!Number.isFinite(beats) || !(amount > 0)) return 1;
  const phase = beats - Math.floor(beats);
  const a = Math.min(MAX_PUNCH, amount);
  return 1 + a * (1 - phase) ** PUNCH_DECAY_POWER;
}

/** Slides the frustum by `sx`, `sy` of its own half width and height (a hand-held jolt); the eye stays put. */
export function shiftFrustum(f: CameraPose['frustum'], sx: number, sy: number): CameraPose['frustum'] {
  const dx = Number.isFinite(sx) ? (sx * (f.right - f.left)) / 2 : 0;
  const dy = Number.isFinite(sy) ? (sy * (f.top - f.bottom)) / 2 : 0;
  return { ...f, left: f.left + dx, right: f.right + dx, bottom: f.bottom + dy, top: f.top + dy };
}

/** Crops the frustum toward its own centre by `factor` (> 1 zooms in) without moving the eye. */
export function zoomFrustum(f: CameraPose['frustum'], factor: number): CameraPose['frustum'] {
  const k = factor > 0 && Number.isFinite(factor) ? 1 / factor : 1;
  const cx = (f.left + f.right) / 2;
  const cy = (f.bottom + f.top) / 2;
  return {
    left: cx + (f.left - cx) * k,
    right: cx + (f.right - cx) * k,
    bottom: cy + (f.bottom - cy) * k,
    top: cy + (f.top - cy) * k,
  };
}

/**
 * Zolly roll in radians: the camera turns about its own axis as it pushes in, from -max at the
 * tight end to +max at the wide end, so every vertigo cycle twists one way and back.
 */
export function rollAt(mix: number, maxDeg: number): number {
  if (!Number.isFinite(mix) || !(maxDeg > 0)) return 0;
  const m = Math.min(1, Math.max(0, mix));
  return Math.min(MAX_ROLL_DEG, maxDeg) * DEG * (2 * m - 1);
}

/** Half height of the sharp tilt-shift band, in screen units (-1..1 bottom to top). */
export const TILT_BAND = 0.12;
/** Blur radius at the frame edge at full strength, as a share of the frame height. */
export const TILT_MAX_BLUR = 0.02;

/**
 * Tilt-shift blur radius (share of frame height) at screen height `y`: zero inside the band
 * around the centre, easing up to the full radius at the top and bottom edges. The shader in
 * src/tilt-shift.ts uses the same curve.
 */
export function tiltBlurAt(y: number, amount: number): number {
  if (!Number.isFinite(y) || !(amount > 0)) return 0;
  const t = Math.min(1, Math.max(0, (Math.abs(y) - TILT_BAND) / (1 - TILT_BAND)));
  return Math.min(1, amount) * TILT_MAX_BLUR * t * t * (3 - 2 * t);
}

/** Brightest the noir ghost image gets, right on the beat. */
export const NOIR_MAX_ECHO = 0.45;
const ECHO_DECAY = 5;

/** Noir ghost: a second, slightly enlarged copy of the frame that flares on each beat and fades. */
export function noirEchoAt(beats: number, amount: number): number {
  if (!Number.isFinite(beats) || beats < 0 || !(amount > 0)) return 0;
  const into = beats - Math.floor(beats);
  return Math.min(1, amount) * NOIR_MAX_ECHO * Math.exp(-ECHO_DECAY * into);
}
