// Flat colour palettes. Every surface in the station names one of these keys.
import { paletteAt, type PaletteBlend } from './timeline';

export const PALETTE_KEYS = [
  'wall', 'tile', 'tileAlt', 'floor', 'slab', 'stairs', 'pillar', 'accent', 'yellow',
  'ceiling', 'beam', 'light', 'dark', 'track', 'sleeper', 'rail', 'trainBody', 'trainWindow',
  'trainSkirt', 'door', 'glass', 'sign', 'poster',
] as const;

export type PaletteKey = (typeof PALETTE_KEYS)[number];

export interface Palette {
  readonly id: string;
  readonly name: string;
  readonly line: number;
  readonly colors: Readonly<Record<PaletteKey, number>>;
}

export const PALETTES: readonly Palette[] = [
  {
    id: 'metro',
    name: 'Metro tím',
    line: 0x1d2126,
    colors: {
      wall: 0xe4e7f1, tile: 0xdde1ee, tileAlt: 0xb4b0a6, floor: 0xa3b7cc, slab: 0x3a3e43,
      stairs: 0x4c5058, pillar: 0xf0f1f6, accent: 0x5b56e8, yellow: 0xf0d343,
      ceiling: 0x8d9298, beam: 0x6b7077, light: 0xffffff, dark: 0x141819, track: 0x3a3e44,
      sleeper: 0x5d6268, rail: 0x9aa0a6, trainBody: 0xc8cbd2, trainWindow: 0x2a2e35,
      trainSkirt: 0x4a44d2, door: 0x3d4148, glass: 0x707780, sign: 0xf5f5f1, poster: 0x2f3338,
    },
  },
  {
    id: 'blueprint',
    name: 'Bản vẽ xanh',
    line: 0x13222b,
    colors: {
      wall: 0xaacdcc, tile: 0xa3c8c8, tileAlt: 0x9bc2c4, floor: 0x9dc3c6, slab: 0x3f98c9,
      stairs: 0xa4c9c9, pillar: 0xb2d3d2, accent: 0x8fc1d9, yellow: 0xb6c48f,
      ceiling: 0xa2c7c7, beam: 0x8fb9bc, light: 0xd2e8e8, dark: 0x3f98c9, track: 0xa7cbcb,
      sleeper: 0x9cc2c3, rail: 0x8db6b9, trainBody: 0xb6d5d4, trainWindow: 0xa8cccb,
      trainSkirt: 0x3f98c9, door: 0x8fb7ba, glass: 0xa9cdcc, sign: 0xc7e1e0, poster: 0x3f98c9,
    },
  },
  {
    id: 'ink',
    name: 'Giấy mực',
    line: 0x111111,
    colors: {
      wall: 0xf2eee4, tile: 0xefeadf, tileAlt: 0xe2dccd, floor: 0xebe6da, slab: 0x111111,
      stairs: 0xe6e0d2, pillar: 0xf6f3ea, accent: 0xe2412b, yellow: 0xe2412b,
      ceiling: 0xe9e4d8, beam: 0xdcd6c7, light: 0xffffff, dark: 0x111111, track: 0xe4dfd2,
      sleeper: 0xd9d3c4, rail: 0xc9c2b2, trainBody: 0xf6f3ea, trainWindow: 0x111111,
      trainSkirt: 0xe2412b, door: 0x1b1b1b, glass: 0xe9e4d8, sign: 0xffffff, poster: 0x111111,
    },
  },
  {
    // Black and white with hard contrast; picking it also turns on the film look (grain, glow, ghost).
    id: 'noir',
    name: 'Noir (đen trắng, hạt phim)',
    line: 0x050505,
    colors: {
      wall: 0xe8e8e8, tile: 0xd2d2d2, tileAlt: 0x8c8c8c, floor: 0x6e6e6e, slab: 0x1a1a1a,
      stairs: 0x3c3c3c, pillar: 0xf6f6f6, accent: 0x2a2a2a, yellow: 0xfafafa,
      ceiling: 0x5a5a5a, beam: 0x444444, light: 0xffffff, dark: 0x080808, track: 0x262626,
      sleeper: 0x4a4a4a, rail: 0xb4b4b4, trainBody: 0xdedede, trainWindow: 0x101010,
      trainSkirt: 0x1e1e1e, door: 0x161616, glass: 0x9a9a9a, sign: 0xffffff, poster: 0x0e0e0e,
    },
  },
];

/** Noir is a look rather than a colour: it sits last and the colour cycle skips it. */
export const NOIR_INDEX = PALETTES.findIndex((p) => p.id === 'noir');

export interface PaletteState extends PaletteBlend {
  /** Strength of the noir film look, 0..1. */
  readonly noir: number;
}

/**
 * Palette on screen at a beat. Noir picked by hand holds for good; any colour palette cycles
 * through the colour palettes only, so the film look never switches itself on.
 */
export function paletteBlendAt(
  beats: number,
  s: { readonly everyBeats: number; readonly fadeBeats: number; readonly start: number },
): PaletteState {
  if (s.start === NOIR_INDEX) return { from: NOIR_INDEX, to: NOIR_INDEX, t: 0, noir: 1 };
  return { ...paletteAt(beats, { ...s, count: NOIR_INDEX }), noir: 0 };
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
