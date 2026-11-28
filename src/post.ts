// Post passes used by src/scene.ts when a lens look is on; the plain path skips all of this.
// - Tilt-shift miniature: a sharp band across the middle, blur growing toward the top and bottom,
//   plus a little extra colour and contrast so the set reads as a toy model. The blur curve
//   matches tiltBlurAt in src/lens-fx.ts.
// - Bloom: three's UnrealBloomPass on the linear frame; the slider goes through the eased curves in
//   src/post-curves.ts (strength, threshold, knee, radius, halation, highlight shoulder).
// - Grade: high-contrast 35mm monochrome for the noir palettes (or a colour grade when the tab
//   asks for it) with film halation, grain, scratches, gate flicker, vignette, split tone,
//   paper texture, lens fringing, motion trails, the twisted beat ghost (noirEchoAt) and
//   optional selective crimson for Noir Red.
// - Cinematic light (src/post-cine.ts): anamorphic streaks and a soft flare on bright practicals,
//   plus a filmic tone curve with a slight black lift where no grade runs.
// - Comic Print (optional, src/post-comic.ts): halftone, cel bands, ink outlines and hatching.
// - Ink bleed (optional): the graded frame printed as ink soaking into paper.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { AfterimagePass } from 'three/examples/jsm/postprocessing/AfterimagePass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { NOIR_MAX_ECHO, TILT_MAX_BLUR } from './lens-fx';
import { BLEED_SHADER, BLUR_SHADER, ECHO_ZOOM_MIN, GRADE_SHADER, INK_SHADER } from './post-shaders';
import { DEFAULT_POST, TONES, type PostSettings } from './post-settings';
import { BLOOM_RADIUS, BLOOM_STRENGTH, BLOOM_THRESHOLD, bloomResponse, shoulderKnee } from './post-curves';
import { bakeNoiseTile, NOISE_TILE } from './noise-tex';
import { CinePass } from './post-cine';
import { COMIC_SHADER } from './post-comic';
import { MOTION_BLUR_FLOOR, MOTION_BLUR_SHADER } from './post-motion';

export interface PostLook {
  /** Tilt-shift miniature, 0..1. */
  readonly tiltShift: number;
  /** Noir film look, 0..1. */
  readonly noir: number;
  /** Brightness of the noir beat ghost, from noirEchoAt. */
  readonly echo: number;
  /** When true (Noir Red), vivid crimson signal accents survive the monochrome conversion. */
  readonly selectiveColor?: boolean;
  /** Post Process tab values. */
  readonly post?: PostSettings;
  /** Eye-candy camera moves (src/cam-fx.ts): sideways and radial smear, and extra frame smear. */
  readonly blurX?: number;
  readonly blurRadial?: number;
  readonly smear?: number;
}

export interface PostChain {
  setSize(width: number, height: number): void;
  render(scene: THREE.Scene, camera: THREE.Camera, look: PostLook): void;
  dispose(): void;
}

/** True when the frame needs the composer at all; otherwise the plain antialiased path runs. */
export function postActive(look: PostLook): boolean {
  const p = look.post;
  return (
    look.tiltShift > 0 ||
    look.noir > 0 ||
    p?.colour === true ||
    (p?.cine ?? 0) > 0 ||
    (p?.comic ?? 0) > 0 ||
    Math.abs(look.blurX ?? 0) > MOTION_BLUR_FLOOR ||
    (look.blurRadial ?? 0) > MOTION_BLUR_FLOOR ||
    (look.smear ?? 0) > SMEAR_FLOOR
  );
}

/** Extra saturation and contrast at full strength. */
const MINI_SATURATION = 0.3;
const MINI_CONTRAST = 0.1;
const MSAA_SAMPLES = 4;
/** The beat ghost grows by this much as it fades. */
const ECHO_ZOOM_GROW = 0.11;
/** Colour palettes get a gentler tone curve than the noir S-curve. */
const COLOUR_CURVE = 0.45;
/** Ink reach in 1080p pixels at spread 0 and 1. */
const INK_REACH = { min: 10, max: 52 } as const;
/** Ink boils (re-seeds its wobble) every this many frames, like hand-redrawn animation. */
const INK_BOIL_FRAMES = 6;
const PAPER = new THREE.Vector3(0.93, 0.9, 0.83);
const INK = new THREE.Vector3(0.07, 0.065, 0.08);
/** Cinematic light at full strength: streak gain and flare glow gain. */
const CINE_STREAK = 0.55;
const CINE_GLOW = 0.32;
/** Where the film grade runs, its own bloom and halation already glow: the cine flare backs off. */
const GRADED_STREAK_KEEP = 0.6;
const GRADED_GLOW_KEEP = 0.3;
/** Under Comic Print the film grain and scratches mostly go: the outline pass would ink them. */
const COMIC_GRAIN_KEEP = 0.25;
/** Camera-move smear: the most of the old frame it keeps, and the level below which it is off. */
const SMEAR_MAX = 0.92;
const SMEAR_FLOOR = 0.01;

