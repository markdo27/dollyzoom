// three.js side: renderer, camera, the current scene, its mover, travelling dancers, depth haze,
// atmospheric light beams/rain, cinematic stage light (src/lighting.ts), plus colour application.
import * as THREE from 'three';
import type { CameraPose } from './camera-math';
import type { ResolvedColors } from './palette';
import type { BuiltPart } from './builder';
import type { SceneDef } from './scenes';
import { DEFAULT_DANCER, buildPerson, type DancerId, type PersonRig } from './scenes/person';
import { createSignage, type Signage } from './signage';
import { createStage, type PerformanceFrame } from './conductor/stage';
import type { Performer } from './performer';
import { createPostChain, postActive } from './post';
import type { PostSettings } from './post-settings';
import { hazeUniforms } from './haze';
import { createAtmosphere, type Atmosphere } from './atmosphere';
import { createStageLights, type StageLights } from './lighting';
import { buildExtra, type ExtraRig } from './scenes/extra-rig';
import { createSky } from './sky';
import { applyRim, rimAmountFor, rimUniforms } from './rim';
import { exportScene, writeGlb } from './gltf-export';

export interface CastFrame {
  readonly lead: Performer | null;
  readonly follower: Performer | null;
  readonly groundY: number;
  readonly beats: number;
  /** Camera spot and view direction on the ground plane: extras right in front of the lens hide. */
  readonly eye?: { readonly x: number; readonly z: number; readonly fx: number; readonly fz: number };
  /** Show the scene's secondary characters (default true). */
  readonly extras?: boolean;
}

/** Extras nearer the lens than this, metres in depth, are hidden so they never fill the frame. */
const EXTRA_NEAR = 1.5;

export interface LensFrame {
  /** Turns the camera about its own axis, radians. */
  readonly roll?: number;
  /** Tilt-shift miniature strength, 0 (off) to 1. */
  readonly tiltShift?: number;
  /** Noir film look strength, 0 (off) to 1. */
  readonly noir?: number;
  /** Noir beat ghost brightness (noirEchoAt). */
  readonly echo?: number;
  /** Preserves vivid crimson signal accents in Noir Red. */
  readonly selectiveColor?: boolean;
  /** Aim plane world z, used by the noir depth haze and rain wrap. */
  readonly aimZ?: number;
  /** Beat clock for atmospheric light pulses and rain fall. */
  readonly beats?: number;
  readonly performance?: PerformanceFrame;
  /** Post Process tab values (grade, bloom, fog, ink). */
  readonly post?: PostSettings;
  /** Story orbit: the camera turns about +y by this, radians (see src/orbit.ts). */
  readonly yaw?: number;
  /** 0..1 orbit weight: the haze also covers the set in front of the aim plane. */
  readonly orbit?: number;
  /** Eye-candy camera moves (src/cam-fx.ts): sideways and radial smear, and frame smear. */
  readonly blurX?: number;
  readonly blurRadial?: number;
  readonly smear?: number;
}

export interface SceneView {
  readonly canvas: HTMLCanvasElement;
  setSize(width: number, height: number): void;
  setScene(def: SceneDef): void;
  setColors(colors: ResolvedColors): void;
  /** Nose position of the mover, or null to hide it. */
  setMoverZ(z: number | null): void;
  /** Places the travelling lead dancer and optional shadow follower. */
  setCast(cast: CastFrame): void;
  /** Swaps the dancer model, keeping both rigs' visibility. */
  setDancer(id: DancerId): void;
  /** Text for the four sign slots (empty string = dark sign). */
  setSigns(texts: readonly string[]): void;
  render(pose: CameraPose, fx?: LensFrame): void;
  /** The set, cast and signs as they stand on the last rendered frame, with its camera, as a .glb. */
  exportGlb(): Promise<ArrayBuffer>;
  dispose(): void;
}

