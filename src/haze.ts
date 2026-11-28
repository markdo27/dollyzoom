// Depth haze for the noir look. It thickens with distance BEHIND THE AIM PLANE rather than from the
// eye: the flat view puts the eye hundreds of metres away, so eye distance would grey out the whole
// frame evenly. Measured from the window instead, the far end of a set sinks into the dark in the
// flat view and the wide view alike. Light/signal surfaces pierce the mist so lamps, neon and the
// moon glow hauntingly through the fog.
import * as THREE from 'three';

export const hazeUniforms = {
  hazeColor: { value: new THREE.Color(0, 0, 0) },
  /** 0 = off. */
  hazeAmount: { value: 0 },
  /** Metres behind the aim plane where the haze starts and where it is full. */
  hazeNear: { value: 8 },
  hazeFar: { value: 78 },
  /** World z of the aim plane. */
  hazeAimZ: { value: 0 },
  /** 0..1: bends the ramp from t toward t*t so the near set stays clear (fogResponse in post-curves.ts). */
  hazeClear: { value: 0 },
  /** 0..1: also hazes what lies in FRONT of the aim plane, for the orbit looking back up the set. */
  hazeBack: { value: 0 },
};

export const HAZE_GLSL = /* glsl */ `
  uniform vec3 hazeColor;
  uniform float hazeAmount;
  uniform float hazeNear;
  uniform float hazeFar;
  uniform float hazeAimZ;
  uniform float hazeWeight;
  uniform float hazeClear;
  uniform float hazeBack;
  float hazeAt(float worldZ) {
    float depth = hazeAimZ - worldZ;
    float t = smoothstep(hazeNear, hazeFar, max(depth, -depth * hazeBack));
    return hazeAmount * hazeWeight * mix(t, t * t, hazeClear);
  }`;

/** Adds the haze to a three.js basic material (mesh or line). Lower `weight` lets emissives pierce fog. */
export function applyHaze(mat: THREE.MeshBasicMaterial | THREE.LineBasicMaterial, weight = 1): void {
  const localWeight = { value: weight };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, hazeUniforms, { hazeWeight: localWeight });
    shader.vertexShader =
      'varying float vHazeZ;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        '#include <project_vertex>\n  vHazeZ = (modelMatrix * vec4(transformed, 1.0)).z;',
      );
    shader.fragmentShader =
      `${HAZE_GLSL}\nvarying float vHazeZ;\n` +
      shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        '#include <dithering_fragment>\n  gl_FragColor.rgb = mix(gl_FragColor.rgb, hazeColor, hazeAt(vHazeZ));',
      );
  };
  mat.customProgramCacheKey = () => `haze-v2-${weight}`;
}
