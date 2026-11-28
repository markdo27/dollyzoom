import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { exportScene, glbName } from '../src/gltf-export';

describe('glTF export', () => {
  it('names the file after the scene, dancer and beat', () => {
    expect(glbName('benthanh', 'classic', 33.7)).toBe('dolly-swing-benthanh-classic-beat33.glb');
    expect(glbName('Bến Thành!', '', Number.NaN)).toBe('dolly-swing-b-n-th-nh-x-beat0.glb');
  });

  it('copies visible objects with their world place, drops shader effects and adds the camera', () => {
    const solid = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    const parent = new THREE.Group();
    parent.position.set(0, 0, -5);
    const root = new THREE.Group();
    root.position.set(2, 0, 0);
    parent.add(root);
    root.add(solid);
    const beam = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.ShaderMaterial());
    root.add(beam);
    const hidden = new THREE.Group();
    hidden.visible = false;
    const cam = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 200);
    cam.position.set(0, 1.6, 10);

    const out = exportScene([root, hidden], cam);
    expect(out.children.length).toBe(2);
    const copy = out.children[0];
    expect(copy.position.toArray()).toEqual([2, 0, -5]);
    expect(copy.children[0].visible).toBe(true);
    expect(copy.children[1].visible).toBe(false);
    // The live scene is untouched.
    expect(beam.visible).toBe(true);
    const outCam = out.children[1] as THREE.PerspectiveCamera;
    expect(outCam.isPerspectiveCamera).toBe(true);
    expect(outCam.fov).toBe(40);
    expect(outCam.position.toArray()).toEqual([0, 1.6, 10]);
  });
});
