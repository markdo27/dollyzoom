import { describe, expect, test } from 'vitest';
import { ADJUST_LIMITS, NEUTRAL_ADJUST, adjustFraming, isNeutral, sanitizeAdjust } from '../src/camera-adjust';
import { sanitize } from '../src/settings';
import { SCENE_IDS } from '../src/scenes';

describe('camera adjust', () => {
  test('garbage becomes neutral, numbers are clamped', () => {
    expect(sanitizeAdjust(null)).toEqual(NEUTRAL_ADJUST);
    expect(sanitizeAdjust({ x: 'left', frame: 99, yaw: -99 })).toEqual({ ...NEUTRAL_ADJUST, frame: ADJUST_LIMITS.frame[1], yaw: ADJUST_LIMITS.yaw[0] });
  });
  test('moves the aim point and scales the frame', () => {
    const f = adjustFraming({ halfHeight: 2, centre: [1, 1.5, -6] }, { ...NEUTRAL_ADJUST, x: 0.5, z: -3, frame: 1.5 });
    expect(f).toEqual({ halfHeight: 3, centre: [1.5, 1.5, -9] });
    expect(isNeutral(NEUTRAL_ADJUST)).toBe(true);
    expect(isNeutral({ ...NEUTRAL_ADJUST, pitch: 1 })).toBe(false);
  });
  test('settings keep one camera per scene and reject unknown scenes', () => {
    const s = sanitize({ scene: 'moon', cameras: { corridor: { x: 2 } }, syncMs: 9999 });
    expect(Object.keys(s.cameras).sort()).toEqual([...SCENE_IDS].sort());
    expect(s.cameras.corridor.x).toBe(2);
    expect(s.scene).toBe('street');
    expect(s.syncMs).toBe(300);
  });
});
