// City signage: neon tubes, lit boards, vertical blade signs and bulb marquees whose text the user
// edits. Text is drawn once into a canvas per sign (redrawn only when the text changes) and the
// sign's colour comes from the palette, pushed to full brightness so it glows through the noir haze
// and feeds the bloom pass. Neon hums, pulses on the beat, and a "broken" tube drops out now and then.
import * as THREE from 'three';
import type { SignSpot, SignStyle } from './scenes/types';
import type { PaletteKey, ResolvedColors } from './palette';
import { applyHaze } from './haze';
import { hash } from './scenes/hash';

export interface Signage {
  readonly group: THREE.Group;
  setTexts(texts: readonly string[]): void;
  setColors(colors: ResolvedColors): void;
  update(beats: number): void;
  dispose(): void;
}

/** Canvas pixels per metre of sign, capped so a huge billboard stays a sane texture. */
const PX_PER_M = 160;
const MAX_TEX = 1024;
const MIN_TEX = 32;
/** Neon colour key by slot, so the four names read as four different tubes. */
const NEON_KEYS: readonly PaletteKey[] = ['signal', 'yellow', 'accent', 'sign'];
/** Over 1 so the HalfFloat composer sees it above the bloom threshold. */
const NEON_GAIN = 1.7;
const BOARD_GAIN = 1.25;
const BEAT_PULSE = 0.18;
const PULSE_ATTACK = 0.05;
const FACE_HAZE = 0.18;
const BACK_DEPTH: Readonly<Record<SignStyle, number>> = { neon: 0.08, board: 0.22, blade: 0.26, marquee: 0.3 };
// The site's own display face. It is a web font, so the canvases are drawn again once it has loaded.
const FONT = '"FATFK", "Google Sans", "Arial Narrow", sans-serif';
const WEIGHT = 700;
const FONT_PROBE = `${WEIGHT} 100px "FATFK"`;

/** Resolves when the sign face is ready; at once when there is no font API (tests, old browsers). */
function signFontReady(): Promise<unknown> {
  if (typeof document === 'undefined' || !document.fonts?.load) return Promise.resolve();
  return document.fonts.load(FONT_PROBE).catch(() => undefined);
}

const STYLE_LOOK: Readonly<Record<SignStyle, { readonly back: PaletteKey; readonly text: PaletteKey | null; readonly gain: number }>> = {
  neon: { back: 'dark', text: null, gain: NEON_GAIN },
  board: { back: 'poster', text: 'sign', gain: BOARD_GAIN },
  blade: { back: 'accent', text: 'yellow', gain: BOARD_GAIN },
  marquee: { back: 'poster', text: 'yellow', gain: BOARD_GAIN },
};

/** Brightness of a neon tube at a beat: a hum, a small swell on the beat, and drop-outs when broken. */
export function neonLevel(beats: number, seed: number, broken = false): number {
  const b = Number.isFinite(beats) ? beats : 0;
  const hum = 0.93 + 0.07 * hash(Math.floor(b * 24), seed);
  const phase = b - Math.floor(b);
  const swell = phase < PULSE_ATTACK ? phase / PULSE_ATTACK : Math.exp(-6 * (phase - PULSE_ATTACK));
  const lit = hum * (1 + BEAT_PULSE * swell);
  if (!broken) return lit;
  // Every two beats the tube either holds or stutters for that stretch.
  if (hash(Math.floor(b / 2), seed + 7) > 0.4) return lit;
  return hash(Math.floor(b * 8), seed + 13) > 0.55 ? lit : 0.06;
}

/** The colour with its brightest channel pushed to 1: a dark palette key still makes a lit tube. */
export function glowColour(hex: number, out = new THREE.Color()): THREE.Color {
  out.setHex(hex, THREE.SRGBColorSpace);
  const peak = Math.max(out.r, out.g, out.b);
  return peak < 0.02 ? out.setRGB(1, 1, 1) : out.multiplyScalar(1 / peak);
}

const texSize = (metres: number): number => Math.max(MIN_TEX, Math.min(MAX_TEX, Math.round(metres * PX_PER_M)));

