import { describe, expect, test } from 'vitest';
import { COLOUR_COUNT, NOIR_INDEX, PALETTES, PALETTE_KEYS, blendPalettes, isFilm, mixHex, paletteBlendAt } from '../src/palette';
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

  test('classic noir is strictly greyscale and film palettes sit after all colour palettes', () => {
    expect(NOIR_INDEX).toBe(COLOUR_COUNT);
    const noir = PALETTES[NOIR_INDEX];
    expect(noir.id).toBe('noir');
    expect(isFilm(NOIR_INDEX)).toBe(true);
    const shades = [noir.line, ...PALETTE_KEYS.map((k) => noir.colors[k])];
    for (const c of shades) expect(grey(c)).toBe(true);
    expect(Math.min(...shades.map((c) => c & 0xff))).toBeLessThan(0x20);
    expect(Math.max(...shades.map((c) => c & 0xff))).toBeGreaterThan(0xe0);

    // Noir Red keeps every key grey except the crimson signal accent.
    const noirRedIndex = PALETTES.findIndex((p) => p.id === 'noir-red');
    expect(noirRedIndex).toBeGreaterThan(NOIR_INDEX);
    expect(isFilm(noirRedIndex)).toBe(true);
    const red = PALETTES[noirRedIndex];
    expect(grey(red.colors.signal)).toBe(false);
    for (const k of PALETTE_KEYS) if (k !== 'signal') expect(grey(red.colors[k])).toBe(true);
  });

  test('picked by hand any film palette stays on screen with the film look at full', () => {
    for (const idx of [NOIR_INDEX, PALETTES.length - 1]) {
      for (const b of [0, 7.5, 8, 31.9, 100]) {
        expect(paletteBlendAt(b, { everyBeats: 8, fadeBeats: 1, start: idx })).toEqual({ from: idx, to: idx, t: 0, noir: 1 });
      }
    }
  });

  test('the colour cycle never wanders into any film palette', () => {
    for (let b = 0; b < 200; b += 0.25) {
      const p = paletteBlendAt(b, { everyBeats: 8, fadeBeats: 1, start: 0 });
      expect(p.from).toBeLessThan(COLOUR_COUNT);
      expect(p.to).toBeLessThan(COLOUR_COUNT);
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
    expect(DEFAULT_SETTINGS.tiltShift.rooftop).toBe(0);
    expect(DEFAULT_SETTINGS.tiltShift.alley).toBe(0);
    expect(DEFAULT_SETTINGS.tiltShift.cybercity).toBe(0);
    const s = sanitize({ tiltShift: { street: 4, corridor: -1, station: 'x', rooftop: 0.5, alley: 0.25, cybercity: 0.8 } });
    expect(s.tiltShift).toEqual({ street: 1, corridor: 0, station: 0, rooftop: 0.5, alley: 0.25, cybercity: 0.8, market: 0, tube: 0, benthanh: 0, workshop: 0 });
    expect(sanitize({ tiltShift: null }).tiltShift).toEqual(DEFAULT_SETTINGS.tiltShift);
  });
  test('story partner dancer is on by default and only a boolean turns it off', () => {
    expect(DEFAULT_SETTINGS.partner).toBe(true);
    expect(sanitize({ partner: false }).partner).toBe(false);
    expect(sanitize({ partner: 'off' }).partner).toBe(true);
    expect(sanitize({}).partner).toBe(true);
  });
  test('stop-motion, danceStyle, story motion and high angle sanitize cleanly', () => {
    expect(DEFAULT_SETTINGS.stopMotion).toBe(false);
    expect(DEFAULT_SETTINGS.danceStyle).toBe('cool');
    expect(sanitize({ danceStyle: 'street' }).danceStyle).toBe('street');
    expect(sanitize({ danceStyle: 'disco' }).danceStyle).toBe('cool');
    expect(sanitize({ stopMotion: 'no' }).stopMotion).toBe(false);
    expect(sanitize({ stopMotion: false }).stopMotion).toBe(false);
    expect(sanitize({ motion: 'story', recordBeats: 128 }).motion).toBe('story');
    expect(sanitize({ recordBeats: 128 }).recordBeats).toBe(128);
    expect(DEFAULT_SETTINGS.highAngle).toEqual({
      station: false,
      corridor: false,
      street: false,
      rooftop: false,
      alley: false,
      cybercity: false,
      market: false,
      tube: false,
      benthanh: false,
      workshop: false,
    });
    expect(sanitize({ highAngle: { street: true, rooftop: true, alley: true, cybercity: true, corridor: 1 } }).highAngle).toEqual({
      station: false,
      corridor: false,
      street: true,
      rooftop: true,
      alley: true,
      cybercity: true,
      market: false,
      tube: false,
      benthanh: false,
      workshop: false,
    });
  });
});
