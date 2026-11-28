import { describe, expect, it } from 'vitest';
import {
  CAM_FX_BEATS,
  CAM_FX_IDS,
  CRASH_ZOOM,
  NO_CAM_FX,
  PAN_MAX_YAW,
  WHIP_PAN,
  camFxAt,
  crashAt,
  freezeAt,
  nearPlanePoint,
  panYaw,
  rampAt,
  rampSpeed,
  snorriAt,
  whipAt,
  zoomFrustumToward,
  type CamFxId,
} from '../src/cam-fx';

const all = { enabled: CAM_FX_IDS, everyBars: 2 };
const win = (len: number, start = 0, side = 1) => ({ side, start, len });

describe('camFxAt', () => {
  it('does nothing with no moves, bad beats, or between moves', () => {
    expect(camFxAt(7.5, { enabled: [], everyBars: 2 })).toBe(NO_CAM_FX);
    expect(camFxAt(Number.NaN, all)).toBe(NO_CAM_FX);
    expect(camFxAt(-1, all)).toBe(NO_CAM_FX);
    expect(camFxAt(2, all)).toBe(NO_CAM_FX);
  });

  it('fires each enabled move in turn, ending on the phrase downbeat', () => {
    const seen: (CamFxId | null)[] = [];
    for (let k = 0; k < CAM_FX_IDS.length; k++) {
      const end = (k + 1) * 8;
      const id = CAM_FX_IDS[k] as CamFxId;
      seen.push(camFxAt(end - 0.01, all).id);
      // A move as long as the phrase fills it; shorter ones leave the phrase plain before them.
      if (CAM_FX_BEATS[id] < 8) expect(camFxAt(end - CAM_FX_BEATS[id] - 0.01, all).id).toBeNull();
      expect(camFxAt(end + 0.01, all).id).not.toBe(id);
    }
    expect(seen).toEqual(CAM_FX_IDS);
  });

  it('never runs a move that would cover the loop start', () => {
    // One bar phrases: the 8-beat snorricam would fill the whole first phrase, so it waits.
    expect(camFxAt(1, { enabled: ['snorri'], everyBars: 1 }).id).toBeNull();
    expect(camFxAt(5, { enabled: ['snorri'], everyBars: 1 }).id).toBe('snorri');
  });

  it('only runs the moves asked for', () => {
    for (let b = 0; b < 64; b += 0.25) {
      const id = camFxAt(b, { enabled: ['crash'], everyBars: 1 }).id;
      expect(id === null || id === 'crash').toBe(true);
    }
  });
});

describe('whip pan', () => {
  it('starts and lands on the plain shot, with a hidden cut at the fastest point', () => {
    expect(whipAt(0, win(1)).pan).toBeCloseTo(0);
    expect(whipAt(1, win(1)).pan).toBeCloseTo(0);
    expect(whipAt(0.4999, win(1)).pan).toBeCloseTo(WHIP_PAN, 2);
    expect(whipAt(0.5, win(1)).pan).toBeCloseTo(-WHIP_PAN, 2);
    expect(whipAt(0.5, win(1)).blurX).toBeGreaterThan(whipAt(0.1, win(1)).blurX);
    expect(whipAt(0.25, win(1, 0, -1)).pan).toBeLessThan(0);
  });
});

describe('crash zoom', () => {
  it('snaps in fast and holds near the target zoom', () => {
    expect(crashAt(0, win(1)).zoom).toBeCloseTo(1);
    expect(crashAt(0.16, win(1)).zoom).toBeCloseTo(CRASH_ZOOM, 2);
    expect(crashAt(0.9, win(1)).zoom).toBeGreaterThan(CRASH_ZOOM);
    expect(crashAt(0.05, win(1)).blurRadial).toBeGreaterThan(0);
    expect(crashAt(0.5, win(1)).blurRadial).toBe(0);
  });
});

describe('speed ramp', () => {
  it('meets the real clock at both ends and dips into slow motion in the middle', () => {
    expect(rampAt(0, win(4)).warp).toBeCloseTo(0);
    expect(rampAt(1, win(4)).warp).toBeCloseTo(0);
    expect(rampSpeed(0)).toBeCloseTo(1);
    expect(rampSpeed(1)).toBeCloseTo(1);
    expect(rampSpeed(0.5)).toBeLessThan(0.2);
    expect(rampSpeed(0.25)).toBeGreaterThan(1.3);
  });

  it('never runs the picture backwards', () => {
    let last = -Infinity;
    for (let u = 0; u <= 1; u += 0.01) {
      const at = u * 4 + rampAt(u, win(4)).warp;
      expect(at).toBeGreaterThanOrEqual(last - 1e-9);
      last = at;
    }
  });
});

describe('snorricam', () => {
  it('eases in and out and sways the world each step', () => {
    expect(snorriAt(0, win(8)).follow).toBeCloseTo(0);
    expect(snorriAt(1, win(8)).follow).toBeCloseTo(0);
    expect(snorriAt(0.5, win(8)).follow).toBeCloseTo(1);
    const a = snorriAt(0.5 + 0.5 / 8, win(8)).roll;
    const b = snorriAt(0.5 + 1.5 / 8, win(8)).roll;
    expect(Math.sign(a)).toBe(-Math.sign(b));
  });
});

describe('freeze frame', () => {
  it('holds the first beat of the window, then lets go with an echo', () => {
    expect(freezeAt(0.3, win(2, 14)).hold).toBe(14);
    const after = freezeAt(0.8, win(2, 14));
    expect(after.hold).toBeNull();
    expect(after.smear).toBeGreaterThan(0.3);
    expect(after.stepFps).toBeGreaterThan(0);
    expect(freezeAt(1, win(2, 14)).zoom).toBeCloseTo(1);
  });
});

describe('zoomFrustumToward', () => {
  const f = { left: -1, right: 1, bottom: -0.5, top: 0.5 };

  it('matches a centre crop with no pull', () => {
    expect(zoomFrustumToward(f, 2, null, 1)).toEqual({ left: -0.5, right: 0.5, bottom: -0.25, top: 0.25 });
  });

  it('moves toward the focus but never past the original edges', () => {
    const z = zoomFrustumToward(f, 2, [0.9, 0.4], 1);
    expect(z.right).toBeCloseTo(1);
    expect(z.top).toBeCloseTo(0.5);
    expect(z.right - z.left).toBeCloseTo(1);
    expect(zoomFrustumToward(f, 2, [3, 0], 1)).toEqual(zoomFrustumToward(f, 2, null, 1));
    const half = zoomFrustumToward(f, 2, [0.2, 0], 0.5);
    expect((half.left + half.right) / 2).toBeCloseTo(0.1);
  });
});

describe('panYaw', () => {
  it('turns frame widths into the lens angle', () => {
    const f = { left: -0.1, right: 0.1, bottom: -0.05, top: 0.05 };
    expect(panYaw(0.2, f, 0.1)).toBeCloseTo(Math.PI / 10);
    expect(panYaw(1, f, 0.1)).toBeCloseTo(PAN_MAX_YAW);
    expect(panYaw(-1, f, 0.1)).toBeCloseTo(-PAN_MAX_YAW);
    expect(panYaw(0, f, 0.1)).toBe(0);
    expect(panYaw(1, f, 0)).toBe(0);
  });
});

describe('nearPlanePoint', () => {
  it('projects in front of the eye and rejects points behind it', () => {
    expect(nearPlanePoint([1, 2, -10], [0, 0, 0], 0.1)).toEqual([0.01, 0.02]);
    expect(nearPlanePoint([0, 0, 5], [0, 0, 0], 0.1)).toBeNull();
  });
});
