// The closed loop a figure travels through a set: corners on the ground, walked in order and back
// to the first. Pure numbers; used by src/performer.ts (figures) and src/main.ts (camera follow).

export type Route = readonly (readonly [number, number])[];

export interface RoutePoint {
  readonly x: number;
  readonly z: number;
  /** Direction of travel as a turn about the vertical: 0 walks toward +z, a quarter turn toward +x. */
  readonly heading: number;
}

/** Metres either side of a corner over which the heading turns, so nobody snaps round. */
const TURN_RADIUS = 0.8;

interface Leg {
  readonly from: readonly [number, number];
  readonly length: number;
  readonly heading: number;
}

function legs(route: Route): Leg[] {
  const out: Leg[] = [];
  for (let i = 0; i < route.length; i++) {
    const from = route[i];
    const to = route[(i + 1) % route.length];
    const dx = to[0] - from[0];
    const dz = to[1] - from[1];
    const length = Math.hypot(dx, dz);
    if (length > 1e-9) out.push({ from, length, heading: Math.atan2(dx, dz) });
  }
  return out;
}

export function routeLength(route: Route): number {
  return legs(route).reduce((sum, leg) => sum + leg.length, 0);
}

/** Turns from `a` to `b` the short way round. */
export function lerpAngle(a: number, b: number, t: number): number {
  const turn = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + turn * t;
}

const smooth = (t: number): number => t * t * (3 - 2 * t);

/** Point `distance` metres along the loop; the distance wraps, and may be negative. */
export function routePoint(route: Route, distance: number): RoutePoint {
  const all = legs(route);
  if (all.length === 0) {
    const [x, z] = route[0] ?? [0, 0];
    return { x, z, heading: 0 };
  }
  const total = all.reduce((sum, leg) => sum + leg.length, 0);
  let d = Number.isFinite(distance) ? ((distance % total) + total) % total : 0;
  let i = 0;
  while (i < all.length - 1 && d >= all[i].length) {
    d -= all[i].length;
    i++;
  }
  const leg = all[i];
  const along = Math.min(d, leg.length);
  const x = leg.from[0] + Math.sin(leg.heading) * along;
  const z = leg.from[1] + Math.cos(leg.heading) * along;
  // Half the turn happens before the corner and half after it.
  const radius = Math.min(TURN_RADIUS, leg.length / 2);
  const toEnd = leg.length - along;
  let heading = leg.heading;
  if (toEnd < radius) {
    const next = all[(i + 1) % all.length];
    heading = lerpAngle(leg.heading, next.heading, 0.5 * smooth(1 - toEnd / radius));
  } else if (along < radius) {
    const prev = all[(i + all.length - 1) % all.length];
    heading = lerpAngle(leg.heading, prev.heading, 0.5 * smooth(1 - along / radius));
  }
  return { x, z, heading };
}

/** Sideways offset from a route point: `lane` metres to the left of travel (negative = right). */
export function laneOffset(p: RoutePoint, lane: number): { x: number; z: number } {
  return { x: p.x + Math.cos(p.heading) * lane, z: p.z - Math.sin(p.heading) * lane };
}
