// Output sizes and default tuning.

export type Aspect = '16:9' | '9:16' | '1:1';

/** Output canvas size per aspect. Scene framing (what the camera sees) lives with each scene. */
export const OUTPUTS: Readonly<Record<Aspect, { readonly width: number; readonly height: number }>> = {
  '16:9': { width: 1280, height: 720 },
  '9:16': { width: 720, height: 1280 },
  '1:1': { width: 1080, height: 1080 },
};

export const DEFAULTS = {
  bpm: 90,
  minFov: 1.2,
  maxFov: 84,
  easePower: 4,
  moveFraction: 0.3,
  paletteEvery: 0,
  paletteFade: 1,
  recordBeats: 16,
} as const;

/** Lens range of the vertigo shot: never fully flat, never fisheye. */
export const VERTIGO_FOV = { min: 12, max: 78 } as const;

