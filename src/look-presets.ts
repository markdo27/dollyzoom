// Named looks for the Look tab: one click sets palette, palette cycle, miniature and film grade
// together, so the defaults stay clean and the stacked effects are a choice rather than a start.
import { NOIR_INDEX, PALETTES } from './palette';
import { applyPreset } from './post-settings';
import { sameValue } from './same-value';
import type { Settings } from './settings';

export type LookId = 'clean' | 'toy' | 'stop-motion' | 'noir' | 'neon' | 'old-reel' | 'ink' | 'comic';

export interface Look {
  readonly id: LookId;
  readonly name: string;
  readonly desc: string;
  readonly palette: number;
  readonly paletteEvery: number;
  /** Tilt-shift for the current scene, 0 = off. */
  readonly tiltShift: number;
  readonly stopMotion: boolean;
  /** Post Process preset id. */
  readonly post: string;
}

const paletteIndex = (id: string, fallback: number): number => {
  const i = PALETTES.findIndex((p) => p.id === id);
  return i >= 0 ? i : fallback;
};

export const LOOKS: readonly Look[] = [
  { id: 'clean', name: 'Clean', desc: 'Flat colour, soft film grade, nothing else.', palette: 0, paletteEvery: 0, tiltShift: 0, stopMotion: false, post: 'default' },
  { id: 'toy', name: 'Toy town', desc: 'Tilt-shift blur makes the set read as a model.', palette: 0, paletteEvery: 0, tiltShift: 0.7, stopMotion: false, post: 'default' },
  { id: 'stop-motion', name: 'Stop-motion', desc: 'The model town moves at 12 frames a second.', palette: 0, paletteEvery: 0, tiltShift: 0.7, stopMotion: true, post: 'silver' },
  { id: 'noir', name: 'Film noir', desc: 'Black and white, grain, haze and light beams.', palette: NOIR_INDEX, paletteEvery: 0, tiltShift: 0, stopMotion: false, post: 'default' },
  { id: 'neon', name: 'Neon club', desc: 'Palettes change every 8 beats under a neon haze.', palette: 0, paletteEvery: 8, tiltShift: 0, stopMotion: false, post: 'neon-haze' },
  { id: 'old-reel', name: 'Old reel', desc: 'Sepia print with scratches and projector flicker.', palette: NOIR_INDEX, paletteEvery: 0, tiltShift: 0, stopMotion: false, post: 'old-reel' },
  { id: 'ink', name: 'Ink', desc: 'Ink soaking into paper, with a hand-drawn wobble.', palette: paletteIndex('ink', 0), paletteEvery: 0, tiltShift: 0, stopMotion: false, post: 'ink' },
  { id: 'comic', name: 'Comic', desc: 'Halftone dots and bold outlines, animated on twos.', palette: 0, paletteEvery: 0, tiltShift: 0, stopMotion: false, post: 'comic' },
];

/** The settings patch a look applies. Tilt-shift changes only for the scene on screen. */
export function lookPatch(id: LookId, s: Settings): Partial<Settings> {
  const look = LOOKS.find((l) => l.id === id);
  if (!look) return {};
  return {
    palette: look.palette,
    paletteEvery: look.paletteEvery,
    tiltShift: { ...s.tiltShift, [s.scene]: look.tiltShift },
    stopMotion: look.stopMotion,
    post: applyPreset(look.post),
  };
}

/** The look the current settings match exactly, if any, so its button can show as picked. */
export function currentLook(s: Settings): LookId | null {
  for (const look of LOOKS) {
    const p = lookPatch(look.id, s);
    const same =
      p.palette === s.palette &&
      p.paletteEvery === s.paletteEvery &&
      p.tiltShift?.[s.scene] === s.tiltShift[s.scene] &&
      // Stop-motion only shows with the miniature on, so it only counts then.
      (look.tiltShift <= 0 || p.stopMotion === s.stopMotion) &&
      sameValue(p.post, s.post);
    if (same) return look.id;
  }
  return null;
}
