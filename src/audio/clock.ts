// Smooth, monotonic playback clock for driving the picture from audio time.
//
// AudioContext.currentTime (and getOutputTimestamp) advance in steps: one render quantum, or
// whatever the browser's audio thread last reported. Read once per animation frame, that gives a
// time that stutters by a few milliseconds frame to frame, which shows up as tiny jerks in a
// camera locked to the beat. This clock extrapolates the raw time with performance.now(), eases
// any drift back in with a time constant, jumps only when the error is large and never runs
// backwards.

export interface SmoothClockConfig {
  /** Errors larger than this (seconds, ahead of the output) jump instead of easing in. */
  readonly snap: number;
  /** Drift correction time constant, seconds. */
  readonly tau: number;
  /** How long a raw value that stopped changing may be extrapolated, seconds. */
  readonly maxHold: number;
}

export const DEFAULT_SMOOTH_CLOCK: SmoothClockConfig = { snap: 0.08, tau: 0.3, maxHold: 0.1 };

export interface SmoothClockState {
  /** Smoothed output time. */
  readonly out: number;
  /** performance time (seconds) of the last step. */
  readonly perf: number;
  /** Last raw time seen, and the performance time it first appeared at. */
  readonly raw: number;
  readonly rawPerf: number;
}

/**
 * One clock step: `raw` is the audio time now, `perf` the matching performance.now() in seconds.
 * Pure: returns a new state, the output is `state.out`.
 */
export function stepClock(
  prev: SmoothClockState | null,
  raw: number,
  perf: number,
  cfg: SmoothClockConfig = DEFAULT_SMOOTH_CLOCK,
): SmoothClockState {
  if (!Number.isFinite(raw) || !Number.isFinite(perf)) return prev ?? { out: 0, perf: 0, raw: 0, rawPerf: 0 };
  if (!prev) return { out: raw, perf, raw, rawPerf: perf };
  const dt = Math.max(0, perf - prev.perf);
  const rawPerf = raw !== prev.raw ? perf : prev.rawPerf;
  // Where the audio is now, extrapolated from when the raw value last moved (capped, so a stalled
  // context does not run away).
  const estimate = raw + Math.min(Math.max(0, perf - rawPerf), cfg.maxHold);
  const predicted = prev.out + dt;
  const err = estimate - predicted;
  const eased = predicted + err * (1 - Math.exp(-dt / Math.max(1e-6, cfg.tau)));
  // Never run more than half a snap ahead of the audio (a stalled or suspended context would
  // otherwise let the free-running prediction drift on).
  const next = err > cfg.snap ? estimate : Math.min(eased, estimate + cfg.snap / 2);
  return { out: Math.max(prev.out, next), perf, raw, rawPerf };
}

export interface SmoothClock {
  /** Feeds the raw audio time and returns the smoothed one. */
  sample(raw: number, perfSeconds: number): number;
  /** Forgets history (after a context restart); the next sample is taken as is. */
  reset(): void;
}

export function createSmoothClock(cfg: SmoothClockConfig = DEFAULT_SMOOTH_CLOCK): SmoothClock {
  let state: SmoothClockState | null = null;
  return {
    sample(raw, perfSeconds) {
      state = stepClock(state, raw, perfSeconds, cfg);
      return state.out;
    },
    reset() {
      state = null;
    },
  };
}
