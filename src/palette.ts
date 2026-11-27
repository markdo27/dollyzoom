// Flat colour palettes. Every surface in a scene names one of these keys.
import { paletteAt, type PaletteBlend } from './timeline';

export const PALETTE_KEYS = [
  'wall', 'tile', 'tileAlt', 'floor', 'slab', 'stairs', 'pillar', 'accent', 'yellow',
  'ceiling', 'beam', 'light', 'dark', 'track', 'sleeper', 'rail', 'trainBody', 'trainWindow',
  'trainSkirt', 'door', 'glass', 'sign', 'poster', 'signal',
] as const;

export type PaletteKey = (typeof PALETTE_KEYS)[number];

export interface Palette {
  readonly id: string;
  readonly name: string;
  readonly line: number;
  readonly colors: Readonly<Record<PaletteKey, number>>;
  /**
   * A film look rather than a colour: picking it turns on the noir pass (grain, haze, beams, rain).
   * Film palettes sit after every colour palette and the colour cycle never visits them.
   */
  readonly film?: boolean;
}

const NOIR_COLORS: Readonly<Record<PaletteKey, number>> = {
  wall: 0x9c9c9c, tile: 0x7c7c7c, tileAlt: 0x585858, floor: 0x4c4c4c, slab: 0x161616,
  stairs: 0x262626, pillar: 0xc8c8c8, accent: 0x1e1e1e, yellow: 0xeaeaea,
  ceiling: 0x383838, beam: 0x2c2c2c, light: 0xffffff, dark: 0x070707, track: 0x181818,
  sleeper: 0x343434, rail: 0x9e9e9e, trainBody: 0xb8b8b8, trainWindow: 0x0d0d0d,
  trainSkirt: 0x181818, door: 0x141414, glass: 0x6e6e6e, sign: 0xf4f4f4, poster: 0x0e0e0e,
  signal: 0xc8c8c8,
};

export const PALETTES: readonly Palette[] = [
  {
    id: 'metro',
    name: 'Metro violet',
    line: 0x1d2126,
    colors: {
      wall: 0xe4e7f1, tile: 0xdde1ee, tileAlt: 0xb4b0a6, floor: 0xa3b7cc, slab: 0x3a3e43,
      stairs: 0x4c5058, pillar: 0xf0f1f6, accent: 0x5b56e8, yellow: 0xf0d343,
      ceiling: 0x8d9298, beam: 0x6b7077, light: 0xffffff, dark: 0x141819, track: 0x3a3e44,
      sleeper: 0x5d6268, rail: 0x9aa0a6, trainBody: 0xc8cbd2, trainWindow: 0x2a2e35,
      trainSkirt: 0x4a44d2, door: 0x3d4148, glass: 0x707780, sign: 0xf5f5f1, poster: 0x2f3338,
      signal: 0xff3d5a,
    },
  },
  {
    id: 'blueprint',
    name: 'Blueprint',
    line: 0x13222b,
    colors: {
      wall: 0xaacdcc, tile: 0xa3c8c8, tileAlt: 0x9bc2c4, floor: 0x9dc3c6, slab: 0x3f98c9,
      stairs: 0xa4c9c9, pillar: 0xb2d3d2, accent: 0x8fc1d9, yellow: 0xb6c48f,
      ceiling: 0xa2c7c7, beam: 0x8fb9bc, light: 0xd2e8e8, dark: 0x3f98c9, track: 0xa7cbcb,
      sleeper: 0x9cc2c3, rail: 0x8db6b9, trainBody: 0xb6d5d4, trainWindow: 0xa8cccb,
      trainSkirt: 0x3f98c9, door: 0x8fb7ba, glass: 0xa9cdcc, sign: 0xc7e1e0, poster: 0x3f98c9,
      signal: 0x13222b,
    },
  },
  {
    id: 'ink',
    name: 'Ink on paper',
    line: 0x111111,
    colors: {
      wall: 0xf2eee4, tile: 0xefeadf, tileAlt: 0xe2dccd, floor: 0xebe6da, slab: 0x111111,
      stairs: 0xe6e0d2, pillar: 0xf6f3ea, accent: 0xe2412b, yellow: 0xe2412b,
      ceiling: 0xe9e4d8, beam: 0xdcd6c7, light: 0xffffff, dark: 0x111111, track: 0xe4dfd2,
      sleeper: 0xd9d3c4, rail: 0xc9c2b2, trainBody: 0xf6f3ea, trainWindow: 0x111111,
      trainSkirt: 0xe2412b, door: 0x1b1b1b, glass: 0xe9e4d8, sign: 0xffffff, poster: 0x111111,
      signal: 0xe2412b,
    },
  },
  {
    // Black and white with hard contrast; picking it also turns on the film look.
    id: 'noir',
    name: 'Noir (black and white, film grain)',
    line: 0x050505,
    colors: NOIR_COLORS,
    film: true,
  },
  {
    // The same film, with one colour left alive: the dancer's scarf, the neon, the exit signs.
    id: 'noir-red',
    name: 'Noir Red (one spot colour)',
    line: 0x050505,
    colors: { ...NOIR_COLORS, signal: 0xe0141e },
    film: true,
  },
];

/** First film palette; kept as a name for the classic noir. */
export const NOIR_INDEX = PALETTES.findIndex((p) => p.id === 'noir');
/** Colour palettes come first; the cycle only walks these. */
export const COLOUR_COUNT = PALETTES.filter((p) => !p.film).length;

export const isFilm = (index: number): boolean => PALETTES[index]?.film === true;

export interface PaletteState extends PaletteBlend {
  /** Strength of the noir film look, 0..1. */
  readonly noir: number;
}

/**
 * Palette on screen at a beat. A film palette picked by hand holds for good; any colour palette
 * cycles through the colour palettes only, so the film look never switches itself on.
 */
export function paletteBlendAt(
  beats: number,
  s: { readonly everyBeats: number; readonly fadeBeats: number; readonly start: number },
): PaletteState {
  if (isFilm(s.start)) return { from: s.start, to: s.start, t: 0, noir: 1 };
  return { ...paletteAt(beats, { ...s, count: COLOUR_COUNT }), noir: 0 };
}

/** Blend two 0xRRGGBB colours channel by channel. */
export function mixHex(a: number, b: number, t: number): number {
  const k = t < 0 ? 0 : t > 1 ? 1 : t;
  const ch = (shift: number): number => {
    const x = (a >> shift) & 0xff;
    const y = (b >> shift) & 0xff;
    return Math.round(x + (y - x) * k) << shift;
  };
  return ch(16) | ch(8) | ch(0);
}

export interface ResolvedColors {
  readonly line: number;
  readonly colors: Readonly<Record<PaletteKey, number>>;
}

export function blendPalettes(from: Palette, to: Palette, t: number): ResolvedColors {
  const colors = {} as Record<PaletteKey, number>;
  for (const key of PALETTE_KEYS) colors[key] = mixHex(from.colors[key], to.colors[key], t);
  return { line: mixHex(from.line, to.line, t), colors };
}