/** Largest bold font that keeps `text` inside the box. */
function fitFont(ctx: CanvasRenderingContext2D, text: string, maxW: number, maxH: number): number {
  ctx.font = `${WEIGHT} 100px ${FONT}`;
  const w = Math.max(1, ctx.measureText(text).width);
  return Math.max(8, Math.min(maxH, (100 * maxW) / w));
}

function drawFace(canvas: HTMLCanvasElement, style: SignStyle, text: string, bulbPhase: 0 | 1): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const { width: W, height: H } = canvas;
  ctx.clearRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = '#fff';
  if (style === 'blade') {
    // Letters stacked top to bottom, like the vertical signs on Hong Kong and Saigon shophouses.
    const chars = Array.from(text.replace(/\s+/g, ''));
    const n = Math.max(1, chars.length);
    const cell = (H * 0.9) / n;
    const size = Math.min(W * 0.7, cell * 0.86);
    ctx.font = `${WEIGHT} ${size}px ${FONT}`;
    chars.forEach((ch, i) => ctx.fillText(ch, W / 2, H * 0.05 + cell * (i + 0.5)));
    ctx.lineWidth = Math.max(2, W * 0.04);
    ctx.strokeRect(W * 0.08, H * 0.02, W * 0.84, H * 0.96);
    return;
  }
  const marquee = style === 'marquee';
  const inset = marquee ? Math.min(W, H) * 0.2 : 0;
  const size = fitFont(ctx, text, (W - inset * 2) * 0.88, (H - inset * 2) * (style === 'neon' ? 0.66 : 0.6));
  ctx.font = `${WEIGHT} ${size}px ${FONT}`;
  if (style === 'neon') {
    // Soft glow, then a thinner hot core on top: reads as a tube even before bloom.
    ctx.shadowColor = '#fff';
    ctx.shadowBlur = size * 0.35;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = size * 0.12;
    ctx.strokeText(text, W / 2, H / 2);
    ctx.shadowBlur = size * 0.12;
    ctx.globalAlpha = 1;
    ctx.lineWidth = size * 0.05;
    ctx.strokeText(text, W / 2, H / 2);
    ctx.shadowBlur = 0;
    return;
  }
  ctx.fillText(text, W / 2, H / 2);
  if (!marquee) {
    ctx.globalAlpha = 0.85;
    ctx.fillRect(W * 0.04, H * 0.86, W * 0.92, Math.max(2, H * 0.035));
    ctx.globalAlpha = 1;
    return;
  }
  // Marquee bulbs round the border; every other bulb is lit, swapping each half beat (a chase).
  const r = inset * 0.28;
  const step = inset * 0.95;
  const ring: [number, number][] = [];
  for (let x = inset / 2; x <= W - inset / 2 + 0.1; x += step) ring.push([x, inset / 2], [x, H - inset / 2]);
  for (let y = inset / 2 + step; y < H - inset / 2 - step / 2; y += step) ring.push([inset / 2, y], [W - inset / 2, y]);
  ring.forEach(([x, y], i) => {
    ctx.globalAlpha = (Math.floor(i / 2) + bulbPhase) % 2 === 0 ? 1 : 0.22;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.globalAlpha = 1;
}

interface SignMesh {
  readonly spot: SignSpot;
  readonly seed: number;
  readonly face: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  readonly back: THREE.Object3D;
  readonly textures: readonly THREE.CanvasTexture[];
  readonly tint: THREE.Color;
  text: string | null;
}

function orient(obj: THREE.Object3D, spot: SignSpot, offset: number): void {
  const { x, y, z, face } = spot;
  if (face === 'front') obj.position.set(x, y, z + offset);
  else if (face === 'left') obj.position.set(x + offset, y, z);
  else obj.position.set(x - offset, y, z);
  obj.rotation.y = face === 'left' ? Math.PI / 2 : face === 'right' ? -Math.PI / 2 : 0;
}

export function createSignage(spots: readonly SignSpot[]): Signage {
  const group = new THREE.Group();
  const backMats = new Map<PaletteKey, THREE.MeshBasicMaterial>();
  const lineMat = new THREE.LineBasicMaterial();
  applyHaze(lineMat);
  const backMat = (key: PaletteKey): THREE.MeshBasicMaterial => {
    let m = backMats.get(key);
    if (!m) {
      m = new THREE.MeshBasicMaterial({ polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
      applyHaze(m, 0.85);
      backMats.set(key, m);
    }
    return m;
  };

  const signs: SignMesh[] = spots.map((spot, i) => {
    const depth = BACK_DEPTH[spot.style];
    // Neon hangs on a slim raceway; the other styles are a box a little bigger than the face.
    const bw = spot.style === 'neon' ? spot.w * 0.92 : spot.w + 0.16;
    const bh = spot.style === 'neon' ? spot.h * 0.28 : spot.h + 0.16;
    const boxGeo = new THREE.BoxGeometry(bw, bh, depth);
    const back = new THREE.Mesh(boxGeo, backMat(STYLE_LOOK[spot.style].back));
    back.add(new THREE.LineSegments(new THREE.EdgesGeometry(boxGeo), lineMat));
    orient(back, spot, depth / 2);
    const canvases = (spot.style === 'marquee' ? [0, 1] : [0]).map(() => {
      const c = document.createElement('canvas');
      const tall = spot.style === 'blade';
      c.width = texSize(tall ? spot.w : spot.w);
      c.height = texSize(spot.h);
      return c;
    });
    const textures = canvases.map((c) => {
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      return t;
    });
    const mat = new THREE.MeshBasicMaterial({ map: textures[0], transparent: true, depthWrite: false, toneMapped: false });
    applyHaze(mat, FACE_HAZE);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(spot.w, spot.h), mat);
    orient(face, spot, depth + 0.012);
    group.add(back, face);
    return { spot, seed: 17 + i * 13.7, face, back, textures, tint: new THREE.Color(1, 1, 1), text: null };
  });

  const redraw = (s: SignMesh, text: string): void => {
    s.text = text;
    const empty = text.length === 0;
    s.face.visible = !empty;
    // A blank neon has nothing to hang; the boxed styles stay up as a dark empty sign.
    s.back.visible = !(empty && s.spot.style === 'neon');
    if (empty) return;
    s.textures.forEach((t, i) => {
      drawFace(t.image as HTMLCanvasElement, s.spot.style, text, i === 0 ? 0 : 1);
      t.needsUpdate = true;
    });
  };

  let lastTexts: readonly string[] = [];
  let disposed = false;
  const paint = (texts: readonly string[], force: boolean): void => {
    lastTexts = texts;
    for (const s of signs) {
      const text = (s.spot.text ?? texts[s.spot.slot] ?? '').trim();
      if (force || text !== s.text) redraw(s, text);
    }
  };
  // Anything drawn before the face arrived used the fallback; draw it again in FATFK.
  void signFontReady().then(() => {
    if (!disposed) paint(lastTexts, true);
  });

  return {
    group,
    setTexts(texts) {
      paint(texts, false);
    },
    setColors(c) {
      for (const [key, m] of backMats) m.color.setHex(c.colors[key], THREE.SRGBColorSpace);
      lineMat.color.setHex(c.line, THREE.SRGBColorSpace);
      for (const s of signs) {
        const key = STYLE_LOOK[s.spot.style].text ?? NEON_KEYS[s.spot.slot % NEON_KEYS.length];
        glowColour(c.colors[key], s.tint);
      }
    },
    update(beats) {
      const halfBeat = Math.floor(beats * 2) & 1;
      for (const s of signs) {
        if (!s.face.visible) continue;
        const look = STYLE_LOOK[s.spot.style];
        const level = s.spot.style === 'neon' || s.spot.broken ? neonLevel(beats, s.seed, s.spot.broken) : 1;
        s.face.material.color.copy(s.tint).multiplyScalar(look.gain * level);
        if (s.textures.length > 1) {
          const map = s.textures[halfBeat];
          if (s.face.material.map !== map) s.face.material.map = map;
        }
      }
    },
    dispose() {
      disposed = true;
      for (const s of signs) {
        s.face.geometry.dispose();
        s.face.material.dispose();
        s.textures.forEach((t) => t.dispose());
        const box = s.back as THREE.Mesh;
        box.geometry.dispose();
        box.children.forEach((c) => (c as THREE.LineSegments).geometry.dispose());
      }
      backMats.forEach((m) => m.dispose());
      lineMat.dispose();
    },
  };
}