const unit = (v: number): number => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);

function makeNoiseTexture(): THREE.DataTexture {
  const tex = new THREE.DataTexture(bakeNoiseTile(), NOISE_TILE, NOISE_TILE, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

export function createPostChain(renderer: THREE.WebGLRenderer): PostChain {
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: MSAA_SAMPLES });
  const composer = new EffectComposer(renderer, target);
  composer.setPixelRatio(1);
  const renderPass = new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera());
  const across = new ShaderPass(BLUR_SHADER);
  const down = new ShaderPass(BLUR_SHADER);
  down.uniforms.dir.value.set(0, 1);
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), BLOOM_STRENGTH, BLOOM_RADIUS, BLOOM_THRESHOLD);
  // The high pass knee (smoothWidth) is not a constructor option; typed loosely in @types/three.
  const bloomKnee = (bloom.highPassUniforms as Record<string, THREE.IUniform<number>>).smoothWidth;
  const trails = new AfterimagePass(DEFAULT_POST.trails);
  const grade = new ShaderPass(GRADE_SHADER);
  const ink = new ShaderPass(INK_SHADER);
  const bleed = new ShaderPass(BLEED_SHADER);
  const cine = new CinePass();
  const comic = new ShaderPass(COMIC_SHADER);
  const motion = new ShaderPass(MOTION_BLUR_SHADER);
  // Cine reads the raw lamps before bloom, so the noir halos never feed its streaks.
  const passes = [renderPass, across, down, motion, cine, bloom, new OutputPass(), trails, grade, comic, ink, bleed];
  for (const pass of passes) composer.addPass(pass);
  // Baked lazily: the plain colour path never pays for it.
  let noise: THREE.DataTexture | null = null;
  let frame = 0;
  // The trail buffer keeps whatever it last saw; it restarts clean when it switches back on.
  let trailsOn = false;
  const resPasses = [across, down, grade, comic, ink, bleed];
  const toneHigh = new THREE.Vector3();
  const toneShadow = new THREE.Vector3();

  return {
    setSize(width, height) {
      composer.setSize(width, height);
      for (const pass of resPasses) pass.uniforms.resolution.value.set(width, height);
    },
    render(scene, camera, look) {
      const p = look.post ?? DEFAULT_POST;
      const a = unit(look.tiltShift);
      const n = unit(look.noir);
      const graded = p.colour ? 1 : n;
      if (!noise) {
        noise = makeNoiseTexture();
        for (const pass of [grade, comic, ink, bleed]) pass.uniforms.tNoise.value = noise;
      }
      renderPass.scene = scene;
      renderPass.camera = camera;
      // Passes that would do nothing are switched off; the composer sends the last live one to screen.
      across.enabled = down.enabled = a > 0;
      for (const pass of [across, down]) pass.uniforms.strength.value = a * TILT_MAX_BLUR;
      // The miniature grade runs once, on the second pass.
      down.uniforms.saturation.value = 1 + MINI_SATURATION * a;
      down.uniforms.contrast.value = 1 + MINI_CONTRAST * a;

      // With the colour grade on, the noir share of a palette fade decides how grey it goes.
      const mono = p.colour ? n : 1;
      // Eased bloom: it grows gently, then gets pickier (threshold and knee rise, radius tightens)
      // so the top of the slider is a strong glow on real lights instead of a white smear.
      const glow = bloomResponse(p.bloom, mono);
      bloom.enabled = graded > 0 && p.bloom > 0;
      bloom.strength = glow.strength * graded;
      bloom.radius = glow.radius;
      bloom.threshold = glow.threshold;
      bloomKnee.value = glow.knee;

      // Streaks and flares on every look; the tone curve only where no grade already shapes tone.
      const c = unit(p.cine);
      cine.enabled = c > 0;
      cine.setLevels({
        streak: CINE_STREAK * c * (1 - (1 - GRADED_STREAK_KEEP) * graded),
        glow: CINE_GLOW * c * (1 - (1 - GRADED_GLOW_KEEP) * graded),
        tone: c * (1 - graded),
      });

      const comicAmount = unit(p.comic);
      comic.enabled = comicAmount > 0;
      comic.uniforms.amount.value = comicAmount;
      comic.uniforms.mono.value = n;
      comic.uniforms.dotSize.value = p.comicDot;
      const grainKeep = 1 - (1 - COMIC_GRAIN_KEEP) * comicAmount;

      const along = Number.isFinite(look.blurX) ? (look.blurX as number) : 0;
      const radial = Number.isFinite(look.blurRadial) ? Math.max(0, look.blurRadial as number) : 0;
      motion.enabled = Math.abs(along) > MOTION_BLUR_FLOOR || radial > MOTION_BLUR_FLOOR;
      motion.uniforms.along.value = along;
      motion.uniforms.radial.value = radial;

      const smear = SMEAR_MAX * unit(look.smear ?? 0);
      const damp = Math.max(graded > 0 ? p.trails * graded : 0, smear);
      const wantTrails = damp > SMEAR_FLOOR;
      trails.enabled = wantTrails;
      trails.uniforms.damp.value = wantTrails && !trailsOn ? 0 : damp;
      trailsOn = wantTrails;

      grade.enabled = graded > 0;
      const echo = Number.isFinite(look.echo) ? Math.max(0, look.echo) : 0;
      const echoNorm = Math.min(1, echo / NOIR_MAX_ECHO);
      const u = grade.uniforms;
      u.amount.value = graded;
      u.mono.value = mono;
      u.echo.value = echo;
      u.echoZoom.value = ECHO_ZOOM_MIN + ECHO_ZOOM_GROW * (1 - echoNorm);
      // Slight alternating twist on each beat echo so the ghost feels dreamlike and disorienting.
      u.echoAngle.value = echoNorm > 0.01 ? 0.045 * (1 - echoNorm) * (frame % 2 === 0 ? 1 : -1) : 0;
      u.selective.value = look.selectiveColor ? 1 : 0;
      u.halation.value = glow.halation;
      u.halationFloor.value = glow.halationFloor;
      u.shoulder.value = shoulderKnee(p.bloom, p.fog);
      u.curve.value = p.contrast * (COLOUR_CURVE + (1 - COLOUR_CURVE) * mono);
      u.exposure.value = p.exposure;
      u.saturation.value = p.saturation;
      u.vignette.value = p.vignette;
      u.flicker.value = p.flicker;
      u.scratches.value = p.scratches * grainKeep;
      u.grain.value = p.grain * grainKeep;
      u.grainSize.value = p.grainSize;
      u.paper.value = p.texture;
      u.aberration.value = p.aberration;
      const tone = TONES[p.tone];
      const toneMix = p.tone === 'neutral' ? 0 : p.toneAmount;
      u.toneAmount.value = toneMix;
      u.toneShadow.value.set(...tone.shadow);
      u.toneHigh.value.set(...tone.high);

      const inkOn = graded > 0 && p.ink > 0.001;
      ink.enabled = bleed.enabled = inkOn;
      if (inkOn) {
        const boil = Math.floor(frame / INK_BOIL_FRAMES);
        const sx = ((boil * 0.618034) % 1) * 7.3;
        const sy = ((boil * 0.414214) % 1) * 5.1;
        ink.uniforms.seed.value.set(sx, sy);
        bleed.uniforms.seed.value.set(sx, sy);
        bleed.uniforms.amount.value = p.ink * graded;
        bleed.uniforms.radius.value = INK_REACH.min + (INK_REACH.max - INK_REACH.min) * p.inkSpread;
        toneHigh.set(...tone.high).multiplyScalar(0.94);
        toneShadow.set(...tone.shadow).multiplyScalar(0.3);
        bleed.uniforms.paperColour.value.copy(PAPER).lerp(toneHigh, toneMix);
        bleed.uniforms.inkColour.value.copy(INK).lerp(toneShadow, toneMix);
      }

      frame = (frame + 1) % 9973;
      u.seed.value = (frame * 0.6180339) % 1;
      composer.render();
    },
    dispose() {
      composer.dispose();
      target.dispose();
      for (const pass of [across, down, motion, bloom, cine, trails, grade, comic, ink, bleed]) pass.dispose();
      noise?.dispose();
    },
  };
}
