import { describe, expect, test } from 'vitest';
import { PALETTES, PALETTE_KEYS, blendPalettes, mixHex } from '../src/palette';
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
