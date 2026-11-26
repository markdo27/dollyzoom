// Direct camera handling on the picture: drag to move, drag in turn mode (or shift/right drag) to
// tilt (slide the vanishing point), pinch or wheel to change the frame size. Works with mouse, pen and touch.
import { sanitizeAdjust, type CameraAdjust } from './camera-adjust';

export type DragMode = 'move' | 'turn';

export interface CameraControlsOptions {
  readonly element: HTMLElement;
  /** Current adjustment and the framing half height it applies to (metres). */
  readonly get: () => { adjust: CameraAdjust; halfHeight: number };
  readonly set: (next: CameraAdjust) => void;
  readonly mode: () => DragMode;
  readonly enabled: () => boolean;
}

const WHEEL_ZOOM = 0.0012;

export function attachCameraControls(o: CameraControlsOptions): () => void {
  const pointers = new Map<number, { x: number; y: number }>();
  let pinchDist = 0;
  let turnDrag = false;

  const metresPerPixel = (): number => (2 * o.get().halfHeight) / Math.max(1, o.element.clientHeight);

  const apply = (patch: Partial<CameraAdjust>): void => {
    o.set(sanitizeAdjust({ ...o.get().adjust, ...patch }));
  };

  const spread = (): number => {
    const [a, b] = [...pointers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };

  const onDown = (e: PointerEvent): void => {
    if (!o.enabled()) return;
    o.element.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    turnDrag = o.mode() === 'turn' || e.shiftKey || e.button === 2;
    if (pointers.size === 2) pinchDist = spread();
    e.preventDefault();
  };

  const onMove = (e: PointerEvent): void => {
    const prev = pointers.get(e.pointerId);
    if (!prev || !o.enabled()) return;
    const now = { x: e.clientX, y: e.clientY };
    pointers.set(e.pointerId, now);
    if (pointers.size >= 2) {
      const d = spread();
      if (pinchDist > 0 && d > 0) apply({ frame: o.get().adjust.frame * (pinchDist / d) });
      pinchDist = d;
      return;
    }
    const dx = now.x - prev.x;
    const dy = now.y - prev.y;
    const a = o.get().adjust;
    if (turnDrag) {
      // Tilt: the vanishing point follows the finger (screen units, -1..1 edge to edge).
      apply({ vx: a.vx + (2 * dx) / Math.max(1, o.element.clientWidth), vy: a.vy - (2 * dy) / Math.max(1, o.element.clientHeight) });
    } else {
      // Grab the picture: dragging right pulls the scene right, so the aim point moves left.
      const mpp = metresPerPixel();
      apply({ x: a.x - dx * mpp, y: a.y + dy * mpp });
    }
  };

  const onUp = (e: PointerEvent): void => {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinchDist = 0;
  };

  const onWheel = (e: WheelEvent): void => {
    if (!o.enabled()) return;
    e.preventDefault();
    apply({ frame: o.get().adjust.frame * Math.exp(e.deltaY * WHEEL_ZOOM) });
  };

  const noMenu = (e: Event): void => e.preventDefault();

  const el = o.element;
  el.addEventListener('pointerdown', onDown);
  el.addEventListener('pointermove', onMove);
  el.addEventListener('pointerup', onUp);
  el.addEventListener('pointercancel', onUp);
  el.addEventListener('wheel', onWheel, { passive: false });
  el.addEventListener('contextmenu', noMenu);
  return () => {
    el.removeEventListener('pointerdown', onDown);
    el.removeEventListener('pointermove', onMove);
    el.removeEventListener('pointerup', onUp);
    el.removeEventListener('pointercancel', onUp);
    el.removeEventListener('wheel', onWheel);
    el.removeEventListener('contextmenu', noMenu);
  };
}
