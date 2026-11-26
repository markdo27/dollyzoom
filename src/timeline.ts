// Beat clock: when the swing moves, which shot it uses and when the palette changes.
import { clamp01, easeInOut } from './camera-math';

export interface SwingState {
  /** Whole beats elapsed. */
  readonly beat: number;
  /** 0..1 inside the current beat. */
  readonly phase: number;
  /** Eased camera mix, 0 = flat, 1 = wide. */
  readonly mix: number;
  /** Which wide shot is in play (counts each visit to the wide view). */
  readonly shotIndex: number;
}

export interface SwingOptions {
  readonly bpm: number;
  /** Fraction of each beat spent moving; the rest holds still. */
  readonly moveFraction: number;
  readonly easePower: number;
}

export const MIN_BPM = 30;
export const MAX_BPM = 240;

export function beatLength(bpm: number): number {
  return 60 / Math.min(MAX_BPM, Math.max(MIN_BPM, bpm));
}

/**
 * Every beat toggles between flat and wide: even beats travel flat -> wide, odd beats wide -> flat.
 * The move happens at the start of the beat and holds for the remainder.
 */
export function swingAt(timeSec: number, opts: SwingOptions): SwingState {
  const len = beatLength(opts.bpm);
  const t = Math.max(0, timeSec);
  const beat = Math.floor(t / len);
  const phase = t / len - beat;
  const move = Math.min(1, Math.max(0.05, opts.moveFraction));
  const eased = easeInOut(clamp01(phase / move), opts.easePower);
  const goingWide = beat % 2 === 0;
  const mix = goingWide ? eased : 1 - eased;
  return { beat, phase, mix, shotIndex: Math.floor(beat / 2) };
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
