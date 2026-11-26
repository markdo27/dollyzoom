// Beat clock: where the camera is on each beat, and when the palette changes.
import { clamp01, easeInOut, type Shot } from './camera-math';

export interface SwingState {
  /** Whole beats elapsed. */
  readonly beat: number;
  /** 0..1 inside the current beat. */
  readonly phase: number;
  /** Eased camera mix, 0 = flat, 1 = wide. */
  readonly mix: number;
  /** Vanishing point in play. */
  readonly shot: Shot;
}

export interface SwingOptions {
  readonly bpm: number;
  /** Fraction of each beat spent moving; the rest holds still. */
  readonly moveFraction: number;
  readonly easePower: number;
  /** Wide views of the scene; the first is the straight-on one. */
  readonly shots: readonly Shot[];
  /** Visit every shot (true) or only swing flat <-> straight-on (false). */
  readonly varied: boolean;
}

export const MIN_BPM = 30;
export const MAX_BPM = 240;
/** Flat view in a pattern. */
export const FLAT = -1;
/** How far the vanishing point creeps outward while a wide view holds (fraction of its offset). */
const HOLD_DRIFT = 0.08;
const CENTRE: Shot = { vx: 0, vy: 0 };

export function beatLength(bpm: number): number {
  return 60 / Math.min(MAX_BPM, Math.max(MIN_BPM, bpm));
}

/**
 * Which view each beat lands on, one entry per beat, looping. Shaped after the reference clip:
 * flat, straight on, flat, straight on, then the other wide views back to back, then flat.
 */
export function swingPattern(shotCount: number, varied: boolean): readonly number[] {
  if (!varied || shotCount <= 1) return [0, FLAT];
  const others = Array.from({ length: shotCount - 1 }, (_, i) => i + 1);
  return [0, FLAT, 0, ...others, FLAT];
}

const viewMix = (v: number): number => (v === FLAT ? 0 : 1);

function viewShot(v: number, shots: readonly Shot[], drift: number): Shot {
  const s = v === FLAT ? CENTRE : (shots[v] ?? shots[0] ?? CENTRE);
  const k = 1 + HOLD_DRIFT * clamp01(drift);
  return { vx: s.vx * k, vy: s.vy * k };
}

/**
 * Each beat moves from the previous beat's view to this beat's view in the first `moveFraction`
 * of the beat, then holds. Wide to wide keeps the lens wide and only slides the vanishing point.
 */
export function swingAt(timeSec: number, opts: SwingOptions): SwingState {
  const len = beatLength(opts.bpm);
  const t = Math.max(0, timeSec);
  const beat = Math.floor(t / len);
  const phase = t / len - beat;
  const move = Math.min(1, Math.max(0.05, opts.moveFraction));
  const e = easeInOut(clamp01(phase / move), opts.easePower);
  const pattern = swingPattern(opts.shots.length, opts.varied);
  const n = pattern.length;
  // Beat 0 starts from the last entry, so time 0 opens flat.
  const from = pattern[(beat + n - 1) % n];
  const to = pattern[beat % n];
  const mix = viewMix(from) + (viewMix(to) - viewMix(from)) * e;
  const held = clamp01((phase - move) / Math.max(1e-6, 1 - move));
  let shot: Shot;
  if (from === FLAT) shot = viewShot(to, opts.shots, held);
  else if (to === FLAT) shot = viewShot(from, opts.shots, 1);
  else {
    const a = viewShot(from, opts.shots, 1);
    const b = viewShot(to, opts.shots, held);
    shot = { vx: a.vx + (b.vx - a.vx) * e, vy: a.vy + (b.vy - a.vy) * e };
  }
  return { beat, phase, mix, shot };
}

/** Vertigo: one slow, smooth push and pull over `cycleBeats`, never fully flat or fully wide. */
export function vertigoAt(timeSec: number, bpm: number, cycleBeats: number): { beat: number; mix: number } {
  const beats = Math.max(0, timeSec) / beatLength(bpm);
  const u = beats / Math.max(1, cycleBeats);
  return { beat: Math.floor(beats), mix: 0.5 - 0.5 * Math.cos(2 * Math.PI * u) };
}

export interface PaletteSchedule {
  /** Change palette every this many beats; 0 = never. */
  readonly everyBeats: number;
  /** Crossfade length in beats. */
  readonly fadeBeats: number;
  readonly count: number;
  /** Palette chosen by hand; the cycle starts from it. */
  readonly start: number;
}

export interface PaletteBlend {
  readonly from: number;
  readonly to: number;
  readonly t: number;
}

export function paletteAt(beats: number, s: PaletteSchedule): PaletteBlend {
  const n = Math.max(1, s.count);
  const start = ((s.start % n) + n) % n;
  if (s.everyBeats <= 0 || n === 1) return { from: start, to: start, t: 0 };
  const b = Math.max(0, beats);
  const step = Math.floor(b / s.everyBeats);
  const into = b - step * s.everyBeats;
  const from = (start + step) % n;
  const fade = Math.min(s.everyBeats, Math.max(0, s.fadeBeats));
  // The fade runs in the last `fade` beats before the switch, so the new palette lands on the beat.
  const fadeStart = s.everyBeats - fade;
  if (fade === 0 || into < fadeStart) return { from, to: from, t: 0 };
  return { from, to: (from + 1) % n, t: clamp01((into - fadeStart) / fade) };
}

/** Average of tap intervals in seconds -> BPM, ignoring taps older than a 2 s gap. */
export function bpmFromTaps(times: readonly number[]): number | null {
  const recent: number[] = [];
  for (let i = times.length - 1; i >= 0; i--) {
    const next = recent.length ? recent[0] : null;
    if (next !== null && next - times[i] > 2) break;
    recent.unshift(times[i]);
  }
  if (recent.length < 2) return null;
  const span = recent[recent.length - 1] - recent[0];
  const bpm = (60 * (recent.length - 1)) / span;
  return Math.round(Math.min(MAX_BPM, Math.max(MIN_BPM, bpm)));
}

/** Frame rate of the stop-motion look used with the tilt-shift miniature. */
export const STOP_MOTION_FPS = 12;

/**
 * Beat clock held on whole frames of a slower film rate, so whatever reads it moves in steps like
 * stop-motion while the camera and the music keep the smooth clock. Bad input passes through.
 */
export function stepBeats(beats: number, bpm: number, fps: number): number {
  if (!Number.isFinite(beats) || !(bpm > 0) || !(fps > 0)) return beats;
  const sec = (beats * 60) / bpm;
  // A hair of slack so a beat that lands exactly on a frame is not dropped to the one before.
  const held = Math.floor(sec * fps + 1e-9) / fps;
  return (held * bpm) / 60;
}

export interface TrainTrip {
  readonly tripBeats: number;
  readonly farZ: number;
  readonly stopZ: number;
  readonly goneZ: number;
}

/** Nose position of the train: rolls in and slows, waits at the platform, then pulls out past the camera. */
export function trainZAt(beats: number, trip: TrainTrip): number {
  const len = Math.max(1, trip.tripBeats);
  const u = (Math.max(0, beats) % len) / len;
  const ARRIVE = 0.45;
  const LEAVE = 0.7;
  if (u < ARRIVE) {
    const k = u / ARRIVE;
    const easeOut = 1 - (1 - k) * (1 - k) * (1 - k);
    return trip.farZ + (trip.stopZ - trip.farZ) * easeOut;
  }
  if (u < LEAVE) return trip.stopZ;
  const k = (u - LEAVE) / (1 - LEAVE);
  return trip.stopZ + (trip.goneZ - trip.stopZ) * k * k * k;
}