const VIEW_AXIS = new THREE.Vector3(0, 0, 1);
const UP_AXIS = new THREE.Vector3(0, 1, 0);
const rollTurn = new THREE.Quaternion();
/** Depth haze on colour palettes when the colour grade is on (noir gets the full 1). */
const COLOUR_HAZE = 0.55;
/** Aerial perspective from the cinematic light on colour palettes: haze share at full strength. */
const CINE_HAZE = 0.26;
/** How far the colour-palette haze lifts from the dark key toward the floor tone (distant air). */
const CINE_AIR_LIFT = 0.35;
/** How far the lead's rim light leans from the palette's light toward its floor colour. */
const RIM_TINT = 0.25;

function disposeObject(obj: THREE.Object3D): void {
  obj.traverse((o) => {
    if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) {
      o.geometry.dispose();
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      mats.forEach((m) => m.dispose());
    }
  });
}

function disposePart(part: BuiltPart): void {
  part.group.traverse((o) => {
    if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) o.geometry.dispose();
  });
  part.materials.forEach((m) => m.dispose());
  part.lineMaterial.dispose();
}

export function createSceneView(canvas: HTMLCanvasElement): SceneView {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: false });
  renderer.setPixelRatio(1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const post = createPostChain(renderer);
  const scene = new THREE.Scene();
  let performanceStage: ReturnType<typeof createStage> | undefined;
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1000);
  const background = new THREE.Color();
  scene.background = background;
  const sky = createSky();
  const skyFloor = new THREE.Color();
  scene.add(sky.mesh);
  let parts: BuiltPart[] = [];
  let mover: BuiltPart | null = null;
  let moverLength = 0;
  let moverSpan: [number, number] | null = null;
  let extras: ExtraRig[] = [];
  let lead: PersonRig | null = null;
  let follower: PersonRig | null = null;
  let atmosphere: Atmosphere | null = null;
  let stage: StageLights | null = null;
  let leadSpot: { x: number; z: number } | null = null;
  let castGroundY = 0;
  const hazeDark = new THREE.Color();
  const hazeAir = new THREE.Color();
  let sceneDepth = 80;
  /** Groups added straight to the scene (rig limbs hang below these). */
  let roots: THREE.Object3D[] = [];
  let lastColors: ResolvedColors | null = null;
  let dancer: DancerId = DEFAULT_DANCER;
  let signage: Signage | null = null;
  let signTexts: readonly string[] = [];

  /** The scene's own parts (set and mover), which take the scene's film key scale. */
  let sceneParts = new Set<BuiltPart>();
  let filmKeys: SceneDef['filmKeys'] = undefined;
  /** Noir strength the film key scale was last applied at. */
  let filmApplied = 0;

  const setColors = (c: ResolvedColors): void => {
    lastColors = c;
    for (const part of parts) {
      const keys = sceneParts.has(part) ? filmKeys : undefined;
      for (const [key, mat] of part.materials) {
        mat.color.setHex(c.colors[key], THREE.SRGBColorSpace);
        const k = keys?.[key];
        if (k !== undefined && filmApplied > 0) mat.color.multiplyScalar(1 + (k - 1) * filmApplied);
      }
      part.lineMaterial.color.setHex(c.line, THREE.SRGBColorSpace);
    }
    background.setHex(c.colors.dark, THREE.SRGBColorSpace);
    hazeDark.setHex(c.colors.dark, THREE.SRGBColorSpace);
    hazeAir.setHex(c.colors.floor, THREE.SRGBColorSpace).lerp(hazeDark, 1 - CINE_AIR_LIFT);
    hazeUniforms.hazeColor.value.copy(hazeDark);
    sky.setColors(hazeDark, skyFloor.setHex(c.colors.floor, THREE.SRGBColorSpace));
    // The rim takes the palette's light, warmed a little toward its floor so it sits in the set.
    rimUniforms.rimColor.value.setHex(c.colors.light, THREE.SRGBColorSpace).lerp(skyFloor, RIM_TINT);
    signage?.setColors(c);
    stage?.setColors(c);
  };

  const clear = (): void => {
    for (const r of roots) scene.remove(r);
    for (const part of parts) disposePart(part);
    if (lead) disposeObject(lead.root);
    if (follower) disposeObject(follower.root);
    for (const e of extras) disposeObject(e.root);
    atmosphere?.dispose();
    stage?.dispose();
    stage = null;
    signage?.dispose();
    performanceStage?.dispose();
    performanceStage = undefined;
    signage = null;
    roots = [];
    parts = [];
    sceneParts = new Set();
    filmKeys = undefined;
    mover = null;
    moverSpan = null;
    extras = [];
    lead = null;
    follower = null;
    atmosphere = null;
  };

  return {
    canvas,
    setSize(width, height) {
      renderer.setSize(width, height, false);
      post.setSize(width, height);
      camera.aspect = width / height;
    },
    setScene(def) {
      clear();
      const statics = def.build();
      mover = def.mover ? def.mover.build() : null;
      moverLength = def.mover?.length ?? 0;
      extras = (def.extras ?? []).map(buildExtra);
      for (const e of extras) e.root.visible = false;
      lead = buildPerson('lead', dancer);
      applyRim(lead.parts);
      follower = buildPerson('shadow', dancer);
      lead.root.visible = false;
      follower.root.visible = false;
      atmosphere = createAtmosphere(def);
      stage = createStageLights(def);
      leadSpot = null;
      sceneDepth = Math.max(40, Math.abs(def.bounds[5] - def.bounds[4]));
      const solids = mover ? [statics, mover] : [statics];
      parts = [...solids, ...lead.parts, ...follower.parts, ...extras.flatMap((e) => e.parts)];
      sceneParts = new Set(solids);
      filmKeys = def.filmKeys;
      signage = createSignage(def.signs ?? []);
      signage.setTexts(signTexts);
      roots = [...solids.map((s) => s.group), lead.root, follower.root, ...extras.map((e) => e.root), atmosphere.group, stage.group, signage.group];
      for (const r of roots) scene.add(r);
      if (lastColors) setColors(lastColors);
    },
    setColors,
    setDancer(id) {
      if (id === dancer) return;
      dancer = id;
      if (!lead || !follower) return;
      const old = [lead, follower];
      const next = [buildPerson('lead', id), buildPerson('shadow', id)];
      applyRim(next[0].parts);
      const oldParts = new Set(old.flatMap((r) => r.parts));
      const oldRoots = new Set<THREE.Object3D>(old.map((r) => r.root));
      old.forEach((rig, i) => {
        next[i].root.visible = rig.root.visible;
        scene.remove(rig.root);
        for (const part of rig.parts) disposePart(part);
        disposeObject(rig.root);
      });
      parts = [...parts.filter((p) => !oldParts.has(p)), ...next[0].parts, ...next[1].parts];
      roots = [...roots.filter((r) => !oldRoots.has(r)), next[0].root, next[1].root];
      [lead, follower] = next;
      scene.add(lead.root, follower.root);
      if (lastColors) setColors(lastColors);
    },
    exportGlb() {
      const shaded = new Set<THREE.Object3D>([atmosphere?.group, stage?.group].filter((g): g is THREE.Group => g !== undefined));
      return writeGlb(exportScene(roots.filter((r) => !shaded.has(r)), camera));
    },
    setSigns(texts) {
      signTexts = [...texts];
      signage?.setTexts(signTexts);
    },
    setMoverZ(z) {
      if (!mover) return;
      mover.group.visible = z !== null;
      if (z !== null) mover.group.position.z = z;
      moverSpan = z === null ? null : [z - moverLength, z];
    },
    setCast({ lead: leadP, follower: followerP, groundY, beats, eye, extras: showExtras = true }) {
      leadSpot = leadP ? { x: leadP.x, z: leadP.z } : null;
      const world = { lead: leadSpot, mover: moverSpan };
      for (const e of extras) {
        if (showExtras) e.apply(beats, world);
        const depth = eye ? (e.at.x - eye.x) * eye.fx + (e.at.z - eye.z) * eye.fz : Infinity;
        e.root.visible = showExtras && depth > EXTRA_NEAR;
      }
      castGroundY = groundY;
      if (lead) {
        lead.root.visible = leadP !== null;
        if (leadP) lead.apply(leadP, groundY, beats);
      }
      if (follower) {
        follower.root.visible = followerP !== null;
        if (followerP) follower.apply(followerP, groundY, beats);
      }
    },
    render(pose, fx = {}) {
      // The camera faces -z (the off-axis frustum does the "tilt"), unless Story's orbit turns it.
      const f = pose.frustum;
      camera.fov = pose.fovDeg;
      camera.near = pose.near;
      camera.far = pose.far;
      camera.position.set(...pose.position);
      camera.quaternion.setFromAxisAngle(UP_AXIS, fx.yaw ?? 0);
      camera.quaternion.multiply(rollTurn.setFromAxisAngle(VIEW_AXIS, fx.roll ?? 0));
      camera.projectionMatrix.makePerspective(f.left, f.right, f.top, f.bottom, pose.near, pose.far);
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      if (fx.performance) {
        performanceStage ??= createStage(scene);
        performanceStage.update(camera, leadSpot, fx.performance);
      } else if (performanceStage) {
        performanceStage.dispose();
        performanceStage = undefined;
      }


      const noir = fx.noir ?? 0;
      if (Math.abs(noir - filmApplied) > 0.001) {
        filmApplied = noir;
        if (filmKeys && lastColors) setColors(lastColors);
      }
      const aimZ = fx.aimZ ?? 0;
      const selectiveColor = fx.selectiveColor === true;
      // Depth haze: softens far architecture into dark mist behind the aim plane during Noir
      // (and on colour palettes when the Post Process grade is on). Above 1 the fog slider pulls
      // the mist closer instead of overshooting its colour.
      const fog = fx.post?.fog ?? 1;
      const cine = Math.min(1, Math.max(0, fx.post?.cine ?? 0));
      const hazeBase = Math.max(noir, fx.post?.colour ? COLOUR_HAZE : cine * CINE_HAZE);
      // Colour palettes thin toward a lighter air tone instead of sinking into the dark key.
      hazeUniforms.hazeColor.value.copy(hazeDark).lerp(hazeAir, cine * (1 - noir));
      const closer = fog > 1 ? 1 / (1 + (fog - 1) * 1.3) : 1;
      hazeUniforms.hazeAmount.value = hazeBase * Math.min(1, fog);
      hazeUniforms.hazeAimZ.value = aimZ;
      hazeUniforms.hazeBack.value = Math.min(1, Math.max(0, fx.orbit ?? 0));
      hazeUniforms.hazeNear.value = Math.min(14, sceneDepth * 0.1) * closer;
      hazeUniforms.hazeFar.value = Math.min(125, sceneDepth * 0.78) * closer;
      atmosphere?.update({ noir, cine, selectiveColor, beats: fx.beats ?? 0, aimZ, fog });
      stage?.update({ cine, noir, aimZ, lead: leadSpot, groundY: castGroundY });
      rimUniforms.rimAmount.value = rimAmountFor(noir);
      signage?.update(fx.beats ?? 0);

      const look = {
        tiltShift: fx.tiltShift ?? 0,
        noir,
        echo: fx.echo ?? 0,
        selectiveColor,
        post: fx.post,
        blurX: fx.blurX,
        blurRadial: fx.blurRadial,
        smear: fx.smear,
      };
      // With no look on, the plain path keeps the original antialiased output exactly.
      if (postActive(look)) post.render(scene, camera, look);
      else renderer.render(scene, camera);
    },
    dispose() {
      clear();
      sky.dispose();
      post.dispose();
      renderer.dispose();
    },
  };
}
