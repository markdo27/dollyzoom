// Post Process settings: cinematic light, the film grade, bloom, fog, grain, texture and the
// optional ink bleed and Comic Print looks.
// Kept apart from settings.ts so the grade can grow without crowding the main settings.

export type ToneId = 'neutral' | 'sepia' | 'selenium' | 'cyano' | 'teal-orange' | 'gold';
export const TONE_IDS: readonly ToneId[] = ['neutral', 'sepia', 'selenium', 'cyano', 'teal-orange', 'gold'];

export const TONE_NAMES: Readonly<Record<ToneId, string>> = {
  neutral: 'Neutral',
  sepia: 'Sepia',
  selenium: 'Selenium (cool violet)',
  cyano: 'Cyanotype (blue)',
  'teal-orange': 'Teal & orange',
  gold: 'Gold',
};

type Rgb = readonly [number, number, number];

/** Split tone per tone id: the colour the shadows take and the colour the highlights take. */
export const TONES: Readonly<Record<ToneId, { readonly shadow: Rgb; readonly high: Rgb }>> = {
  neutral: { shadow: [1, 1, 1], high: [1, 1, 1] },
  sepia: { shadow: [0.62, 0.42, 0.26], high: [1, 0.93, 0.8] },
  selenium: { shadow: [0.52, 0.4, 0.56], high: [0.95, 0.96, 1] },
  cyano: { shadow: [0.12, 0.32, 0.62], high: [0.86, 0.95, 1] },
  'teal-orange': { shadow: [0.16, 0.48, 0.55], high: [1, 0.84, 0.64] },
  gold: { shadow: [0.45, 0.36, 0.22], high: [1, 0.9, 0.62] },
};

export interface PostSettings {
  /** Also grade the colour palettes (off = only the noir palettes get the film look). */
  readonly colour: boolean;
  /** Glow around lights: bloom pass strength and film halation, 0..2. */
  readonly bloom: number;
  /** Depth haze and light shafts, 0..2. */
  readonly fog: number;
  readonly grain: number;
  /** Grain clump size in pixels at 720p. */
  readonly grainSize: number;
  /** Tone curve strength, 0 (flat) .. 2 (hard). */
  readonly contrast: number;
  /** Stops, -1..1. */
  readonly exposure: number;
  /** Colour palettes only, 0 (grey) .. 2. */
  readonly saturation: number;
  readonly tone: ToneId;
  readonly toneAmount: number;
  readonly vignette: number;
  /** Motion trails: share of the old frame kept each frame, 0..0.95. */
  readonly trails: number;
  readonly flicker: number;
  readonly scratches: number;
  /** Paper / emulsion texture over the frame, 0..1. */
  readonly texture: number;
  /** Lens colour fringing toward the corners, 0..1. */
  readonly aberration: number;
  /** Ink bleed print look, 0 = off .. 1 = full ink on paper. */
  readonly ink: number;
  /** How far the ink travels into the paper, 0..1. */
  readonly inkSpread: number;
  /**
   * Cinematic light, 0 = the original flat frame .. 1: light pools under lamps, shafts, a follow
   * spot and backlight on the dancer, depth haze, lamp streaks and glow, a filmic tone curve.
   */
  readonly cine: number;
  /** Comic Print look, 0 = off .. 1: halftone screens, cel bands, ink outlines, hatching, paper. */
  readonly comic: number;
  /** Halftone dot cell size in pixels at 1080p. */
  readonly comicDot: number;
  /** Comic Print animates on twos: the set and dancers hold every other frame (12 fps). */
  readonly comicTwos: boolean;
}

export const DEFAULT_POST: PostSettings = {
  colour: false,
  bloom: 1,
  fog: 1,
  grain: 1,
  grainSize: 1.4,
  contrast: 1,
  exposure: 0,
  saturation: 1,
  tone: 'neutral',
  toneAmount: 0.7,
  vignette: 1,
  trails: 0.78,
  flicker: 1,
  scratches: 1,
  texture: 0,
  aberration: 0,
  ink: 0,
  inkSpread: 0.5,
  cine: 1,
  comic: 0,
  comicDot: 7,
  comicTwos: true,
};

type NumericKey = { [K in keyof PostSettings]: PostSettings[K] extends number ? K : never }[keyof PostSettings];
export type PostNumericKey = NumericKey;

