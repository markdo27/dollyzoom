// glTF export: the set, the dancers and the locals as they stand on this frame, plus the camera, in
// one .glb that Blender, Unity or any 3D viewer opens. The flat palette colours go out as unlit
// materials. Screen-space effects (sky, haze, light beams, rain) live in shaders and stay behind.
import * as THREE from 'three';

/** File name for an export: scene, dancer and the frame's beat, safe on every file system. */
export function glbName(sceneId: string, dancer: string, beat: number): string {
  const clean = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'x';
  const b = Number.isFinite(beat) ? Math.max(0, Math.floor(beat)) : 0;
  return `dolly-swing-${clean(sceneId)}-${clean(dancer)}-beat${b}.glb`;
}

/**
 * Copies what will be exported into a fresh scene: world transforms baked in, hidden objects and
 * shader-only effects left out, so the exporter never meets a material it cannot write.
 */
export function exportScene(objects: readonly THREE.Object3D[], camera: THREE.PerspectiveCamera | null): THREE.Scene {
  const out = new THREE.Scene();
  out.name = 'Dolly Swing';
  for (const obj of objects) {
    if (!obj.visible) continue;
    obj.updateWorldMatrix(true, true);
    const copy = obj.clone(true);
    copy.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.material && [mesh.material].flat().some((m) => (m as THREE.ShaderMaterial).isShaderMaterial)) o.visible = false;
    });
    obj.matrixWorld.decompose(copy.position, copy.quaternion, copy.scale);
    out.add(copy);
  }
  if (camera) {
    const cam = new THREE.PerspectiveCamera(camera.fov, camera.aspect, camera.near, camera.far);
    cam.name = 'Dolly Swing camera';
    camera.updateWorldMatrix(true, false);
    camera.matrixWorld.decompose(cam.position, cam.quaternion, cam.scale);
    out.add(cam);
  }
  return out;
}

/** Writes the scene as a binary glTF. The exporter loads on first use, so it costs nothing until then. */
export async function writeGlb(scene: THREE.Scene): Promise<ArrayBuffer> {
  const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js');
  const result = await new GLTFExporter().parseAsync(scene, { binary: true, onlyVisible: true });
  if (!(result instanceof ArrayBuffer)) throw new Error('The exporter did not return a binary file.');
  return result;
}
