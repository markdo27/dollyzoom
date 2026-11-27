// Render scale governor. On "auto" it watches frame times and drops the internal resolution a step
// when the device keeps missing frames, then climbs back once it has headroom again. Recording
// always renders at full size so exported video never loses sharpness.
import type { Quality } from './settings';

/** Render scales the governor walks through, sharpest first. */
export const SCALE_STEPS: readonly number[] = [1, 0.8, 0.66, 0.5];
const LOW_SCALE = 0.66;
/** Frame time above which a frame counts as slow (about 45 fps). */
const SLOW_MS = 22;
/** Frame time under which a frame has headroom (about 55 fps). */
const FAST_MS = 18;
const SLOW_HOLD_MS = 1500;
const FAST_HOLD_MS = 5000;
/** A hitch this long (tab switch, GC pause) is ignored rather than averaged in. */
const IGNORE_MS = 250;
const EMA = 0.08;
/** A scale that just proved too heavy is not retried for this long, so it cannot flap. */
const RETRY_MS = 30000;

export interface Governor {
  /** Feeds one frame interval; returns true when the scale changed. */
  tick(dtMs: number): boolean;
  readonly scale: number;
  /** Smoothed frame time in milliseconds. */
  readonly frameMs: number;
  setMode(mode: Quality): void;
  setRecording(on: boolean): void;
  /** True while a clip records: the canvas must keep the exact output size. */
  readonly recording: boolean;
}

export function createGovernor(mode: Quality = 'auto'): Governor {
  let current = mode;
  let recording = false;
  let step = 0;
  let ema = 16.7;
  let slowFor = 0;
  let fastFor = 0;
  let clock = 0;
  const failedAt = SCALE_STEPS.map(() => -Infinity);
  const scale = (): number => {
    if (recording || current === 'high') return 1;
    if (current === 'low') return LOW_SCALE;
    return SCALE_STEPS[step];
  };

  return {
    tick(dtMs) {
      if (!Number.isFinite(dtMs) || dtMs <= 0 || dtMs > IGNORE_MS) return false;
      ema += (dtMs - ema) * EMA;
      clock += dtMs;
      if (current !== 'auto' || recording) return false;
      if (ema > SLOW_MS) {
        slowFor += dtMs;
        fastFor = 0;
      } else if (ema < FAST_MS) {
        fastFor += dtMs;
        slowFor = 0;
      } else {
        slowFor = fastFor = 0;
      }
      if (slowFor > SLOW_HOLD_MS && step < SCALE_STEPS.length - 1) {
        failedAt[step] = clock;
        step++;
        slowFor = 0;
        return true;
      }
      if (fastFor > FAST_HOLD_MS && step > 0 && clock - failedAt[step - 1] > RETRY_MS) {
        step--;
        fastFor = 0;
        return true;
      }
      return false;
    },
    get scale() {
      return scale();
    },
    get frameMs() {
      return ema;
    },
    setMode(mode) {
      current = mode;
      slowFor = fastFor = 0;
    },
    setRecording(on) {
      recording = on;
    },
    get recording() {
      return recording;
    },
  };
}
