// three.js side: renderer, camera, the current scene and its mover, plus colour application.
import * as THREE from 'three';
import type { CameraPose } from './camera-math';
import type { ResolvedColors } from './palette';
import type { BuiltPart } from './builder';
import type { SceneDef } from './scenes';
import { buildPerson, type PersonRig } from './scenes/person';
import { danceAt } from './dance';
import { createPostChain } from './post';

export interface SceneView {
  readonly canvas: HTMLCanvasElement;
  setSize(width: number, height: number): void;
  setScene(def: SceneDef): void;
  setColors(colors: ResolvedColors): void;
  /** Nose position of the mover, or null to hide it. */
  setMoverZ(z: number | null): void;
  /** Shows the person used by the vertigo shot, dancing to the beat position given. */
  setSubject(visible: boolean, beats: number): void;
  render(pose: CameraPose, fx?: LensFrame): void;
  dispose(): void;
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
}

const VIEW_AXIS = new THREE.Vector3(0, 0, 1);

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
  let subject: PersonRig | null = null;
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
  };

  const clear = (): void => {
    for (const r of roots) scene.remove(r);
    for (const part of parts) disposePart(part);
    roots = [];
    parts = [];
    mover = null;
    subject = null;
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
      subject = buildPerson(def.vertigo.subject);
      subject.root.visible = false;
      const solids = mover ? [statics, mover] : [statics];
      parts = [...solids, ...subject.parts];
      roots = [...solids.map((s) => s.group), subject.root];
      for (const r of roots) scene.add(r);
      if (lastColors) setColors(lastColors);
    },
    setColors,
    setMoverZ(z) {
      if (!mover) return;
      mover.group.visible = z !== null;
      if (z !== null) mover.group.position.z = z;
    },
    setSubject(visible, beats) {
      if (!subject) return;
      subject.root.visible = visible;
      if (visible) subject.pose(danceAt(beats));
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
      const look = { tiltShift: fx.tiltShift ?? 0, noir: fx.noir ?? 0, echo: fx.echo ?? 0 };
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
