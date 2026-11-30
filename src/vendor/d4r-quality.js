// GENERATED from dead4rat-v3/ui-kit/d4r-quality.js (e67fb23f) - DO NOT EDIT BY HAND
/* DEAD4RAT Shared Quality Governor (ui-kit/d4r-quality.js)
 * Watches frame times on "auto", drops render scale cleanly when slow, climbs back once there is headroom,
 * and locks to full 100% scale while recording so exported video never loses sharpness.
 */
(function (root) {
  'use strict';
  if (!root || root.D4RQuality) return;

  const SCALE_STEPS = Object.freeze([1, 0.8, 0.66, 0.5]);
  const LOW_SCALE = 0.66;
  const SLOW_MS = 22;        // ~45 fps
  const FAST_MS = 18;        // ~55 fps
  const SLOW_HOLD_MS = 1500;
  const FAST_HOLD_MS = 5000;
  const IGNORE_MS = 250;     // ignore tab switches / GC pauses
  const EMA = 0.08;
  const RETRY_MS = 30000;    // cooldown before retrying a step that proved too heavy

  function createGovernor(mode, opts) {
    const o = opts || {};
    const steps = Array.isArray(o.steps) && o.steps.length > 0 ? o.steps : SCALE_STEPS;
    const lowScale = typeof o.lowScale === 'number' ? o.lowScale : LOW_SCALE;
    const medScale = typeof o.medScale === 'number' ? o.medScale : (steps[1] || 0.8);
    let current = mode || 'auto';
    let recording = false;
    let step = 0;
    let ema = 16.7;
    let slowFor = 0;
    let fastFor = 0;
    let clock = 0;
    const failedAt = steps.map(() => -Infinity);

    const scale = () => {
      if (recording || current === 'high') return steps[0];
      if (current === 'med') return medScale;
      if (current === 'low') return lowScale;
      return steps[step];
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
          slowFor = 0;
          fastFor = 0;
        }
        if (slowFor > SLOW_HOLD_MS && step < steps.length - 1) {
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
      get scale() { return scale(); },
      get step() { return step; },
      get frameMs() { return ema; },
      setMode(next) {
        current = next || 'auto';
        slowFor = 0;
        fastFor = 0;
      },
      setRecording(on) {
        recording = !!on;
      },
      get recording() { return recording; },
    };
  }

  root.D4RQuality = Object.freeze({
    SCALE_STEPS,
    createGovernor,
    version: '1.0.0',
  });
})(typeof globalThis !== 'undefined' ? globalThis : window);
