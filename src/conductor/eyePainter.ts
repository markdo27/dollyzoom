/**
 * Photographic B&W eye painter for the synthetic (demo / puppet) eye patch.
 *
 * The painter only draws what a lens would record on ONE eye: soft skin
 * modelling, a lid that rests over the top of the iris, a fibrous iris with a
 * feathered limbus, wet lid margins and fine lashes. Large scale depth (the
 * socket, brow and cheek relief) is added later by the renderer's surface
 * pass, so the shadows painted here stay deliberately gentle.
 */

export interface EyeAssets {
  iris: HTMLCanvasElement;
  skin: HTMLCanvasElement;
}

export interface EyePose {
  offsetX: number;
  width: number;
  height: number;
  /** Mirror for the right eye: inner corner sits on the left. */
  isRight: boolean;
  /** -1..1 horizontal / vertical gaze */
  gazeX: number;
  gazeY: number;
  /** 0 open .. 1 closed (blink plus squint) */
  closure: number;
  /** 0..1 raised upper lid (surprise) */
  wide: number;
  pupilScale: number;
  nowSec: number;
}

interface LidGeometry {
  lx: number;
  ly: number;
  rx: number;
  ry: number;
  t1x: number;
  t1y: number;
  t2x: number;
  t2y: number;
  b1x: number;
  b1y: number;
  b2x: number;
  b2y: number;
  topApexY: number;
}

