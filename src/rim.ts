// Rim light on the lead dancer: a cool-to-warm edge light from behind and above, so the figure lifts
// off a busy set even in the flat telephoto shot. The figures are flat-coloured boxes, so the rim
// lands on whole faces: the tops (hat, shoulders) and the side turned toward the light glow, the
// faces looking at the camera stay their palette colour. Screen-blended, so a pale palette never
// clips to white. Shares the haze hook: the rim goes in first and the haze still covers it.
import * as THREE from 'three';
import type { BuiltPart } from './builder';

/** Rim strength on colour palettes and on the noir film. */
export const RIM_GAIN = { colour: 0.34, noir: 0.5 } as const;
/** Light direction in view space (toward the light): behind the figure, above, a little left. */
const RIM_DIR = new THREE.Vector3(-0.55, 0.7, -0.45).normalize();

export const rimUniforms = {
  rimColor: { value: new THREE.Color(1, 1, 1) },
  rimAmount: { value: RIM_GAIN.colour as number },
  rimDir: { value: RIM_DIR.clone() },
};

/**
 * Rim weight for a face, as the shader works it out (kept in TS for tests).
 * `n` and `toEye` are view-space unit vectors.
 */
export function rimWeight(n: THREE.Vector3, toEye: THREE.Vector3, dir: THREE.Vector3 = RIM_DIR): number {
  const facing = Math.max(0, n.dot(toEye));
  const fresnel = (1 - facing) ** 2;
  const lit = THREE.MathUtils.smoothstep(n.dot(dir), 0.05, 0.55);
  return fresnel * lit;
}

/** Rim strength for the current look: a touch stronger on the dark film floors. */
export function rimAmountFor(noir: number): number {
  const k = Number.isFinite(noir) ? Math.min(1, Math.max(0, noir)) : 0;
  return RIM_GAIN.colour + (RIM_GAIN.noir - RIM_GAIN.colour) * k;
}

function addRim(mat: THREE.MeshBasicMaterial): void {
  const before = mat.onBeforeCompile.bind(mat);
  const beforeKey = mat.customProgramCacheKey.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    Object.assign(shader.uniforms, rimUniforms);
    shader.vertexShader =
      'varying vec3 vRimN;\nvarying vec3 vRimV;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        '#include <project_vertex>\n  vRimN = normalize(normalMatrix * normal);\n  vRimV = -mvPosition.xyz;',
      );
    shader.fragmentShader =
      'uniform vec3 rimColor;\nuniform float rimAmount;\nuniform vec3 rimDir;\nvarying vec3 vRimN;\nvarying vec3 vRimV;\n' +
      shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        `{
    vec3 rn = normalize(vRimN);
    float facing = max(0.0, dot(rn, normalize(vRimV)));
    float fres = (1.0 - facing) * (1.0 - facing);
    float rim = fres * smoothstep(0.05, 0.55, dot(rn, rimDir)) * rimAmount;
    gl_FragColor.rgb += rimColor * rim * (1.0 - gl_FragColor.rgb);
  }
  #include <dithering_fragment>`,
      );
  };
  mat.customProgramCacheKey = () => `${beforeKey()}-rim-v1`;
}

/** Gives every solid part of a figure the rim light. Lines keep their ink. */
export function applyRim(parts: readonly BuiltPart[]): void {
  for (const part of parts) for (const mat of part.materials.values()) addRim(mat);
}