/** Slider range and step for every numeric post setting. */
export const POST_RANGES: Readonly<Record<NumericKey, { readonly min: number; readonly max: number; readonly step: number }>> = {
  bloom: { min: 0, max: 2, step: 0.05 },
  fog: { min: 0, max: 2, step: 0.05 },
  grain: { min: 0, max: 2, step: 0.05 },
  grainSize: { min: 1, max: 4, step: 0.1 },
  contrast: { min: 0, max: 2, step: 0.05 },
  exposure: { min: -1, max: 1, step: 0.05 },
  saturation: { min: 0, max: 2, step: 0.05 },
  toneAmount: { min: 0, max: 1, step: 0.05 },
  vignette: { min: 0, max: 2, step: 0.05 },
  trails: { min: 0, max: 0.95, step: 0.01 },
  flicker: { min: 0, max: 2, step: 0.05 },
  scratches: { min: 0, max: 2, step: 0.05 },
  texture: { min: 0, max: 1, step: 0.05 },
  aberration: { min: 0, max: 1, step: 0.05 },
  ink: { min: 0, max: 1, step: 0.05 },
  inkSpread: { min: 0, max: 1, step: 0.05 },
  cine: { min: 0, max: 1, step: 0.05 },
  comic: { min: 0, max: 1, step: 0.05 },
  comicDot: { min: 3, max: 16, step: 0.5 },
};

export const NUMERIC_POST_KEYS = Object.keys(POST_RANGES) as NumericKey[];

const clampTo = (v: unknown, key: NumericKey): number => {
  const { min, max } = POST_RANGES[key];
  if (typeof v !== 'number' || !Number.isFinite(v)) return DEFAULT_POST[key];
  return Math.round(Math.min(max, Math.max(min, v)) * 100) / 100;
};

/** Accepts anything and returns valid post settings. */
export function sanitizePost(raw: unknown): PostSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const nums = Object.fromEntries(NUMERIC_POST_KEYS.map((k) => [k, clampTo(r[k], k)])) as Record<NumericKey, number>;
  return {
    ...nums,
    colour: typeof r.colour === 'boolean' ? r.colour : DEFAULT_POST.colour,
    comicTwos: typeof r.comicTwos === 'boolean' ? r.comicTwos : DEFAULT_POST.comicTwos,
    tone: TONE_IDS.includes(r.tone as ToneId) ? (r.tone as ToneId) : DEFAULT_POST.tone,
  };
}

export interface PostPreset {
  readonly id: string;
  readonly name: string;
  readonly values: Partial<PostSettings>;
}

/** One click looks. Each starts from the defaults, so a preset never inherits a stray slider. */
export const POST_PRESETS: readonly PostPreset[] = [
  { id: 'default', name: 'Default (film noir)', values: {} },
  {
    id: 'silver',
    name: 'Clean 35mm silver',
    values: { grain: 0.55, grainSize: 1.1, scratches: 0.3, flicker: 0.4, contrast: 1.15, bloom: 0.8, trails: 0.6 },
  },
  {
    id: 'old-reel',
    name: 'Old reel (sepia)',
    values: { tone: 'sepia', toneAmount: 0.85, grain: 1.6, grainSize: 2, scratches: 2, flicker: 2, texture: 0.55, vignette: 1.5, contrast: 1.2 },
  },
  {
    id: 'ink',
    name: 'Ink bleed',
    values: { ink: 1, inkSpread: 0.6, texture: 0.6, grain: 0.5, scratches: 0, flicker: 0.3, trails: 0.55, bloom: 0.4, fog: 0.7 },
  },
  {
    id: 'cyan-dream',
    name: 'Cyanotype dream',
    values: { tone: 'cyano', toneAmount: 0.9, bloom: 1.5, fog: 1.4, grain: 0.8, aberration: 0.35, contrast: 0.85 },
  },
  {
    id: 'neon-haze',
    name: 'Neon haze (colour palettes too)',
    values: { colour: true, bloom: 1.6, fog: 1.4, grain: 0.6, scratches: 0, flicker: 0.2, trails: 0.5, saturation: 1.2, aberration: 0.3, contrast: 0.9 },
  },
  {
    id: 'comic',
    name: 'Comic Print',
    values: { comic: 1, comicDot: 7, comicTwos: true, trails: 0.3, scratches: 0, flicker: 0, grain: 0.3, vignette: 0.6, bloom: 0.8 },
  },
];

/** True when the set and dancers should step on twos (hold every other frame) for Comic Print. */
export function comicOnTwos(post: PostSettings): boolean {
  return post.comic > 0 && post.comicTwos;
}

export function applyPreset(id: string): PostSettings {
  const preset = POST_PRESETS.find((p) => p.id === id);
  return sanitizePost({ ...DEFAULT_POST, ...(preset?.values ?? {}) });
}
