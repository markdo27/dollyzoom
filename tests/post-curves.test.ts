import { describe, expect, it } from 'vitest';
import {
  BLOOM_KNEE,
  BLOOM_RADIUS,
  BLOOM_STRENGTH,
  BLOOM_THRESHOLD,
  SHOULDER_KNEE,
  bloomResponse,
  easeSlider,
  fogResponse,
  shoulder,
  shoulderKnee,
} from '../src/post-curves';
import { DEFAULT_POST, POST_PRESETS, applyPreset } from '../src/post-settings';

const steps = (n = 200): number[] => Array.from({ length: n + 1 }, (_, i) => (2 * i) / n);

describe('easeSlider', () => {
  it('hits 0, 1 and top at 0, 1 and 2', () => {
    for (const top of [1.3, 1.5, 1.6, 2.2]) {
      expect(easeSlider(0, top)).toBe(0);
      expect(easeSlider(1, top)).toBe(1);
      expect(easeSlider(2, top)).toBeCloseTo(top, 9);
    }
  });

  it('is monotonic, bounded and continuous at 1', () => {
    for (const top of [1.2, 1.4, 1.55, 2.2]) {
      let prev = -1;
      for (const v of steps()) {
        const y = easeSlider(v, top);
        expect(y).toBeGreaterThanOrEqual(prev);
        expect(y).toBeLessThanOrEqual(top + 1e-9);
        prev = y;
      }
      expect(easeSlider(1.0001, top) - easeSlider(0.9999, top)).toBeLessThan(0.001);
    }
  });

  it('starts gently and runs out flat at the top', () => {
    expect(easeSlider(0.5, 1.5)).toBeLessThan(0.5);
    const slopeTop = (easeSlider(2, 1.5) - easeSlider(1.98, 1.5)) / 0.02;
    expect(slopeTop).toBeLessThan(0.05);
  });

  it('clamps garbage and out of range input', () => {
    expect(easeSlider(Number.NaN, 1.5)).toBe(1);
    expect(easeSlider(-3, 1.5)).toBe(0);
    expect(easeSlider(9, 1.5)).toBeCloseTo(1.5, 9);
  });
});

describe('bloom response', () => {
  it('keeps the old look at slider 1', () => {
    const r = bloomResponse(DEFAULT_POST.bloom);
    expect(r.strength).toBeCloseTo(BLOOM_STRENGTH, 9);
    expect(r.threshold).toBeCloseTo(BLOOM_THRESHOLD, 9);
    expect(r.knee).toBeCloseTo(BLOOM_KNEE, 9);
    expect(r.radius).toBeCloseTo(BLOOM_RADIUS, 9);
    expect(r.halation).toBeCloseTo(1, 9);
    expect(r.halationFloor).toBe(0);
  });

  it('grows monotonically but gets pickier, and is off at 0', () => {
    expect(bloomResponse(0).strength).toBe(0);
    expect(bloomResponse(0).halation).toBe(0);
    let prev = bloomResponse(0);
    for (const v of steps(100).slice(1)) {
      const r = bloomResponse(v);
      expect(r.strength).toBeGreaterThanOrEqual(prev.strength);
      expect(r.halation).toBeGreaterThanOrEqual(prev.halation);
      expect(r.threshold).toBeGreaterThanOrEqual(prev.threshold);
      expect(r.knee).toBeGreaterThanOrEqual(prev.knee);
      expect(r.radius).toBeLessThanOrEqual(prev.radius);
      prev = r;
    }
    const max = bloomResponse(2);
    expect(max.strength).toBeLessThan(2 * BLOOM_STRENGTH);
    expect(max.threshold + max.knee).toBeLessThanOrEqual(1);
    expect(max.radius).toBeGreaterThan(0);
  });

  it('colour palettes bloom only true emitters (walls sit at 0.8 to 0.9 linear)', () => {
    for (const v of [0.5, 1, 1.5, 2]) {
      const c = bloomResponse(v, 0);
      expect(c.threshold).toBeGreaterThanOrEqual(0.88);
      expect(c.threshold + c.knee).toBeLessThanOrEqual(1.1);
      expect(c.halationFloor).toBeGreaterThan(bloomResponse(v, 1).halationFloor);
      expect(c.strength).toBe(bloomResponse(v, 1).strength);
    }
    expect(bloomResponse(1, Number.NaN)).toEqual(bloomResponse(1, 1));
  });
});

describe('fog response', () => {
  it('keeps the old look at slider 1 and is off at 0', () => {
    expect(fogResponse(1)).toEqual({ shafts: 1, rain: 1, hazeClear: 0 });
    expect(fogResponse(0).shafts).toBe(0);
    expect(fogResponse(0).rain).toBe(0);
  });

  it('grows monotonically and stays below the old linear maximum', () => {
    let prev = fogResponse(0);
    for (const v of steps(100).slice(1)) {
      const r = fogResponse(v);
      expect(r.shafts).toBeGreaterThanOrEqual(prev.shafts);
      expect(r.rain).toBeGreaterThanOrEqual(prev.rain);
      expect(r.hazeClear).toBeGreaterThanOrEqual(prev.hazeClear);
      prev = r;
    }
    expect(fogResponse(2).shafts).toBeLessThan(2);
    expect(fogResponse(2).rain).toBeLessThan(1.5);
  });
});

describe('highlight shoulder', () => {
  it('is the identity below the knee and never reaches 1', () => {
    const k = shoulderKnee(1, 1);
    expect(k).toBe(SHOULDER_KNEE);
    expect(shoulder(0.5, k)).toBe(0.5);
    let prev = 0;
    for (let v = 0; v <= 6; v += 0.01) {
      const y = shoulder(v, k);
      expect(y).toBeGreaterThanOrEqual(prev);
      expect(y).toBeLessThanOrEqual(1);
      if (v < 1.5) expect(y).toBeLessThan(1);
      prev = y;
    }
  });

  it('lowers the knee only as bloom and fog pass their reference', () => {
    expect(shoulderKnee(0, 0)).toBe(SHOULDER_KNEE);
    expect(shoulderKnee(2, 2)).toBeLessThan(shoulderKnee(2, 1));
    expect(shoulderKnee(2, 1)).toBeLessThan(shoulderKnee(1.5, 1));
    expect(shoulderKnee(2, 2)).toBeGreaterThan(0.5);
  });

  it('every preset gets finite responses', () => {
    for (const p of POST_PRESETS) {
      const s = applyPreset(p.id);
      const b = bloomResponse(s.bloom);
      const f = fogResponse(s.fog);
      for (const v of [...Object.values(b), ...Object.values(f), shoulderKnee(s.bloom, s.fog)]) {
        expect(Number.isFinite(v)).toBe(true);
      }
    }
  });
});
