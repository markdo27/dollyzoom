import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { RIM_GAIN, applyRim, rimAmountFor, rimWeight } from '../src/rim';
import { applyHaze } from '../src/haze';
import type { BuiltPart } from '../src/builder';

const toEye = new THREE.Vector3(0, 0, 1);

describe('rim light', () => {
  it('leaves faces looking at the camera alone and lights the tops', () => {
    expect(rimWeight(new THREE.Vector3(0, 0, 1), toEye)).toBe(0);
    expect(rimWeight(new THREE.Vector3(0, 1, 0), toEye)).toBeGreaterThan(0.9);
    // The side away from the light stays dark.
    expect(rimWeight(new THREE.Vector3(1, 0, 0), toEye)).toBe(0);
    expect(rimWeight(new THREE.Vector3(0, -1, 0), toEye)).toBe(0);
  });

  it('is stronger on the film looks and clamps odd input', () => {
    expect(rimAmountFor(0)).toBeCloseTo(RIM_GAIN.colour);
    expect(rimAmountFor(1)).toBeCloseTo(RIM_GAIN.noir);
    expect(rimAmountFor(5)).toBeCloseTo(RIM_GAIN.noir);
    expect(rimAmountFor(Number.NaN)).toBeCloseTo(RIM_GAIN.colour);
  });

  it('chains onto the haze hook, keeps the haze last and gets its own program key', () => {
    const mat = new THREE.MeshBasicMaterial();
    applyHaze(mat, 1);
    const hazeKey = mat.customProgramCacheKey();
    const part = { group: new THREE.Group(), materials: new Map([['wall', mat]]), lineMaterial: new THREE.LineBasicMaterial() } as unknown as BuiltPart;
    applyRim([part]);
    expect(mat.customProgramCacheKey()).toBe(`${hazeKey}-rim-v1`);
    const shader = {
      uniforms: {},
      vertexShader: 'void main() {\n#include <project_vertex>\n}',
      fragmentShader: 'void main() {\n#include <dithering_fragment>\n}',
    } as unknown as THREE.WebGLProgramParametersWithUniforms;
    mat.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
    expect(shader.vertexShader).toContain('vRimN = normalize(normalMatrix * normal)');
    expect(shader.vertexShader).toContain('vHazeZ');
    const frag = shader.fragmentShader;
    expect(frag.indexOf('rimAmount;')).toBeGreaterThan(-1);
    expect(frag.indexOf('hazeAt(vHazeZ)')).toBeGreaterThan(frag.indexOf('* rimAmount'));
    expect(Object.keys(shader.uniforms)).toEqual(expect.arrayContaining(['rimColor', 'rimAmount', 'rimDir', 'hazeColor']));
  });
});
