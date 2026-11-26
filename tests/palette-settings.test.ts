import { describe, expect, test } from 'vitest';
import { NOIR_INDEX, PALETTES, PALETTE_KEYS, blendPalettes, mixHex, paletteBlendAt } from '../src/palette';
import { DEFAULT_SETTINGS, loadSettings, sanitize } from '../src/settings';

describe('palette', () => {
  test('mixHex blends per channel', () => {
    expect(mixHex(0x000000, 0xffffff, 0.5)).toBe(0x808080);
    expect(mixHex(0xff0000, 0x0000ff, 0)).toBe(0xff0000);
    expect(mixHex(0xff0000, 0x0000ff, 1)).toBe(0x0000ff);
  });
  test('every palette defines every key', () => {
    for (const p of PALETTES) for (const k of PALETTE_KEYS) expect(typeof p.colors[k]).toBe('number');
  });
  test('blend at 0 equals the source palette', () => {
    const r = blendPalettes(PALETTES[0], PALETTES[1], 0);
    expect(r.colors).toEqual(PALETTES[0].colors);
  });
});

describe('noir', () => {
  const grey = (c: number) => ((c >> 16) & 0xff) === (c & 0xff) && ((c >> 8) & 0xff) === (c & 0xff);

  test('is the last palette and has no colour at all, from near black to near white', () => {
    expect(NOIR_INDEX).toBe(PALETTES.length - 1);
    const noir = PALETTES[NOIR_INDEX];
    expect(noir.id).toBe('noir');
    const shades = [noir.line, ...PALETTE_KEYS.map((k) => noir.colors[k])];
    for (const c of shades) expect(grey(c)).toBe(true);
    expect(Math.min(...shades.map((c) => c & 0xff))).toBeLessThan(0x20);
    expect(Math.max(...shades.map((c) => c & 0xff))).toBeGreaterThan(0xe0);
  });

  test('picked by hand it stays on screen, the film look at full', () => {
    for (const b of [0, 7.5, 8, 31.9, 100]) {
      expect(paletteBlendAt(b, { everyBeats: 8, fadeBeats: 1, start: NOIR_INDEX })).toEqual({ from: NOIR_INDEX, to: NOIR_INDEX, t: 0, noir: 1 });
    }
  });

  test('the colour cycle never wanders into it', () => {
    for (let b = 0; b < 200; b += 0.25) {
      const p = paletteBlendAt(b, { everyBeats: 8, fadeBeats: 1, start: 0 });
      expect(p.from).toBeLessThan(NOIR_INDEX);
      expect(p.to).toBeLessThan(NOIR_INDEX);
      expect(p.noir).toBe(0);
    }
  });
});

describe('settings', () => {
  test('garbage falls back to defaults', () => {
    expect(sanitize(null)).toEqual(DEFAULT_SETTINGS);
    expect(sanitize({ bpm: 'fast', aspect: '4:3', palette: 99 })).toEqual({ ...DEFAULT_SETTINGS, palette: PALETTES.length - 1 });
    expect(loadSettings({ getItem: () => '{not json' })).toEqual(DEFAULT_SETTINGS);
  });
  test('clamps numbers and keeps max FOV above min', () => {
    const s = sanitize({ bpm: 999, minFov: 20, maxFov: 10 });
    expect(s.bpm).toBe(240);
    expect(s.maxFov).toBeGreaterThanOrEqual(30);
  });
  test('clamps the lens tricks and keeps them on by default', () => {
    expect(DEFAULT_SETTINGS.punch).toBeGreaterThan(0);
    expect(DEFAULT_SETTINGS.rollDeg).toBeGreaterThan(0);
    const s = sanitize({ punch: 3, rollDeg: -20 });
    expect(s.punch).toBe(0.4);
    expect(s.rollDeg).toBe(0);
  });
  test('tilt-shift is set per scene: on for the street, off elsewhere, clamped', () => {
    expect(DEFAULT_SETTINGS.tiltShift.street).toBeGreaterThan(0);
    expect(DEFAULT_SETTINGS.tiltShift.corridor).toBe(0);
    expect(DEFAULT_SETTINGS.tiltShift.station).toBe(0);
    const s = sanitize({ tiltShift: { street: 4, corridor: -1, station: 'x' } });
    expect(s.tiltShift).toEqual({ street: 1, corridor: 0, station: 0 });
    expect(sanitize({ tiltShift: null }).tiltShift).toEqual(DEFAULT_SETTINGS.tiltShift);
  });
  test('stop-motion is on by default and the high angle is off until picked, per scene', () => {
    expect(DEFAULT_SETTINGS.stopMotion).toBe(true);
    expect(sanitize({ stopMotion: 'no' }).stopMotion).toBe(true);
    expect(sanitize({ stopMotion: false }).stopMotion).toBe(false);
    expect(DEFAULT_SETTINGS.highAngle).toEqual({ station: false, corridor: false, street: false });
    expect(sanitize({ highAngle: { street: true, corridor: 1 } }).highAngle).toEqual({ station: false, corridor: false, street: true });
  });
});
