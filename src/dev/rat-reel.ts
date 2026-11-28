// Dev-only showcase reel: the Rat alone on pure black, doing the Rat Shuffle, rendered one frame at a
// time so a capture script can step it at an exact frame rate. Served by `npm run dev` at
// /qa/rat_reel.html. Query: w, h (output size), ss (supersample), bpm, fps, fov, orbit (radians of
// camera swing), dist (camera distance), palette.
import * as THREE from 'three';
import { PALETTES, blendPalettes } from '../palette';
import { performerAt } from '../performer';
import type { Route } from '../route';
import { buildPerson } from '../scenes/person';

const q = new URLSearchParams(location.search);
const num = (key: string, fallback: number): number => {
  const v = Number(q.get(key));
  return Number.isFinite(v) && v > 0 ? v : fallback;
};
const W = num('w', 1920);
const H = num('h', 1080);
const SS = num('ss', 2);
const BPM = num('bpm', 126);
const FPS = num('fps', 60);
const FOV = num('fov', 24);
const DIST = num('dist', 6.0);
const ORBIT = Number(q.get('orbit') ?? '0.32') || 0;
const palette = PALETTES.find((p) => p.id === q.get('palette')) ?? PALETTES[0];

/** Walks toward +z (the camera), so route facing 0 looks at the viewer. */
const ROUTE: Route = [[0, -500], [0, 500], [2, 500], [2, -500]];
const LOOK_Y = 0.98;

const canvas = document.getElementById('c') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(W * SS, H * SS, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.setClearColor(0x000000, 1);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x000000);
const camera = new THREE.PerspectiveCamera(FOV, W / H, 0.1, 100);

const rig = buildPerson('lead', 'rat');
scene.add(rig.root);
// Only the rat on black: no floor shadow disc.
rig.root.traverse((o) => {
  if (o.name === 'floorShadow') o.visible = false;
});
const colors = blendPalettes(palette, palette, 0);
for (const part of rig.parts) {
  for (const [key, mat] of part.materials) mat.color.setHex(colors.colors[key], THREE.SRGBColorSpace);
  part.lineMaterial.color.setHex(colors.line, THREE.SRGBColorSpace);
}

/** Beats at frame i. */
const beatsAt = (i: number): number => (i / FPS) * (BPM / 60);

/** Poses the rat at frame i (frames must be stepped in order so tail lag and flare build up). */
function renderFrame(i: number, total: number): string {
  const beats = beatsAt(i);
  const p = performerAt(beats, ROUTE, 0, 'rat');
  rig.apply({ ...p, x: 0, z: 0 }, 0, beats);
  // A slow swing around the dancer and back, so the whole clip shows the rat from both sides.
  const t = total > 1 ? i / (total - 1) : 0;
  const yaw = Math.sin(t * Math.PI * 2) * ORBIT;
  camera.position.set(Math.sin(yaw) * DIST, 1.15, Math.cos(yaw) * DIST);
  camera.lookAt(0, LOOK_Y, 0);
  renderer.render(scene, camera);
  return canvas.toDataURL('image/png');
}

Object.assign(window, { renderFrame, reelReady: true });
