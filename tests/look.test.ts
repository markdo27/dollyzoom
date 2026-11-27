import { describe, expect, it } from 'vitest';
import { DEFAULT_POST, POST_PRESETS, POST_RANGES, applyPreset, sanitizePost } from '../src/post-settings';
import { DEFAULT_SIGNS, SIGN_MAX_CHARS, SIGN_SLOTS, sanitizeSignText, sanitizeSigns } from '../src/sign-text';
import { SCALE_STEPS, createGovernor } from '../src/quality';
import { glowColour, neonLevel } from '../src/signage';
import { bakeNoiseTile } from '../src/noise-tex';
import { sanitize } from '../src/settings';
import { SCENES, SCENE_IDS } from '../src/scenes';

describe('post settings', () => {
  it('fills defaults from garbage', () => {
    expect(sanitizePost(null)).toEqual(DEFAULT_POST);
    expect(sanitizePost('x')).toEqual(DEFAULT_POST);
  });

  it('clamps every slider into its range', () => {
    const wild = Object.fromEntries(Object.keys(POST_RANGES).map((k) => [k, 999]));
    const out = sanitizePost(wild);
    for (const [k, r] of Object.entries(POST_RANGES)) expect(out[k as keyof typeof POST_RANGES]).toBe(r.max);
  });

  it('rejects an unknown tone and non-boolean colour', () => {
    const out = sanitizePost({ tone: 'purple', colour: 'yes' });
    expect(out.tone).toBe(DEFAULT_POST.tone);
    expect(out.colour).toBe(DEFAULT_POST.colour);
  });

  it('presets start from defaults and stay valid', () => {
    for (const p of POST_PRESETS) expect(sanitizePost(applyPreset(p.id))).toEqual(applyPreset(p.id));
    expect(applyPreset('ink').ink).toBe(1);
    expect(applyPreset('nope')).toEqual(DEFAULT_POST);
  });
});

describe('sign text', () => {
  it('strips markup and control characters, collapses spaces', () => {
    expect(sanitizeSignText('  <b>CLUB\n\tACID</b> ', 'x')).toBe('bCLUB ACID/b');
  });

  it('caps length by characters, keeping Vietnamese marks whole', () => {
    const out = sanitizeSignText('PHỞ'.repeat(20), 'x');
    expect(Array.from(out)).toHaveLength(SIGN_MAX_CHARS);
    expect(out.startsWith('PHỞPHỞ')).toBe(true);
  });

  it('keeps an empty string as a dark board, falls back on non-strings', () => {
    expect(sanitizeSignText('', 'HOTEL')).toBe('');
    expect(sanitizeSignText(42, 'HOTEL')).toBe('HOTEL');
  });

  it('always returns every slot', () => {
    expect(sanitizeSigns(null)).toEqual([...DEFAULT_SIGNS]);
    expect(sanitizeSigns(['A'])).toHaveLength(SIGN_SLOTS);
    expect(sanitizeSigns(['A'])[1]).toBe(DEFAULT_SIGNS[1]);
  });

  it('settings carry signs, post and quality through sanitize', () => {
    const s = sanitize({ signs: ['BAR'], quality: 'ultra', post: { bloom: -5 } });
    expect(s.signs[0]).toBe('BAR');
    expect(s.quality).toBe('auto');
    expect(s.post.bloom).toBe(POST_RANGES.bloom.min);
  });
});

describe('render scale governor', () => {
  const feed = (g: ReturnType<typeof createGovernor>, ms: number, total: number): void => {
    for (let t = 0; t < total; t += ms) g.tick(ms);
  };

  it('stays sharp on a fast device', () => {
    const g = createGovernor('auto');
    feed(g, 16, 20000);
    expect(g.scale).toBe(1);
  });

  it('steps down when frames keep running long, never below the last step', () => {
    const g = createGovernor('auto');
    feed(g, 40, 4000);
    expect(g.scale).toBeLessThan(1);
    feed(g, 40, 60000);
    expect(g.scale).toBe(SCALE_STEPS[SCALE_STEPS.length - 1]);
  });

  it('climbs back with headroom but does not retry a failed step right away', () => {
    const g = createGovernor('auto');
    feed(g, 40, 3000);
    const low = g.scale;
    feed(g, 10, 8000);
    expect(g.scale).toBe(low);
    feed(g, 10, 40000);
    expect(g.scale).toBeGreaterThan(low);
  });

  it('ignores hitches such as a tab switch', () => {
    const g = createGovernor('auto');
    for (let i = 0; i < 50; i++) g.tick(2000);
    expect(g.scale).toBe(1);
  });

  it('honours fixed modes and recording', () => {
    const g = createGovernor('low');
    expect(g.scale).toBeLessThan(1);
    g.setRecording(true);
    expect(g.scale).toBe(1);
    g.setRecording(false);
    g.setMode('high');
    feed(g, 60, 10000);
    expect(g.scale).toBe(1);
  });
});

describe('signage helpers', () => {
  it('neon pulses on the beat and stays lit', () => {
    for (let b = 0; b < 16; b += 0.03) {
      const v = neonLevel(b, 3);
      expect(v).toBeGreaterThan(0.85);
      expect(v).toBeLessThan(1.6);
    }
  });

  it('a broken tube sometimes drops out, a good one never does', () => {
    const broken = Array.from({ length: 800 }, (_, i) => neonLevel(i * 0.05, 5, true));
    expect(Math.min(...broken)).toBeLessThan(0.1);
    const good = Array.from({ length: 800 }, (_, i) => neonLevel(i * 0.05, 5, false));
    expect(Math.min(...good)).toBeGreaterThan(0.85);
    expect(neonLevel(Number.NaN, 1)).toBeGreaterThan(0);
  });

  it('glow colour lifts the brightest channel to full', () => {
    const c = glowColour(0x402010);
    expect(Math.max(c.r, c.g, c.b)).toBeCloseTo(1, 5);
    const black = glowColour(0x000000);
    expect([black.r, black.g, black.b]).toEqual([1, 1, 1]);
  });
});

describe('scene signage spots', () => {
  it('every scene hangs signs on valid slots', () => {
    for (const id of SCENE_IDS) {
      const signs = SCENES[id].signs ?? [];
      expect(signs.length, id).toBeGreaterThan(2);
      for (const s of signs) {
        expect(s.slot, id).toBeGreaterThanOrEqual(0);
        expect(s.slot, id).toBeLessThan(SIGN_SLOTS);
      }
    }
  });
});

describe('noise tile', () => {
  it('is deterministic and full of varied bytes', () => {
    const a = bakeNoiseTile(32);
    expect(a).toEqual(bakeNoiseTile(32));
    expect(a.length % (32 * 32)).toBe(0);
    expect(new Set(a).size).toBeGreaterThan(50);
  });
});
