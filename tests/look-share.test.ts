import { describe, expect, it } from 'vitest';
import { LOOKS, currentLook, lookPatch } from '../src/look-presets';
import { POST_PRESETS } from '../src/post-settings';
import { pickMimeType } from '../src/recorder';
import { DEFAULT_SETTINGS, SETTINGS_REV, loadSettings, migrate, sanitize, saveSettings } from '../src/settings';
import { sameValue } from '../src/same-value';

const apply = (id: Parameters<typeof lookPatch>[0], base = DEFAULT_SETTINGS) => sanitize({ ...base, ...lookPatch(id, base) });

describe('look presets', () => {
  it('every look points at a real post preset', () => {
    const ids = new Set(POST_PRESETS.map((p) => p.id));
    for (const look of LOOKS) expect(ids.has(look.post), look.id).toBe(true);
  });

  it('picking a look shows that look as picked', () => {
    for (const look of LOOKS) expect(currentLook(apply(look.id)), look.id).toBe(look.id);
  });

  it('only changes the miniature for the scene on screen', () => {
    const s = apply('toy');
    expect(s.tiltShift[s.scene]).toBeCloseTo(0.7);
    for (const [scene, v] of Object.entries(s.tiltShift)) {
      if (scene !== s.scene) expect(v).toBe(DEFAULT_SETTINGS.tiltShift[scene as keyof typeof s.tiltShift]);
    }
  });

  it('a hand-made mix matches no look', () => {
    expect(currentLook(sanitize({ ...apply('noir'), paletteEvery: 4 }))).toBeNull();
  });

  it('starts clean: no stop-motion and no palette cycle', () => {
    expect(DEFAULT_SETTINGS.stopMotion).toBe(false);
    expect(DEFAULT_SETTINGS.paletteEvery).toBe(0);
  });
});

describe('settings migration to rev 3', () => {
  it('turns off the old defaults and renames the old fourth sign', () => {
    const old = { ...DEFAULT_SETTINGS, stopMotion: true, paletteEvery: 8, signs: ['HOTEL', 'PHỞ 24H', 'CLUB ACID', 'DRUGS'] };
    const s = sanitize(migrate(old));
    expect(s.stopMotion).toBe(false);
    expect(s.paletteEvery).toBe(0);
    expect(s.signs[3]).toBe(DEFAULT_SETTINGS.signs[3]);
  });

  it('keeps a sign the user typed and leaves rev 3 settings alone', () => {
    const typed = sanitize(migrate({ signs: ['A', 'B', 'C', 'MY SHOP'] }));
    expect(typed.signs[3]).toBe('MY SHOP');
    const now = { rev: SETTINGS_REV, stopMotion: true, paletteEvery: 8 };
    expect(migrate(now)).toBe(now);
  });

  it('saved settings come back unchanged', () => {
    const store = new Map<string, string>();
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
    const mine = sanitize({ ...DEFAULT_SETTINGS, stopMotion: true, paletteEvery: 8 });
    saveSettings(storage, mine);
    expect(sameValue(loadSettings(storage), mine)).toBe(true);
  });
});

describe('recorder format', () => {
  it('prefers MP4 when the browser records it', () => {
    expect(pickMimeType(() => true)).toMatch(/^video\/mp4/);
    expect(pickMimeType(() => true, true)).toMatch(/^video\/mp4.*mp4a/);
  });

  it('falls back to WebM (Firefox) and to nothing', () => {
    expect(pickMimeType((t) => t.startsWith('video/webm'), true)).toBe('video/webm;codecs=vp9,opus');
    expect(pickMimeType(() => false)).toBeNull();
  });
});
