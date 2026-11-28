import { beforeAll, describe, expect, it } from 'vitest';
import {
  STRUDEL_BARS,
  STRUDEL_MAX_EVENTS,
  STRUDEL_PEAK,
  foldTail,
  loopSeconds,
  peakOf,
  safeGain,
  strudelCps,
} from '../src/audio/strudel-loop';
import { DEFAULT_STRUDEL_PRESET, OFFLINE_SOUNDS, STRUDEL_PRESETS, presetById } from '../src/audio/strudel-presets';

describe('strudel tempo', () => {
  it('maps one bar to one cycle', () => {
    expect(strudelCps(120)).toBeCloseTo(0.5);
    expect(strudelCps(128)).toBeCloseTo(128 / 240);
  });

  it('makes a 32-bar loop of 128 beats', () => {
    expect(STRUDEL_BARS * 4).toBe(128);
    expect(loopSeconds(120)).toBeCloseTo(64);
  });

  it('rejects a tempo that is not positive', () => {
    expect(() => strudelCps(0)).toThrow();
    expect(() => strudelCps(Number.NaN)).toThrow();
  });
});

describe('foldTail', () => {
  it('adds the tail back onto the start and leaves the input alone', () => {
    const src = Float32Array.from([1, 2, 3, 4, 0.5, 0.25]);
    const [out] = foldTail([src], 4);
    expect(Array.from(out)).toEqual([1.5, 2.25, 3, 4]);
    expect(Array.from(src)).toEqual([1, 2, 3, 4, 0.5, 0.25]);
  });

  it('pads a render shorter than the loop with silence', () => {
    const [out] = foldTail([Float32Array.from([1, 1])], 4);
    expect(Array.from(out)).toEqual([1, 1, 0, 0]);
  });

  it('rejects an empty loop', () => {
    expect(() => foldTail([new Float32Array(4)], 0)).toThrow();
  });
});

describe('loudness guard', () => {
  it('finds the peak over all channels', () => {
    expect(peakOf([Float32Array.from([0.1, -0.7]), Float32Array.from([0.3])])).toBeCloseTo(0.7);
  });

  it('only ever turns down', () => {
    expect(safeGain(0.5)).toBe(1);
    expect(safeGain(1.9) * 1.9).toBeCloseTo(STRUDEL_PEAK);
  });
});

describe('strudel presets', () => {
  type Hap = { hasOnset(): boolean; value: Record<string, unknown> };
  type Pattern = { queryArc(b: number, e: number, c?: object): Hap[] };
  let evaluate: (code: string) => Promise<{ pattern: unknown }>;

  beforeAll(async () => {
    const [core, mini, tonal, transpiler] = await Promise.all([
      import('@strudel/core'),
      import('@strudel/mini'),
      import('@strudel/tonal'),
      import('@strudel/transpiler'),
    ]);
    await core.evalScope(core, mini, tonal);
    mini.miniAllStrings();
    evaluate = transpiler.evaluate;
  });

  it('have unique ids and the default is one of them', () => {
    const ids = STRUDEL_PRESETS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(presetById(DEFAULT_STRUDEL_PRESET.id)).toBe(DEFAULT_STRUDEL_PRESET);
    expect(presetById('nope')).toBeUndefined();
  });

  it.each(STRUDEL_PRESETS.map((p) => [p.id, p.code] as const))('%s plays offline sounds within the event budget', async (_id, code) => {
    const { pattern } = await evaluate(code);
    const haps = (pattern as Pattern).queryArc(0, STRUDEL_BARS, { _cps: strudelCps(128) }).filter((h) => h.hasOnset());
    expect(haps.length).toBeGreaterThan(STRUDEL_BARS * 4);
    expect(haps.length).toBeLessThan(STRUDEL_MAX_EVENTS);
    const sounds = new Set(haps.map((h) => String(h.value.s)));
    for (const s of sounds) expect(OFFLINE_SOUNDS.has(s), `sound ${s}`).toBe(true);
  });
});