const SKIN_BASE = '#c3c3c3';
const EYE_HALF_W = 64;
const OPEN_TOP = 23;
const OPEN_BOTTOM = 17;
/** Iris radius in patch pixels */
export const IRIS_RADIUS = 25.5;

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function bakeSkinTexture(width: number, height: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('Could not create skin texture context');
  const img = ctx.createImageData(width, height);
  const d = img.data;
  const rand = seeded(918273645);
  for (let i = 0; i < d.length; i += 4) {
    const n = Math.floor(rand() * 255);
    d[i] = n;
    d[i + 1] = n;
    d[i + 2] = n;
    d[i + 3] = 14;
  }
  ctx.putImageData(img, 0, 0);
  // Sparse soft pores
  for (let i = 0; i < 140; i++) {
    ctx.beginPath();
    ctx.arc(rand() * width, rand() * height, 0.6 + rand() * 0.9, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(40,40,40,${0.05 + rand() * 0.07})`;
    ctx.fill();
  }
  return c;
}

export function bakeIrisTexture(seed: number): HTMLCanvasElement {
  const size = 160;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('Could not create iris texture context');
  const cx = size / 2;
  const cy = size / 2;
  const r = size * 0.5;
  const rand = seeded(seed);

  const base = ctx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r);
  base.addColorStop(0.0, '#262626');
  base.addColorStop(0.3, '#5c5c5c');
  base.addColorStop(0.5, '#8c8c8c');
  base.addColorStop(0.72, '#7a7a7a');
  base.addColorStop(0.88, '#4a4a4a');
  base.addColorStop(1.0, '#2c2c2c');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);

  // Light enters from the upper left and glows on the opposite side of the iris
  const glow = ctx.createRadialGradient(cx + r * 0.25, cy + r * 0.3, 2, cx + r * 0.2, cy + r * 0.25, r * 0.75);
  glow.addColorStop(0, 'rgba(255,255,255,0.24)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);

  // Fine wavy stroma fibres
  ctx.lineCap = 'round';
  for (let i = 0; i < 520; i++) {
    const a = rand() * Math.PI * 2;
    const r0 = r * (0.22 + rand() * 0.12);
    const r1 = r * (0.62 + rand() * 0.3);
    const wobble = (rand() - 0.5) * 0.12;
    const light = rand() > 0.5;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.quadraticCurveTo(
      cx + Math.cos(a + wobble) * (r0 + r1) * 0.5,
      cy + Math.sin(a + wobble) * (r0 + r1) * 0.5,
      cx + Math.cos(a + wobble * 0.4) * r1,
      cy + Math.sin(a + wobble * 0.4) * r1,
    );
    ctx.strokeStyle = light
      ? `rgba(235,235,235,${0.04 + rand() * 0.12})`
      : `rgba(10,10,10,${0.05 + rand() * 0.16})`;
    ctx.lineWidth = 0.4 + rand() * 0.8;
    ctx.stroke();
  }

  // Crypts: small dark lacunae between the collarette and the limbus
  ctx.save();
  ctx.filter = 'blur(1.2px)';
  for (let i = 0; i < 30; i++) {
    const a = rand() * Math.PI * 2;
    const rr = r * (0.44 + rand() * 0.32);
    ctx.save();
    ctx.translate(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
    ctx.rotate(a);
    ctx.beginPath();
    ctx.ellipse(0, 0, 2 + rand() * 4, 1 + rand() * 1.6, 0, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(14,14,14,${0.16 + rand() * 0.2})`;
    ctx.fill();
    ctx.restore();
  }
  // Soft irregular collarette
  ctx.beginPath();
  for (let i = 0; i <= 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    const rr = r * (0.4 + Math.sin(a * 9 + seed) * 0.025 + (rand() - 0.5) * 0.03);
    const x = cx + Math.cos(a) * rr;
    const y = cy + Math.sin(a) * rr;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = 'rgba(225,225,225,0.2)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  // Limbal ring that fades into the sclera instead of a hard outline
  const limbal = ctx.createRadialGradient(cx, cy, r * 0.74, cx, cy, r);
  limbal.addColorStop(0, 'rgba(0,0,0,0)');
  limbal.addColorStop(0.7, 'rgba(8,8,8,0.42)');
  limbal.addColorStop(1, 'rgba(8,8,8,0.55)');
  ctx.fillStyle = limbal;
  ctx.fillRect(0, 0, size, size);

  // Feather the outer edge
  ctx.globalCompositeOperation = 'destination-in';
  const edge = ctx.createRadialGradient(cx, cy, r * 0.9, cx, cy, r);
  edge.addColorStop(0, 'rgba(0,0,0,1)');
  edge.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, size, size);
  ctx.globalCompositeOperation = 'source-over';
  return c;
}

function ellipseGlow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  color: string,
  alpha: number,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, ry / rx);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  g.addColorStop(0, `rgba(${color},${alpha})`);
  g.addColorStop(0.55, `rgba(${color},${alpha * 0.45})`);
  g.addColorStop(1, `rgba(${color},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(-rx, -rx, rx * 2, rx * 2);
  ctx.restore();
}

function lidGeometry(pose: EyePose, cx: number, cy: number): LidGeometry {
  const { isRight, closure, gazeY, wide } = pose;
  const open = 1 - closure;
  const closeY = cy + 5;
  const gazeShift = gazeY * 5 * open;
  const topPeak = cy - (OPEN_TOP + wide * 6) * open + (closeY - cy) * closure + gazeShift;
  const botRim = cy + OPEN_BOTTOM * (1 - closure * 0.4) - (cy - closeY) * closure * 0.4 + gazeShift * 0.3;
  const innerLow = 5;
  const ly = cy + (isRight ? innerLow : -1);
  const ry = cy + (isRight ? -1 : innerLow);
  return {
    lx: cx - EYE_HALF_W,
    ly,
    rx: cx + EYE_HALF_W,
    ry,
    t1x: cx - EYE_HALF_W * (isRight ? 0.48 : 0.3),
    t1y: topPeak - (isRight ? 9 : 4) * open,
    t2x: cx + EYE_HALF_W * (isRight ? 0.3 : 0.48),
    t2y: topPeak - (isRight ? 4 : 9) * open,
    b1x: cx - EYE_HALF_W * 0.36,
    b1y: botRim + (isRight ? 3 : 7) * open,
    b2x: cx + EYE_HALF_W * 0.36,
    b2y: botRim + (isRight ? 7 : 3) * open,
    topApexY: 0.25 * (ly + ry) * 0.5 + 0.75 * (topPeak - 6.5 * open),
  };
}

function traceUpper(ctx: CanvasRenderingContext2D, g: LidGeometry, dy = 0): void {
  ctx.moveTo(g.lx, g.ly + dy);
  ctx.bezierCurveTo(g.t1x, g.t1y + dy, g.t2x, g.t2y + dy, g.rx, g.ry + dy);
}

function traceLower(ctx: CanvasRenderingContext2D, g: LidGeometry, dy = 0, inset = 0): void {
  ctx.moveTo(g.lx + inset, g.ly + dy);
  ctx.bezierCurveTo(g.b1x, g.b1y + dy, g.b2x, g.b2y + dy, g.rx - inset, g.ry + dy);
}

function strokeSoft(
  ctx: CanvasRenderingContext2D,
  trace: () => void,
  color: string,
  width: number,
  blur: number,
): void {
  ctx.save();
  ctx.beginPath();
  trace();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.filter = blur > 0 ? `blur(${blur}px)` : 'none';
  ctx.stroke();
  ctx.restore();
}

function paintSkin(ctx: CanvasRenderingContext2D, assets: EyeAssets, pose: EyePose, cx: number, cy: number): void {
  const { offsetX, width, height, isRight } = pose;
  const nasal = isRight ? -1 : 1;
  ctx.fillStyle = SKIN_BASE;
  ctx.fillRect(offsetX, 0, width, height);
  // Gentle socket and nose-bridge shade; the surface pass sculpts the rest
  ellipseGlow(ctx, cx + nasal * 6, cy - 4, 88, 40, '20,20,20', 0.13);
  ellipseGlow(ctx, cx + nasal * 70, cy - 8, 40, 34, '20,20,20', 0.1);
  ellipseGlow(ctx, cx - nasal * 12, cy - 54, 96, 24, '250,250,250', 0.08);
  ellipseGlow(ctx, cx - nasal * 16, cy + 54, 90, 26, '250,250,250', 0.06);
  // Faint brow hairs at the very top, kept low so seams stay clean
  ellipseGlow(ctx, cx - nasal * 4, 4, 100, 12, '30,30,30', 0.06);
  ctx.drawImage(assets.skin, offsetX, 0, width, height);
}

function paintLidFolds(ctx: CanvasRenderingContext2D, g: LidGeometry, closure: number): void {
  const creaseLift = 13 + (1 - closure) * 6;
  strokeSoft(ctx, () => traceUpper(ctx, { ...g, lx: g.lx - 8, rx: g.rx + 8 }, -creaseLift), 'rgba(18,18,18,0.42)', 6, 4);
  // Lid skin catches light just under the crease
  strokeSoft(ctx, () => traceUpper(ctx, g, -creaseLift * 0.5), 'rgba(245,245,245,0.16)', 7, 4);
  // Lower lid: tear trough shadow
  strokeSoft(ctx, () => traceLower(ctx, g, 15, 10), 'rgba(24,24,24,0.14)', 9, 6);
}

function paintEyeball(
  ctx: CanvasRenderingContext2D,
  assets: EyeAssets,
  pose: EyePose,
  g: LidGeometry,
  cx: number,
  cy: number,
): void {
  const { offsetX, width, height, isRight, gazeX, nowSec, pupilScale } = pose;
  ctx.save();
  ctx.beginPath();
  traceUpper(ctx, g);
  ctx.bezierCurveTo(g.b2x, g.b2y, g.b1x, g.b1y, g.lx, g.ly);
  ctx.closePath();
  ctx.clip();

  const sclera = ctx.createRadialGradient(cx + gazeX * 6, cy + 3, 6, cx, cy, EYE_HALF_W * 1.05);
  sclera.addColorStop(0, '#e2e2e2');
  sclera.addColorStop(0.42, '#cbcbcb');
  sclera.addColorStop(0.74, '#8c8c8c');
  sclera.addColorStop(1, '#4c4c4c');
  ctx.fillStyle = sclera;
  ctx.fillRect(offsetX, 0, width, height);

  ctx.lineWidth = 0.48;
  ctx.strokeStyle = 'rgba(45,36,36,0.34)';
  for (const side of [-1, 1]) {
    for (let branch = 0; branch < 7; branch++) {
      const root = cx + side * (EYE_HALF_W - 5);
      const start = cy + (branch - 3) * 3.8;
      const tip = cx + side * (32 + 11 * Math.sin(branch * 7 + side));
      const fork = start + 7 * Math.cos(branch * 4 + side);
      ctx.beginPath();
      ctx.moveTo(root, start);
      ctx.bezierCurveTo(root - side * 12, fork, tip + side * 9, start - 4, tip, fork);
      ctx.moveTo(tip, fork);
      ctx.lineTo(tip - side * 5, fork + 3);
      ctx.stroke();
    }
  }

  const innerX = isRight ? g.lx + 6 : g.rx - 6;
  const innerY = isRight ? g.ly : g.ry;
  ellipseGlow(ctx, innerX, innerY, 15, 10, '70,70,70', 0.6);
  // Caruncle: the small fleshy mound in the inner corner, with its own wet glint
  const carX = isRight ? g.lx + 4.5 : g.rx - 4.5;
  ellipseGlow(ctx, carX, innerY + 1, 6.5, 5, '96,96,96', 0.95);
  ellipseGlow(ctx, carX + (isRight ? 1.5 : -1.5), innerY - 0.8, 1.8, 1.3, '245,245,245', 0.7);

  const microX = Math.sin(nowSec * 19.3) * 0.35;
  const microY = Math.cos(nowSec * 14.7) * 0.25;
  const rest = irisRestPx(pose);
  const irisX = rest.x + microX;
  const irisY = rest.y + microY;
  ctx.drawImage(assets.iris, irisX - IRIS_RADIUS, irisY - IRIS_RADIUS, IRIS_RADIUS * 2, IRIS_RADIUS * 2);

  const pupilR = 9.4 * pupilScale;
  const pupil = ctx.createRadialGradient(irisX, irisY, pupilR * 0.75, irisX, irisY, pupilR * 1.12);
  pupil.addColorStop(0, 'rgba(4,4,4,1)');
  pupil.addColorStop(1, 'rgba(4,4,4,0)');
  ctx.fillStyle = pupil;
  ctx.beginPath();
  ctx.arc(irisX, irisY, pupilR * 1.15, 0, Math.PI * 2);
  ctx.fill();

  // Shadow of the upper lid and lashes falling onto the eyeball
  const lidShadow = ctx.createLinearGradient(0, g.topApexY - 3, 0, g.topApexY + 17);
  lidShadow.addColorStop(0, 'rgba(6,6,6,0.66)');
  lidShadow.addColorStop(0.5, 'rgba(10,10,10,0.26)');
  lidShadow.addColorStop(1, 'rgba(10,10,10,0)');
  ctx.fillStyle = lidShadow;
  ctx.fillRect(offsetX, 0, width, height);

  // Window catchlight on the cornea, plus a faint secondary glint
  ctx.save();
  ctx.filter = 'blur(0.6px)';
  ctx.translate(irisX - 8 - gazeX * 5, irisY - 6.5 - pose.gazeY * 3);
  ctx.rotate(-0.25);
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.beginPath();
  ctx.ellipse(0, 0, 4.4, 2.9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ellipseGlow(ctx, irisX + 9, irisY + 8, 2.6, 2, '250,250,250', 0.45);
  ctx.restore();
}

function paintMargins(ctx: CanvasRenderingContext2D, g: LidGeometry): void {
  // Wet lower waterline, then the thin shadow under the lower lid margin
  strokeSoft(ctx, () => traceLower(ctx, g, 1.8, 7), 'rgba(236,236,236,0.55)', 2.2, 0.8);
  strokeSoft(ctx, () => traceLower(ctx, g, 4.6, 5), 'rgba(26,26,26,0.17)', 3.6, 2.2);
  // Lash line: dense root plus soft halo
  strokeSoft(ctx, () => traceUpper(ctx, g, -1), 'rgba(12,12,12,0.3)', 7, 3);
  strokeSoft(ctx, () => traceUpper(ctx, g), 'rgba(8,8,8,0.82)', 2.4, 0.9);
}

function cubicPoint(t: number, p0: number, p1: number, p2: number, p3: number): number {
  const u = 1 - t;
  return u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3;
}

function paintLashes(ctx: CanvasRenderingContext2D, g: LidGeometry, isRight: boolean, closure: number): void {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.filter = 'blur(0.35px)';
  const upper = 78;
  const rand = seeded(isRight ? 4421 : 1733);
  let clumpTip = 0;
  for (let i = 2; i < upper - 1; i++) {
    const t = (i + (rand() - 0.5) * 0.8) / upper;
    const x = cubicPoint(t, g.lx, g.t1x, g.t2x, g.rx);
    const y = cubicPoint(t, g.ly, g.t1y, g.t2y, g.ry);
    const outer = isRight ? 1 - t : t;
    const arch = Math.sin(t * Math.PI);
    // Lashes gather in small clumps that share a tip direction
    if (i % 3 === 0) clumpTip = (rand() - 0.5) * 0.5;
    const lenJitter = 0.55 + rand() * 0.75;
    const len = (5 + outer * 10 * arch + arch * 4) * lenJitter * (1 - closure * 0.35);
    const sweep = (isRight ? -1 : 1) * (0.2 + outer * 0.6);
    const lift = -Math.PI * 0.5 + (t - 0.5) * 0.95 + closure * 1.7;
    const tip = lift + sweep * 0.55 + clumpTip;
    const ex = x + Math.cos(tip) * len;
    const ey = y + Math.sin(tip) * len;
    const alpha = 0.55 + rand() * 0.4;
    const grad = ctx.createLinearGradient(x, y, ex, ey);
    grad.addColorStop(0, `rgba(6,6,6,${alpha})`);
    grad.addColorStop(1, 'rgba(10,10,10,0.02)');
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + Math.cos(lift) * len * 0.55, y + Math.sin(lift) * len * 0.55, ex, ey);
    ctx.strokeStyle = grad;
    ctx.lineWidth = 0.6 + arch * 0.5 + rand() * 0.4;
    ctx.stroke();
  }
  const lower = 26;
  for (let i = 3; i < lower - 2; i++) {
    const t = i / lower;
    const x = cubicPoint(t, g.lx + 6, g.b1x, g.b2x, g.rx - 6);
    const y = cubicPoint(t, g.ly + 4, g.b1y + 4, g.b2y + 4, g.ry + 4);
    const outer = isRight ? 1 - t : t;
    const len = 2.4 + outer * 3.4 + Math.sin(i * 4.7) * 0.9;
    const angle = Math.PI * 0.5 - (t - 0.5) * 1.1 + Math.cos(i * 3.3) * 0.15;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(angle) * len, y + Math.sin(angle) * len);
    ctx.strokeStyle = 'rgba(24,24,24,0.3)';
    ctx.lineWidth = 0.6;
    ctx.stroke();
  }
  ctx.restore();
}

/** Where the painter puts the iris center for this pose, in patch pixels (before micro tremor). */
export function irisRestPx(
  pose: Pick<EyePose, 'offsetX' | 'width' | 'height' | 'gazeX' | 'gazeY'>,
): { x: number; y: number } {
  return {
    x: pose.offsetX + pose.width * 0.5 + pose.gazeX * 20,
    y: pose.height * 0.53 + 2.5 + pose.gazeY * 8,
  };
}

export function paintEye(ctx: CanvasRenderingContext2D, assets: EyeAssets, pose: EyePose): void {
  const cx = pose.offsetX + pose.width * 0.5;
  const cy = pose.height * 0.53;
  ctx.save();
  ctx.beginPath();
  ctx.rect(pose.offsetX, 0, pose.width, pose.height);
  ctx.clip();

  paintSkin(ctx, assets, pose, cx, cy);
  const g = lidGeometry(pose, cx, cy);
  paintLidFolds(ctx, g, pose.closure);
  if (pose.closure < 0.97) paintEyeball(ctx, assets, pose, g, cx, cy);
  paintMargins(ctx, g);
  paintLashes(ctx, g, pose.isRight, pose.closure);
  ctx.restore();
}
