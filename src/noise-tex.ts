// A tileable noise tile baked once on the CPU, for the grade texture and the ink bleed passes.
// Shaders sample it instead of computing noise: the D3D11 compiler behind ANGLE inlines every
// helper call, so procedural noise called from many sites can crash it (see the inkbleed repo).
//   R, G: soft cloudy noise (edge wobble vector, bleed reach jitter, mottle)
//   B:    paper fibres (long thin streaks)
//   A:    fine tooth (paper grain, pigment granulation)

export const NOISE_TILE = 256;

function lattice(seed: number): (x: number, y: number) => number {
  return (x, y) => {
    let h = (x * 374761393 + y * 668265263 + seed * 982451653) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967295;
  };
}

const smooth = (t: number): number => t * t * (3 - 2 * t);

/** Value noise that wraps every `period` cells, sampled at (u, v) in cell units. */
function valueNoise(rand: (x: number, y: number) => number, u: number, v: number, period: number): number {
  const x0 = Math.floor(u);
  const y0 = Math.floor(v);
  const fx = smooth(u - x0);
  const fy = smooth(v - y0);
  const wrap = (n: number): number => ((n % period) + period) % period;
  const a = rand(wrap(x0), wrap(y0));
  const b = rand(wrap(x0 + 1), wrap(y0));
  const c = rand(wrap(x0), wrap(y0 + 1));
  const d = rand(wrap(x0 + 1), wrap(y0 + 1));
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

/** Fractal sum of tileable value noise, normalised to 0..1. */
function fbm(seed: number, x: number, y: number, size: number, basePeriod: number, octaves: number, sx = 1, sy = 1): number {
  let sum = 0;
  let amp = 1;
  let total = 0;
  let period = basePeriod;
  for (let o = 0; o < octaves; o++) {
    const rand = lattice(seed + o * 101);
    const px = Math.max(1, Math.round(period * sx));
    const py = Math.max(1, Math.round(period * sy));
    // Anisotropic periods give streaks, but each axis still wraps on a whole number of cells.
    const v = valueNoise((cx, cy) => rand(cx % px, cy % py), (x / size) * px, (y / size) * py, Math.max(px, py) * 64);
    sum += v * amp;
    total += amp;
    amp *= 0.5;
    period *= 2;
  }
  return sum / total;
}

const toByte = (v: number): number => Math.max(0, Math.min(255, Math.round(v * 255)));

/** Contrast stretch around 0.5 so the fbm uses the full byte range. */
const stretch = (v: number, k: number): number => 0.5 + (v - 0.5) * k;

/** RGBA bytes, NOISE_TILE x NOISE_TILE, tileable on both axes. Deterministic. */
export function bakeNoiseTile(size: number = NOISE_TILE): Uint8Array {
  const out = new Uint8Array(size * size * 4);
  const fine = lattice(7);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      out[i] = toByte(stretch(fbm(11, x, y, size, 4, 5), 2.2));
      out[i + 1] = toByte(stretch(fbm(23, x, y, size, 4, 5), 2.2));
      // Fibres: long along x, thin across y.
      out[i + 2] = toByte(stretch(fbm(37, x, y, size, 4, 4, 1, 12), 2.6));
      const tooth = 0.55 * fine(x, y) + 0.45 * fbm(53, x, y, size, 32, 3);
      out[i + 3] = toByte(stretch(tooth, 1.6));
    }
  }
  return out;
}
