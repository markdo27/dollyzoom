// Dev-only preview of the four mocap medleys on one dancer: a column per style, a front and a side
// camera per column. Served by `npm run dev` at /qa/mocap_preview.html.
// Query: only=<dancer> palette=<id> bpm=<song tempo, default 100> anim=1 (otherwise call
// window.setBeat(b) to pose every cell at song beat b, as qa/mocap.py does).
// styles=rave shows the four authored techno/rave styles without loading captured clips.
import * as THREE from 'three';
import { PartBuilder, type BuiltPart } from '../builder';
import { DANCE_STYLES, type DanceStyle } from '../dance';
import { RAVE_STYLE_IDS } from '../dance-techno';
import { isMocapStyle, loadMocap, mocapReady, MOCAP_STYLE_IDS, setMocapBpm } from '../mocap';
import { PALETTES, blendPalettes } from '../palette';
import { performerAt } from '../performer';
import type { Route } from '../route';
import { DEFAULT_DANCER, buildPerson, isDancerId, type PersonRig } from '../scenes/person';

const q = new URLSearchParams(location.search);
const palette = PALETTES.find((p) => p.id === q.get('palette')) ?? PALETTES[0];
const only = q.get('only');
const variant = isDancerId(only) ? only : DEFAULT_DANCER;
const bpm = Number(q.get('bpm') ?? '100') || 100;
const animate = q.get('anim') === '1';
const styles = q.get('styles') === 'rave' ? RAVE_STYLE_IDS : MOCAP_STYLE_IDS;
setMocapBpm(bpm);

/** Walks toward +z, so the audience facing is the route's own facing. */
const ROUTE: Route = [[0, -500], [0, 500]];
const SPACING = 60;
const VIEWS = [
  { label: 'front', eye: [0.4, 1.5, 6.2] },
  { label: 'side', eye: [6.2, 1.5, 0.4] },
] as const;

const canvas = document.getElementById('c') as HTMLCanvasElement;
const labels = document.getElementById('labels') as HTMLDivElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.setScissorTest(true);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 200);

const stage = new PartBuilder();
const parts: BuiltPart[] = [];
interface Cell {
  readonly style: DanceStyle;
  readonly rig: PersonRig;
  readonly x: number;
}
const cells: Cell[] = styles.map((style, i) => {
  const x = i * SPACING;
  stage.box('floor', [x - 4, x + 4, -0.05, 0, -4, 4]);
  for (let k = -3; k <= 3; k++) stage.box('tile', [x - 4, x + 4, 0, 0.012, k - 0.03, k + 0.03], false);
  stage.box('wall', [x - 4, x + 4, 0, 4, -4.2, -4]);
  const rig = buildPerson('lead', variant);
  scene.add(rig.root);
  parts.push(...rig.parts);
  if (isMocapStyle(style)) loadMocap(style);
  return { style, rig, x };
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

function render(): void {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h, false);
  const cw = w / cells.length;
  const ch = h / VIEWS.length;
  camera.aspect = cw / ch;
  camera.updateProjectionMatrix();
  cells.forEach((cell, c) => {
    VIEWS.forEach((view, r) => {
      const x = Math.round(c * cw);
      const y = Math.round(h - (r + 1) * ch);
      renderer.setViewport(x, y, Math.round(cw), Math.round(ch));
      renderer.setScissor(x, y, Math.round(cw), Math.round(ch));
      camera.position.set(cell.x + view.eye[0], view.eye[1], view.eye[2]);
      camera.lookAt(cell.x, 0.95, 0);
      renderer.render(scene, camera);
    });
  });
}

function setBeat(b: number): void {
  for (const cell of cells) {
    const p = performerAt(b, ROUTE, 0, cell.style);
    cell.rig.apply({ ...p, x: cell.x + p.x, z: p.z - ROUTE[0][1] }, 0, b);
  }
  render();
}

function layoutLabels(): void {
  labels.replaceChildren();
  const cw = window.innerWidth / cells.length;
  cells.forEach((cell, i) => {
    const div = document.createElement('div');
    div.className = 'lab';
    div.textContent = `${DANCE_STYLES.find((s) => s.id === cell.style)?.name ?? cell.style} | ${bpm} BPM`;
    div.style.left = `${i * cw + 6}px`;
    div.style.top = '6px';
    labels.append(div);
  });
}

const ready = (): boolean => styles.every((style) => !isMocapStyle(style) || mocapReady(style));
const waitReady = (): Promise<void> =>
  new Promise((resolve) => {
    const poll = (): void => (ready() ? resolve() : void setTimeout(poll, 50));
    poll();
  });

void waitReady().then(() => {
  const w = window as unknown as { previewReady: boolean; setBeat: (b: number) => void };
  w.setBeat = setBeat;
  layoutLabels();
  if (animate) {
    const start = performance.now();
    const tick = (): void => {
      setBeat(((performance.now() - start) / 1000) * (bpm / 60));
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  } else {
    setBeat(0);
  }
  w.previewReady = true;
});
window.addEventListener('resize', () => {
  render();
  layoutLabels();
});
