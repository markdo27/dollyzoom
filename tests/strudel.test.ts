import { beforeAll, describe, expect, it } from 'vitest';
import {
  STRUDEL_BARS,
  STRUDEL_MAX_EVENTS,
  STRUDEL_PEAK,
  foldTail,
  loopSeconds,
  masterLoop,
  peakOf,
  safeGain,
  strudelCps,
} from '../src/audio/strudel-loop';
import { PEAK_CEILING, TARGET_LUFS, measureLufs, truePeak } from '../src/audio/master';
import { formOf } from '../src/audio/strudel-form';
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

describe('masterLoop', () => {
  const SR = 44100;
  /** Four kicks a second over a bass tone and noise, at any raw level. */
  const groove = (level: number): Float32Array[] =>
    [0, 1].map((ch) => {
      const out = new Float32Array(SR * 6);
      for (let i = 0; i < out.length; i++) {
        const t = i / SR;
        const k = t % 0.25;
        const kick = Math.sin(2 * Math.PI * (50 + 120 * Math.exp(-k * 40)) * k) * Math.exp(-k * 9);
        const bass = 0.35 * Math.sin(2 * Math.PI * 55 * t + ch);
        const hat = 0.08 * Math.sin(i * 12.9898 + ch * 78.233) * Math.exp(-((t + 0.125) % 0.25) * 60);
        out[i] = level * (kick + bass + hat);
      }
      return out;
    });

  it('lands on the loudness target under the peak ceiling, like the built-in tracks', () => {
    const [l, r] = masterLoop(groove(3), SR);
    expect(Math.abs(measureLufs(l, r, SR) - TARGET_LUFS)).toBeLessThan(1);
    expect(truePeak(l, r)).toBeLessThanOrEqual(PEAK_CEILING * 1.01);
  });

  it('does not depend on how loud the raw render came out', () => {
    const [a] = masterLoop(groove(0.05), SR);
    const [b] = masterLoop(groove(4), SR);
    expect(Math.abs(measureLufs(a, a, SR) - measureLufs(b, b, SR))).toBeLessThan(0.2);
  });

  it('leaves the input alone and keeps the channel count', () => {
    const src = groove(2);
    const copy = src.map((c) => c.slice());
    const out = masterLoop(src, SR);
    expect(out).toHaveLength(2);
    expect(src).toEqual(copy);
    expect(masterLoop([src[0]], SR)).toHaveLength(1);
  });

  it('rejects silence', () => {
    expect(() => masterLoop([new Float32Array(SR)], SR)).toThrow();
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

  it.each(STRUDEL_PRESETS.map((p) => [p.id, p.code] as const))('%s is a whole song of offline sounds within the event budget', async (_id, code) => {
    const form = formOf(code);
    expect(form.sections.length).toBeGreaterThan(1);
    const { pattern } = await evaluate(code);
    const haps = (pattern as Pattern).queryArc(0, form.bars, { _cps: strudelCps(128) }).filter((h) => h.hasOnset());
    expect(haps.length).toBeGreaterThan(form.bars * 4);
    expect(haps.length).toBeLessThan(STRUDEL_MAX_EVENTS);
    const sounds = new Set(haps.map((h) => String(h.value.s)));
    for (const s of sounds) expect(OFFLINE_SOUNDS.has(s), `sound ${s}`).toBe(true);
  });

  it.each(STRUDEL_PRESETS.filter((p) => formOf(p.code).sections.some((s) => s.name === 'Break')).map((p) => [p.id, p.code] as const))(
    '%s drops the kick in the break and has it in the mains',
    async (_id, code) => {
      const form = formOf(code);
      const { pattern } = await evaluate(code);
      const kicks = (name: string) => {
        const s = form.sections.find((x) => x.name === name)!;
        return (pattern as Pattern).queryArc(s.start / 4, s.end / 4, { _cps: strudelCps(128) })
          .filter((h) => h.hasOnset() && h.value.s === 'sbd').length;
      };
      expect(kicks('Break')).toBe(0);
      expect(kicks('Main')).toBeGreaterThanOrEqual(64);
      expect(kicks('Main 2')).toBeGreaterThanOrEqual(64);
    },
  );

  it('the techno presets share the 96-bar song form', () => {
    const songs = STRUDEL_PRESETS.filter((p) => p.id !== 'breakdown');
    for (const p of songs) expect(formOf(p.code).bars, p.id).toBe(96);
  });
});
