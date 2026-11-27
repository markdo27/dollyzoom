// Small easing and beat-shape helpers shared by the dance styles (src/dance.ts and the style
// modules it pulls in). Pure numbers, no imports, so style modules never form an import cycle.

/** Ground covered on a plain walking beat, metres. */
export const STEP = 0.7;

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smooth = (t: number): number => t * t * (3 - 2 * t);
export const clamp01 = (t: number): number => Math.min(1, Math.max(0, t));

/** 1 on the beat, 0 half way between beats. */
export function hit(phase: number): number {
  const c = (1 + Math.cos(2 * Math.PI * phase)) / 2;
  return c * c;
}

/** Share of a beat a snap takes to reach full strength: fast enough to read as a hit, never a one-frame pop. */
const SNAP_ATTACK = 0.07;

/** Sharper snap that locks hard on the beat for pop-lock/street styles; continuous at the beat line. */
export function snap(phase: number): number {
  if (phase < SNAP_ATTACK) return smooth(phase / SNAP_ATTACK);
  return Math.exp(-7.4 * (phase - SNAP_ATTACK));
}
