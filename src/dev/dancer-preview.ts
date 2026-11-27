// Dev-only preview: every dancer variant in four poses (neutral, dance move, stride, spin) on a
// small floor and backdrop, one cell per figure. Served by `npm run dev` at /qa/dancer_preview.html.
// Query: palette=<id> role=lead|shadow only=<dancer> dist=<camera distance scale> yaw=<facing> anim=1
// style=<dance style> poses every cell in that one style instead of the default mix.
import * as THREE from 'three';
import { PartBuilder, type BuiltPart } from '../builder';
import { DANCE_STYLE_IDS, IDLE_POSE, type DanceStyle } from '../dance';
import { PALETTES, blendPalettes } from '../palette';
import { performerAt, type Performer } from '../performer';
import type { Route } from '../route';
import { DANCER_IDS, DANCER_NAMES, buildPerson, isDancerId, type DancerId, type PersonRig } from '../scenes/person';

const q = new URLSearchParams(location.search);
const palette = PALETTES.find((p) => p.id === q.get('palette')) ?? PALETTES[0];
const role = q.get('role') === 'shadow' ? 'shadow' : 'lead';
const only = q.get('only');
const variants: readonly DancerId[] = isDancerId(only) ? [only] : DANCER_IDS;
const dist = Number(q.get('dist') ?? '1') || 1;
const facing = Number(q.get('yaw') ?? '0.45');
const animate = q.get('anim') === '1';
const styleParam = q.get('style');
const forced = DANCE_STYLE_IDS.find((s) => s === styleParam);

/** Walks toward +z (the camera) so route facing 0 looks at the viewer. */
const ROUTE: Route = [[0, -500], [0, 500], [2, 500], [2, -500]];
/** Cells sit on one line, far enough apart that a wide camera never sees a neighbour's stage. */
const SPACING = 60;
const FPS_BEATS = 1 / 60;

interface PoseSpec {
  readonly label: string;
  readonly style: DanceStyle;
  readonly beat: number;
  /** Beats of motion run up to the pose so spin-driven flare and lag have built up. */
  readonly runUp: number;
  readonly yaw: number | null;
}

const POSES: readonly PoseSpec[] = [
  { label: 'Standing still', style: forced ?? 'upbeat', beat: -1, runUp: 0, yaw: facing },
  { label: 'Dance move', style: forced ?? 'upbeat', beat: 9.0, runUp: 0, yaw: facing },
  { label: 'Stride', style: forced ?? 'chill', beat: 3.0, runUp: 0, yaw: facing + 0.7 },
  { label: 'Spin (mid turn)', style: forced ?? 'upbeat', beat: 27.45, runUp: 2, yaw: facing },
];

const canvas = document.getElementById('c') as HTMLCanvasElement;
const labels = document.getElementById('labels') as HTMLDivElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.setScissorTest(true);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 200);

// A floor tile and a backdrop wall per cell, like a slice of a set.
const stage = new PartBuilder();
const parts: BuiltPart[] = [];
interface Cell {
  readonly rig: PersonRig;
  readonly x: number;
  readonly z: number;
  readonly pose: PoseSpec;
  readonly variant: DancerId;
}
const cells: Cell[] = [];
variants.forEach((variant, row) => {
  POSES.forEach((pose, col) => {
    const x = (row * POSES.length + col) * SPACING;
    const z = 0;
    stage.box('floor', [x - 3, x + 3, -0.05, 0, z - 2.2, z + 3]);
    stage.box('tile', [x - 3, x + 3, 0, 0.012, z - 0.6, z - 0.5], false);
    stage.box('wall', [x - 3, x + 3, 0, 4, z - 2.4, z - 2.2]);
    stage.box('tileAlt', [x - 3, x + 3, 0, 0.9, z - 2.2, z - 2.15]);
    const rig = buildPerson(role, variant);
    scene.add(rig.root);
    parts.push(...rig.parts);
    cells.push({ rig, x, z, pose, variant });
  });
});
const built = stage.build();
scene.add(built.group);
parts.push(built);

const colors = blendPalettes(palette, palette, 0);
for (const part of parts) {
  for (const [key, mat] of part.materials) mat.color.setHex(colors.colors[key], THREE.SRGBColorSpace);
  part.lineMaterial.color.setHex(colors.line, THREE.SRGBColorSpace);
}
scene.background = new THREE.Color().setHex(colors.colors.dark, THREE.SRGBColorSpace);

const at = (cell: Cell, beats: number, yawOffset: number): Performer => {
  const base: Performer =
    cell.pose.beat < 0
      ? { x: 0, z: 0, yaw: 0, pose: IDLE_POSE, left: { forward: 0, out: 0, lift: 0 }, right: { forward: 0, out: 0, lift: 0 } }
      : performerAt(beats, ROUTE, 0, cell.pose.style);
  return { ...base, x: cell.x, z: cell.z, yaw: base.yaw + yawOffset };
};

function poseStill(cell: Cell): void {
  const { beat, runUp, yaw } = cell.pose;
  const end = Math.max(0, beat);
  const finalYaw = at(cell, end, 0).yaw;
  const offset = yaw === null ? 0 : yaw - finalYaw;
  for (let b = end - runUp; b < end; b += FPS_BEATS) cell.rig.apply(at(cell, b, offset), 0, b);
  cell.rig.apply(at(cell, end, offset), 0, end);
}

function layoutLabels(cols: number, rows: number, w: number, h: number): void {
  labels.replaceChildren();
  cells.forEach((cell, i) => {
    const div = document.createElement('div');
    div.className = 'lab';
    div.textContent = `${DANCER_NAMES[cell.variant]} | ${cell.pose.label}`;
    div.style.left = `${(i % cols) * (w / cols) + 6}px`;
    div.style.top = `${Math.floor(i / cols) * (h / rows) + 6}px`;
    labels.append(div);
  });
}

function render(): void {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h, false);
  const cols = POSES.length;
  const rows = variants.length;
  const cw = w / cols;
  const ch = h / rows;
  camera.aspect = cw / ch;
  camera.updateProjectionMatrix();
  cells.forEach((cell, i) => {
    const c = i % cols;
    const r = Math.floor(i / cols);
    const x = Math.round(c * cw);
    const y = Math.round(h - (r + 1) * ch);
    renderer.setViewport(x, y, Math.round(cw), Math.round(ch));
    renderer.setScissor(x, y, Math.round(cw), Math.round(ch));
    camera.position.set(cell.x + 1.0 * dist, 1.4 + 0.25 * dist, cell.z + 6.4 * dist);
    camera.lookAt(cell.x, 1.02, cell.z);
    renderer.render(scene, camera);
  });
}

if (animate) {
  const start = performance.now();
  const tick = (): void => {
    const beats = ((performance.now() - start) / 1000) * (120 / 60);
    for (const cell of cells) {
      const offset = cell.pose.beat * 4;
      cell.rig.apply(at(cell, beats + offset, 0), 0, beats + offset);
    }
    render();
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
} else {
  for (const cell of cells) poseStill(cell);
  render();
}
layoutLabels(POSES.length, variants.length, window.innerWidth, window.innerHeight);
window.addEventListener('resize', () => {
  render();
  layoutLabels(POSES.length, variants.length, window.innerWidth, window.innerHeight);
});
(window as unknown as { previewReady: boolean }).previewReady = true;
