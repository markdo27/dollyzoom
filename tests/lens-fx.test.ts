import { describe, expect, test } from 'vitest';
import { MAX_PUNCH, MAX_ROLL_DEG, NOIR_MAX_ECHO, TILT_BAND, TILT_MAX_BLUR, noirEchoAt, punchAt, rollAt, tiltBlurAt, zoomFrustum } from '../src/lens-fx';

describe('punchAt', () => {
  test('hits hardest right on the beat and settles before the next one', () => {
    expect(punchAt(3, 0.15)).toBeCloseTo(1.15, 9);
    expect(punchAt(3.5, 0.15)).toBeLessThan(1.02);
    expect(punchAt(3.999, 0.15)).toBeCloseTo(1, 6);
  });

  test('only ever zooms in, and falls away monotonically', () => {
    let last = Infinity;
    for (let p = 0; p < 1; p += 0.05) {
      const z = punchAt(7 + p, 0.2);
      expect(z).toBeGreaterThanOrEqual(1);
      expect(z).toBeLessThanOrEqual(last);
      last = z;
    }
  });

  test('is off for zero, negative or bad input and capped at the maximum', () => {
    expect(punchAt(2, 0)).toBe(1);
    expect(punchAt(2, -1)).toBe(1);
    expect(punchAt(Number.NaN, 0.2)).toBe(1);
    expect(punchAt(2, 5)).toBeCloseTo(1 + MAX_PUNCH, 9);
  });
});

describe('zoomFrustum', () => {
  const f = { left: -0.2, right: 0.6, bottom: -0.3, top: 0.1 };

  test('keeps the centre and shrinks the size by the factor', () => {
    const z = zoomFrustum(f, 2);
    expect((z.left + z.right) / 2).toBeCloseTo(0.2, 9);
    expect((z.bottom + z.top) / 2).toBeCloseTo(-0.1, 9);
    expect(z.right - z.left).toBeCloseTo(0.4, 9);
    expect(z.top - z.bottom).toBeCloseTo(0.2, 9);
  });

  test('leaves the frustum alone for factor 1 or garbage', () => {
    for (const k of [1, 0, -2, Number.NaN]) {
      const z = zoomFrustum(f, k);
      expect(z.left).toBeCloseTo(f.left, 9);
      expect(z.top).toBeCloseTo(f.top, 9);
    }
  });
});

describe('rollAt', () => {
  test('turns one way at the tight end and the other way at the wide end', () => {
    expect(rollAt(0, 30)).toBeCloseTo((-30 * Math.PI) / 180, 9);
    expect(rollAt(0.5, 30)).toBeCloseTo(0, 9);
    expect(rollAt(1, 30)).toBeCloseTo((30 * Math.PI) / 180, 9);
  });

  test('is off at zero and capped', () => {
    expect(rollAt(1, 0)).toBe(0);
    expect(rollAt(Number.NaN, 30)).toBe(0);
    expect(rollAt(1, 500)).toBeCloseTo((MAX_ROLL_DEG * Math.PI) / 180, 9);
  });
});

describe('tiltBlurAt', () => {
  test('keeps the focus band sharp and blurs most at the top and bottom edges', () => {
    expect(tiltBlurAt(0, 1)).toBe(0);
    expect(tiltBlurAt(TILT_BAND * 0.9, 1)).toBe(0);
    expect(tiltBlurAt(1, 1)).toBeCloseTo(TILT_MAX_BLUR, 9);
    expect(tiltBlurAt(-1, 1)).toBeCloseTo(TILT_MAX_BLUR, 9);
  });

  test('grows steadily away from the band and scales with the amount', () => {
    let last = -1;
    for (let y = 0; y <= 1; y += 0.05) {
      const r = tiltBlurAt(y, 0.6);
      expect(r).toBeGreaterThanOrEqual(last);
      last = r;
    }
    expect(tiltBlurAt(1, 0.5)).toBeCloseTo(TILT_MAX_BLUR / 2, 9);
  });

  test('is off for zero or bad input and capped at full strength', () => {
    expect(tiltBlurAt(1, 0)).toBe(0);
    expect(tiltBlurAt(Number.NaN, 1)).toBe(0);
    expect(tiltBlurAt(1, 9)).toBeCloseTo(TILT_MAX_BLUR, 9);
  });
});

describe('noirEchoAt', () => {
  test('the ghost flares on the beat and fades before the next one', () => {
    expect(noirEchoAt(4, 1)).toBeCloseTo(NOIR_MAX_ECHO, 9);
    expect(noirEchoAt(4.5, 1)).toBeLessThan(NOIR_MAX_ECHO * 0.3);
    expect(noirEchoAt(4.99, 1)).toBeLessThan(NOIR_MAX_ECHO * 0.05);
    expect(noirEchoAt(4.5, 0.5)).toBeCloseTo(noirEchoAt(4.5, 1) / 2, 9);
  });

  test('off, out of range or bad input gives no ghost', () => {
    expect(noirEchoAt(4, 0)).toBe(0);
    expect(noirEchoAt(Number.NaN, 1)).toBe(0);
    expect(noirEchoAt(-3, 1)).toBe(0);
    expect(noirEchoAt(4, 5)).toBeCloseTo(NOIR_MAX_ECHO, 9);
  });
});
