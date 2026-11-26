// three.js side: renderer, camera, the current scene and its mover, plus colour application.
import * as THREE from 'three';
import type { CameraPose } from './camera-math';
import type { ResolvedColors } from './palette';
import type { BuiltPart } from './builder';
import type { SceneDef } from './scenes';

export interface SceneView {
  readonly canvas: HTMLCanvasElement;
  setSize(width: number, height: number): void;
  setScene(def: SceneDef): void;
  setColors(colors: ResolvedColors): void;
  /** Nose position of the mover, or null to hide it. */
  setMoverZ(z: number | null): void;
  render(pose: CameraPose): void;
  dispose(): void;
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
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1000);
  const background = new THREE.Color();
  scene.background = background;
  let parts: BuiltPart[] = [];
  let mover: BuiltPart | null = null;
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
    for (const part of parts) {
      scene.remove(part.group);
      disposePart(part);
    }
    parts = [];
    mover = null;
  };

  return {
    canvas,
    setSize(width, height) {
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
    },
    setScene(def) {
      clear();
      const statics = def.build();
      mover = def.mover ? def.mover.build() : null;
      parts = mover ? [statics, mover] : [statics];
      for (const part of parts) scene.add(part.group);
      if (lastColors) setColors(lastColors);
    },
    setColors,
    setMoverZ(z) {
      if (!mover) return;
      mover.group.visible = z !== null;
      if (z !== null) mover.group.position.z = z;
    },
    render(pose) {
      camera.fov = pose.fovDeg;
      camera.near = pose.near;
      camera.far = pose.far;
      camera.position.set(...pose.position);
      camera.lookAt(new THREE.Vector3(...pose.target));
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
    },
    dispose() {
      clear();
      renderer.dispose();
    },
  };
}
