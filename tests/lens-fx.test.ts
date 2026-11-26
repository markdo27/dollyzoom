import { describe, expect, test } from 'vitest';
import { MAX_PUNCH, MAX_ROLL_DEG, punchAt, rollAt, zoomFrustum } from '../src/lens-fx';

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
