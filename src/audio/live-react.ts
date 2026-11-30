// The room as the camera's ear: turns the shared ear's live band readings (mic) into the same
// kick / snare / drop sample the song analysis gives, so the camera moves the same way to both.
import type { ReactSample } from './react-analysis';

export type LiveBand = 'BASS' | 'MID' | 'HIGH';

/** One frame of the live ear (window.D4RAudio), all 0..1. */
export interface LiveReading {
  readonly level: Readonly<Record<LiveBand, number>>;
  readonly env: Readonly<Record<LiveBand, number>>;
  readonly onset: Readonly<Record<LiveBand, boolean>>;
}

/** Loudness under this reads as a quiet break. */
const QUIET = 0.18;
/** The slow loudness follows over about this many seconds. */
const SLOW_TAU = 4;
/** The fast loudness follows over about this many seconds. */
const FAST_TAU = 0.25;
/** A drop: the room jumps to this many times its slow loudness... */
const DROP_RISE = 1.8;
/** ...and at least this loud, on a kick. */
const DROP_FLOOR = 0.3;
/** Drops ring out over this many seconds (same feel as the song analysis). */
const DROP_TAU = 0.9;
/** Two drops at least this far apart, seconds. */
const DROP_GAP = 6;

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));

export interface LiveReact {
  /** The sample for this frame. `now` is in seconds and must not go backwards. */
  step(r: LiveReading, now: number): ReactSample;
  reset(): void;
}

export function createLiveReact(): LiveReact {
  let last: number | null = null;
  let slow = 0;
  let fast = 0;
  let side = 1;
  let dropAt = -Infinity;

  return {
    step(r, now) {
      const first = last === null;
      const dt = first ? 0 : Math.max(0, Math.min(0.25, now - last!));
      last = now;
      const loud = (r.level.BASS + r.level.MID + r.level.HIGH) / 3;
      fast += (loud - fast) * (1 - Math.exp(-dt / FAST_TAU));
      // The slow line starts where the room is, so the first loud frame is not a "drop".
      slow = first ? loud : slow + (loud - slow) * (1 - Math.exp(-dt / SLOW_TAU));
      if (r.onset.MID || r.onset.HIGH) side = -side;
      const surge = fast > Math.max(DROP_FLOOR, slow * DROP_RISE);
      if (r.onset.BASS && surge && now - dropAt > DROP_GAP) dropAt = now;
      const sinceDrop = now - dropAt;
      const ringing = Number.isFinite(sinceDrop) && sinceDrop >= 0;
      return {
        kick: clamp01(r.env.BASS),
        snare: clamp01(Math.max(r.env.MID, r.env.HIGH * 0.8)),
        snareSide: side,
        drop: ringing ? Math.exp(-sinceDrop / DROP_TAU) : 0,
        sinceDrop: ringing ? sinceDrop : Infinity,
        calm: clamp01(1 - fast / QUIET),
      };
    },
    reset() {
      last = null;
      slow = 0;
      fast = 0;
      side = 1;
      dropAt = -Infinity;
    },
  };
}

/** Heard tempo must sit this far from the current one before the clock follows it. */
const FOLLOW_MIN_DIFF = 2;

/**
 * The tempo the clock should take from the room, or null to keep the current one. Folds a heard
 * tempo that reads double or half time back toward the current one, so a busy hi-hat cannot
 * double the dance.
 */
export function followTempo(current: number, heard: number, min: number, max: number): number | null {
  if (!Number.isFinite(heard) || heard <= 0) return null;
  let h = heard;
  while (h > current * 1.5 && h / 2 >= min) h /= 2;
  while (h < current / 1.5 && h * 2 <= max) h *= 2;
  const next = Math.round(Math.min(max, Math.max(min, h)));
  return Math.abs(next - current) >= FOLLOW_MIN_DIFF ? next : null;
}

/** Share of the gap to the nearest whole beat a kick pulls the clock in by. */
const PHASE_PULL = 0.35;
/** Kicks further than this from a whole beat (in beats) are off-beat and leave the clock alone. */
const PHASE_WINDOW = 0.3;

/** On a kick, pulls the beat clock toward the nearest whole beat so the dance lands on the room's kicks. */
export function pullToKick(beats: number, kick: boolean): number {
  if (!kick) return beats;
  const gap = Math.round(beats) - beats;
  return Math.abs(gap) > PHASE_WINDOW ? beats : beats + gap * PHASE_PULL;
}
