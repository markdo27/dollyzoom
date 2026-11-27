// Response curves for the Bloom and Fog sliders (0..2). Pure numbers, no three.js, so they are
// unit tested and shared by the post chain, the atmosphere and the haze.
//
// Design: slider 1 is the reference look (the old linear values at 1 are kept exactly). Below 1
// the response starts gently (v^gamma); above 1 a quadratic shoulder keeps the slope continuous
// at 1 and lands flat on `top` at 2, so the last part of the slider refines the look instead of
// piling on more light. Bloom also gets pickier as it grows (threshold and knee rise, the
// radius tightens), so only real lights bloom; a soft highlight shoulder in the grade takes what
// still adds up past white.

export const SLIDER_MAX = 2;
const GAMMA = 1.2;

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const finite = (v: number, fallback: number): number => (Number.isFinite(v) ? v : fallback);

/** Smoothstep 0..1 between edges a and b. */
export function smooth(a: number, b: number, v: number): number {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Eased slider response on 0..2: 0 at 0, exactly 1 at 1, `top` at 2.
 * Above 1 the shoulder is 1 + (top - 1) * (1 - (1 - x)^p) with p = gamma / (top - 1): the slope
 * matches v^gamma at 1 and runs out flat at 2. `top` is held to (1, 1 + gamma] so p >= 1.
 */
export function easeSlider(v: number, top: number, gamma = GAMMA): number {
  const s = clamp(finite(v, 1), 0, SLIDER_MAX);
  if (s <= 1) return s ** gamma;
  const x = s - 1;
  const rise = clamp(top, 1.01, 1 + gamma) - 1;
  return 1 + rise * (1 - (1 - x) ** (gamma / rise));
}

/** How far a slider sits into its upper half (1..2), smoothed: 0 at or below 1, 1 at 2. */
export function upper(v: number): number {
  return smooth(1, SLIDER_MAX, finite(v, 1));
}

/** Bloom strength at slider 1 (UnrealBloomPass). */
export const BLOOM_STRENGTH = 0.32;
export const BLOOM_RADIUS = 0.55;
/** Noir threshold: the grey set stays below it, signs and lamps (0.8+) bloom. */
export const BLOOM_THRESHOLD = 0.62;
/** UnrealBloomPass default high pass knee (smoothWidth). */
export const BLOOM_KNEE = 0.01;
/**
 * Colour palettes are pale (walls 0.8 to 0.9 linear), so only true emitters may bloom: white
 * lights at 1.0 and the signs and neon, which are driven above 1.
 */
const COLOUR_THRESHOLD = 0.9;
const COLOUR_KNEE = 0.08;
/** Colour palettes: display level above the old halation floors where walls stop halating. */
const COLOUR_HALATION_FLOOR = 0.25;

export interface BloomResponse {
  /** UnrealBloomPass strength. */
  readonly strength: number;
  /** Linear luminance where bloom starts. */
  readonly threshold: number;
  /** Width of the soft knee above the threshold. */
  readonly knee: number;
  /** UnrealBloomPass radius, 0..1. */
  readonly radius: number;
  /** Film halation multiplier in the grade. */
  readonly halation: number;
  /** Extra display level a pixel needs before it halates (0 = the old 0.68 / 0.72 floors). */
  readonly halationFloor: number;
}

/** `mono` is the noir share of the grade: 1 for the film palettes, 0 for a colour palette. */
export function bloomResponse(bloom: number, mono = 1): BloomResponse {
  const hot = upper(bloom);
  const m = clamp(finite(mono, 1), 0, 1);
  const mix = (colour: number, noir: number): number => colour + (noir - colour) * m;
  return {
    strength: BLOOM_STRENGTH * easeSlider(bloom, 1.55),
    threshold: mix(COLOUR_THRESHOLD + 0.06 * hot, BLOOM_THRESHOLD + 0.2 * hot),
    knee: mix(COLOUR_KNEE + 0.04 * hot, BLOOM_KNEE + 0.16 * hot),
    radius: BLOOM_RADIUS - 0.13 * hot,
    halation: easeSlider(bloom, 1.4),
    halationFloor: mix(COLOUR_HALATION_FLOOR, 0) + 0.12 * hot,
  };
}

export interface FogResponse {
  /** Light shaft opacity multiplier. */
  readonly shafts: number;
  /** Rain opacity multiplier. */
  readonly rain: number;
  /**
   * Depth haze shape, 0..1: the share of the haze ramp bent from t to t*t. Above 0 the first
   * stretch behind the aim plane stays clearer (dancer, front cut) while the far end still
   * reaches full haze.
   */
  readonly hazeClear: number;
}

export function fogResponse(fog: number): FogResponse {
  const f = clamp(finite(fog, 1), 0, SLIDER_MAX);
  return {
    shafts: easeSlider(f, 1.5),
    rain: f <= 0 ? 0 : 0.5 + 0.5 * easeSlider(f, 1.5),
    hazeClear: 0.65 * upper(f),
  };
}

/** Grade highlight shoulder knee at the defaults: values below it pass untouched. */
export const SHOULDER_KNEE = 0.9;
const SHOULDER_KNEE_MIN = 0.62;

/**
 * Highlight shoulder knee in display space for the grade. The more light the sliders pile on
 * above their reference (bloom and fog past 1), the lower the knee, so halos roll off softly
 * instead of clipping into flat white.
 */
export function shoulderKnee(bloom: number, fog: number): number {
  const load = clamp(0.65 * upper(bloom) + 0.35 * upper(fog), 0, 1);
  return SHOULDER_KNEE - (SHOULDER_KNEE - SHOULDER_KNEE_MIN) * load;
}

/** Reference shoulder (matches the GLSL): identity below the knee, then an exponential roll-off to 1. */
export function shoulder(v: number, knee: number): number {
  if (v <= knee) return v;
  const room = 1 - knee;
  return knee + room * (1 - Math.exp(-(v - knee) / room));
}
