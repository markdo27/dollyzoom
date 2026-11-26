// three.js side: renderer, camera, the current scene, its mover, travelling dancers, noir
// depth haze and atmospheric light beams/rain, plus colour application.
import * as THREE from 'three';
import type { CameraPose } from './camera-math';
import type { ResolvedColors } from './palette';
import type { BuiltPart } from './builder';
import type { SceneDef } from './scenes';
import { buildPerson, type PersonRig } from './scenes/person';
import type { Performer } from './performer';
import { createPostChain } from './post';
import { hazeUniforms } from './haze';
import { createAtmosphere, type Atmosphere } from './atmosphere';

export interface CastFrame {
  readonly lead: Performer | null;
  readonly follower: Performer | null;
  readonly groundY: number;
  readonly beats: number;
}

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
  render(pose: CameraPose, fx?: LensFrame): void;
  dispose(): void;
}

const VIEW_AXIS = new THREE.Vector3(0, 0, 1);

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
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const post = createPostChain(renderer);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1000);
  const background = new THREE.Color();
  scene.background = background;
  let parts: BuiltPart[] = [];
  let mover: BuiltPart | null = null;
  let lead: PersonRig | null = null;
  let follower: PersonRig | null = null;
  let atmosphere: Atmosphere | null = null;
  let sceneDepth = 80;
  /** Groups added straight to the scene (rig limbs hang below these). */
  let roots: THREE.Object3D[] = [];
  let lastColors: ResolvedColors | null = null;

  const setColors = (c: ResolvedColors): void => {
    lastColors = c;
    for (const part of parts) {
      for (const [key, mat] of part.materials) mat.color.setHex(c.colors[key], THREE.SRGBColorSpace);
      part.lineMaterial.color.setHex(c.line, THREE.SRGBColorSpace);
    }
    background.setHex(c.colors.dark, THREE.SRGBColorSpace);
    hazeUniforms.hazeColor.value.setHex(c.colors.dark, THREE.SRGBColorSpace);
  };

  const clear = (): void => {
    for (const r of roots) scene.remove(r);
    for (const part of parts) disposePart(part);
    if (lead) disposeObject(lead.root);
    if (follower) disposeObject(follower.root);
    atmosphere?.dispose();
    roots = [];
    parts = [];
    mover = null;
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
      lead = buildPerson('lead');
      follower = buildPerson('shadow');
      lead.root.visible = false;
      follower.root.visible = false;
      atmosphere = createAtmosphere(def);
      sceneDepth = Math.max(40, Math.abs(def.bounds[5] - def.bounds[4]));
      const solids = mover ? [statics, mover] : [statics];
      parts = [...solids, ...lead.parts, ...follower.parts];
      roots = [...solids.map((s) => s.group), lead.root, follower.root, atmosphere.group];
      for (const r of roots) scene.add(r);
      if (lastColors) setColors(lastColors);
    },
    setColors,
    setMoverZ(z) {
      if (!mover) return;
      mover.group.visible = z !== null;
      if (z !== null) mover.group.position.z = z;
    },
    setCast({ lead: leadP, follower: followerP, groundY, beats }) {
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
      // No rotation: the camera always faces -z; the off-axis frustum does the "tilt".
      const f = pose.frustum;
      camera.fov = pose.fovDeg;
      camera.near = pose.near;
      camera.far = pose.far;
      camera.position.set(...pose.position);
      camera.quaternion.setFromAxisAngle(VIEW_AXIS, fx.roll ?? 0);
      camera.projectionMatrix.makePerspective(f.left, f.right, f.top, f.bottom, pose.near, pose.far);
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();

      const noir = fx.noir ?? 0;
      const aimZ = fx.aimZ ?? 0;
      const selectiveColor = fx.selectiveColor === true;
      // Depth haze: softens far architecture into dark mist behind the aim plane during Noir.
      hazeUniforms.hazeAmount.value = noir;
      hazeUniforms.hazeAimZ.value = aimZ;
      hazeUniforms.hazeNear.value = Math.min(14, sceneDepth * 0.1);
      hazeUniforms.hazeFar.value = Math.min(125, sceneDepth * 0.78);
      atmosphere?.update({ noir, selectiveColor, beats: fx.beats ?? 0, aimZ });

      const look = { tiltShift: fx.tiltShift ?? 0, noir, echo: fx.echo ?? 0, selectiveColor };
      // With no look on, the plain path keeps the original antialiased output exactly.
      if (look.tiltShift > 0 || look.noir > 0) post.render(scene, camera, look);
      else renderer.render(scene, camera);
    },
    dispose() {
      clear();
      post.dispose();
      renderer.dispose();
    },
  };
}
