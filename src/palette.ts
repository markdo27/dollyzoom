// Flat colour palettes. Every surface in the station names one of these keys.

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
];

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
