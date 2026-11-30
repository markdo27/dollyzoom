// Render scale governor, powered by shared ui-kit/d4r-quality.js.
// On "auto" it watches frame times and drops the internal resolution a step when slow, then climbs
// back once it has headroom again. Recording always renders at full size so clips stay sharp.
import './vendor/d4r-quality.js';
import type { Quality } from './settings';

function api() {
  if (!globalThis.D4RQuality) throw new Error('D4RQuality module not loaded.');
  return globalThis.D4RQuality;
}

/** Render scales the governor walks through, sharpest first. */
export const SCALE_STEPS: readonly number[] = api().SCALE_STEPS;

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
  return api().createGovernor(mode);
}
