import { describe, expect, it } from 'vitest';
import { DEFAULT_POST, POST_PRESETS, POST_RANGES, applyPreset, comicOnTwos, sanitizePost } from '../src/post-settings';
import { postActive } from '../src/post';
import { SCENES, SCENE_IDS } from '../src/scenes';
import { PALETTES } from '../src/palette';

/** A Post Process blob saved before the cinematic light and Comic Print settings existed. */
const OLD_SAVED = { colour: false, bloom: 1.2, fog: 0.8, grain: 0.5, tone: 'sepia', ink: 0 };

describe('cinematic light and Comic Print settings', () => {
  it('fills the new settings with defaults when loading older saved settings', () => {
    const out = sanitizePost(OLD_SAVED);
    expect(out.bloom).toBe(1.2);
    expect(out.tone).toBe('sepia');
    expect(out.cine).toBe(DEFAULT_POST.cine);
    expect(out.comic).toBe(0);
    expect(out.comicDot).toBe(DEFAULT_POST.comicDot);
    expect(out.comicTwos).toBe(true);
  });

  it('keeps Comic Print off and cinematic light on by default', () => {
    expect(DEFAULT_POST.comic).toBe(0);
    expect(DEFAULT_POST.cine).toBe(1);
  });

  it('clamps the new sliders to their ranges and rejects junk', () => {
    const out = sanitizePost({ cine: 4, comic: -1, comicDot: 99, comicTwos: 'yes' });
    expect(out.cine).toBe(POST_RANGES.cine.max);
    expect(out.comic).toBe(POST_RANGES.comic.min);
    expect(out.comicDot).toBe(POST_RANGES.comicDot.max);
    expect(out.comicTwos).toBe(DEFAULT_POST.comicTwos);
    expect(sanitizePost({ comicDot: 1 }).comicDot).toBe(POST_RANGES.comicDot.min);
    expect(sanitizePost({ comicDot: Number.NaN }).comicDot).toBe(DEFAULT_POST.comicDot);
    expect(sanitizePost({ comicTwos: false }).comicTwos).toBe(false);
  });

  it('has a Comic Print preset that turns the look on and stays stable through sanitize', () => {
    const preset = POST_PRESETS.find((p) => p.id === 'comic');
    expect(preset?.name).toBe('Comic Print');
    const out = applyPreset('comic');
    expect(out.comic).toBe(1);
    expect(out.comicTwos).toBe(true);
    expect(out.scratches).toBe(0);
    expect(sanitizePost(out)).toEqual(out);
  });

  it('steps on twos only when Comic Print is on and the toggle is set', () => {
    expect(comicOnTwos(DEFAULT_POST)).toBe(false);
    expect(comicOnTwos(applyPreset('comic'))).toBe(true);
    expect(comicOnTwos({ ...applyPreset('comic'), comicTwos: false })).toBe(false);
    expect(comicOnTwos({ ...DEFAULT_POST, comic: 0.05 })).toBe(true);
  });
});

describe('postActive', () => {
  const flat = { tiltShift: 0, noir: 0, echo: 0 };

  it('runs the composer for the cinematic light and for Comic Print', () => {
    expect(postActive({ ...flat, post: DEFAULT_POST })).toBe(true);
    expect(postActive({ ...flat, post: { ...DEFAULT_POST, cine: 0, comic: 0.4 } })).toBe(true);
  });

  it('keeps the plain path when every look is off', () => {
    expect(postActive({ ...flat, post: { ...DEFAULT_POST, cine: 0 } })).toBe(false);
    expect(postActive(flat)).toBe(false);
    expect(postActive({ ...flat, noir: 0.5, post: { ...DEFAULT_POST, cine: 0 } })).toBe(true);
  });
});

describe('English display names', () => {
  const ascii = /^[\x20-\x7e]+$/;

  it('names every scene, mover and palette in plain English', () => {
    for (const id of SCENE_IDS) {
      expect(SCENES[id].name).toMatch(ascii);
      const label = SCENES[id].mover?.label;
      if (label) expect(label).toMatch(ascii);
    }
    for (const p of PALETTES) expect(p.name).toMatch(ascii);
    for (const p of POST_PRESETS) expect(p.name).toMatch(ascii);
  });
});
