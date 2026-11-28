// Secondary characters that live in a scene: commuters, vendors, buskers, elves. Each one stands
// (or sits, or walks a short beat) at a fixed spot doing its own job in time with the music, and
// reacts to the set around it: it turns to watch the lead dancer when the lead comes close, and
// looks up when the mover passes. Pure numbers: src/scenes/extra-rig.ts puts them on a skeleton.
import { danceAt, IDLE_POSE, type ArmPose, type DancePose, type DanceStyle } from './dance';
import type { FootTarget, Performer } from './performer';
import { lerpAngle } from './route';
import { ANKLE_Y, LEG } from './scenes/dancers/rig';

/** What an extra is doing. */
export type ExtraAct = 'wait' | 'sit' | 'work' | 'vend' | 'cheer' | 'photo' | 'busk' | 'walk' | 'groove';

/** Costumes, see src/scenes/dancers/extra.ts. */
export type ExtraLookId =
  | 'commuter'
  | 'reader'
  | 'gent'
  | 'busker'
  | 'banhmi'
  | 'juice'
  | 'shopper'
  | 'tourist'
  | 'ganh'
  | 'elfGreen'
  | 'elfRed'
  | 'office'
  | 'raver'
  | 'cyber';

export interface ExtraSpot {
  readonly x: number;
  readonly z: number;
  /** Resting facing: 0 looks toward the audience (+z). */
  readonly yaw: number;
  /** Ground height under the feet, metres (default 0). */
  readonly y?: number;
  readonly look: ExtraLookId;
  readonly act: ExtraAct;
  /** walk: the far end of the beat, [x, z]; the extra walks there and back. */
  readonly to?: readonly [number, number];
  /** sit: height of the seat surface, metres (world). */
  readonly seat?: number;
  /** Beats added to the clock, so neighbours do not move in lockstep. */
  readonly seed?: number;
  /** groove: which dance it moves to. */
  readonly style?: DanceStyle;
  /** walk: the right hand steadies a load on the shoulder (a carrying pole). */
  readonly carry?: boolean;
  /** Stands on a crate this tall (its top is at y), metres. */
  readonly crate?: number;
}

/** What an extra can see this frame. */
export interface ExtraWorld {
  readonly lead: { readonly x: number; readonly z: number } | null;
  /** z span the mover covers, [back, nose], or null when it is away. */
  readonly mover: readonly [number, number] | null;
}

const TAU = Math.PI * 2;
/** The lead is noticed inside this distance and fully watched inside NOTICE - NOTICE_RAMP. */
const NOTICE = 5.5;
const NOTICE_RAMP = 2.5;
/** The mover is noticed this far from its span, fully inside TRAIN_NEAR - TRAIN_RAMP. */
const TRAIN_NEAR = 8;
const TRAIN_RAMP = 4;
/** Hip joint above the seat surface when sitting, metres. */
const SEAT_TO_HIP = 0.06;
/** Walking pace, metres per beat, and how far the swinging foot lifts. */
const PACE = 0.55;
const FOOT_LIFT = 0.09;
/** Most a head and chest turn to look, radians. */
const LOOK_TURN = 0.7;

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const smooth = (t: number): number => {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
};
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const frac = (v: number): number => v - Math.floor(v);
const arm = (swing: number, lift: number, elbow: number): ArmPose => ({ swing, lift, elbow });
const mixArm = (a: ArmPose, b: ArmPose, t: number): ArmPose =>
  arm(a.swing + (b.swing - a.swing) * t, a.lift + (b.lift - a.lift) * t, a.elbow + (b.elbow - a.elbow) * t);
const STILL: FootTarget = { forward: 0, out: 0, lift: 0 };

/** How much the extra at (x, z) is watching the lead: 0 (not at all) to 1. */
export function attentionOf(x: number, z: number, world: ExtraWorld): number {
  if (!world.lead) return 0;
  const d = Math.hypot(world.lead.x - x, world.lead.z - z);
  return smooth((NOTICE - d) / NOTICE_RAMP);
}

/** How close the mover is to depth z: 0 (far) to 1 (alongside). */
export function moverNear(z: number, world: ExtraWorld): number {
  if (!world.mover) return 0;
  const [a, b] = world.mover;
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  const d = z < lo ? lo - z : z > hi ? z - hi : 0;
  return smooth((TRAIN_NEAR - d) / TRAIN_RAMP);
}

interface Look {
  /** Facing of the body. */
  readonly yaw: number;
  /** Chest turn on top of it, toward the lead. */
  readonly twist: number;
  /** The lead's direction from the extra (or the resting yaw when there is none). */
  readonly toward: number;
}

/** Turns the body `bodyShare` of the way to the lead and the chest the rest, up to LOOK_TURN. */
function lookAt(x: number, z: number, base: number, world: ExtraWorld, att: number, bodyShare: number): Look {
  const toward = world.lead ? Math.atan2(world.lead.x - x, world.lead.z - z) : base;
  const yaw = lerpAngle(base, toward, att * bodyShare);
  const twist = clamp(wrap(toward - yaw), -LOOK_TURN, LOOK_TURN) * att;
  return { yaw, twist, toward };
}

const pose = (o: Partial<DancePose>): DancePose => ({ ...IDLE_POSE, ...o });

interface Frame {
  readonly b: number;
  readonly att: number;
  readonly train: number;
  readonly spot: ExtraSpot;
  readonly world: ExtraWorld;
}

const standing = (spot: ExtraSpot, yaw: number, p: DancePose, left = STILL, right = STILL): Performer => ({
  x: spot.x,
  z: spot.z,
  yaw,
  pose: p,
  left,
  right,
});

/** A small toe tap on every beat. */
const tap = (b: number, h = 0.035): FootTarget => ({ forward: 0.02, out: 0, lift: h * Math.max(0, Math.sin(TAU * b)) });

function waitAct({ b, att, train, spot, world }: Frame): Performer {
  const phone = 1 - train;
  const l = lookAt(spot.x, spot.z, spot.yaw, world, att, 0.5);
  return standing(
    spot,
    l.yaw,
    pose({
      sway: 0.018 * Math.sin((TAU * b) / 4),
      twist: l.twist,
      nod: 0.35 * phone * (1 - att) - 0.18 * train,
      left: arm(0.1, 0.1 + 0.3 * phone, 0.25 + 0.95 * phone),
      right: arm(0.04, 0.1 + 0.5 * phone, 0.25 + 1.5 * phone),
    }),
    STILL,
    tap(b),
  );
}

function sitAct({ b, att, spot, world }: Frame): Performer {
  const ground = spot.y ?? 0;
  const seat = spot.seat ?? ground + 0.45;
  const hipHeight = seat + SEAT_TO_HIP - ground - ANKLE_Y;
  const l = lookAt(spot.x, spot.z, spot.yaw, world, att, 0);
  const read = 1 - 0.6 * att;
  const foot = (side: number): FootTarget => ({ forward: 0.34, out: side * 0.05, lift: 0 });
  return standing(
    spot,
    l.yaw,
    pose({
      drop: LEG - hipHeight,
      twist: l.twist,
      nod: 0.32 * read - 0.12 * att + 0.05 * Math.sin(TAU * b),
      left: arm(0.05, 0.25 + 0.5 * read, 0.4 + 0.7 * read),
      right: arm(0.05, 0.25 + 0.5 * read, 0.4 + 0.7 * read),
    }),
    foot(1),
    { ...foot(-1), lift: 0.03 * Math.max(0, Math.sin(TAU * b)) },
  );
}

/** Hammer height through one beat: a slow lift, then a fast strike landing on the next beat. */
export function hammerAt(u: number): number {
  return u < 0.7 ? Math.sin((Math.PI / 2) * (u / 0.7)) : Math.cos((Math.PI / 2) * ((u - 0.7) / 0.3));
}

function workAct({ b, att, spot, world }: Frame): Performer {
  const busy = 1 - att;
  const h = hammerAt(frac(b)) * busy;
  const l = lookAt(spot.x, spot.z, spot.yaw, world, att, 0.25);
  const hold = arm(-0.05, 0.75, 0.95);
  const wave = arm(2.5 + 0.28 * Math.sin(TAU * 2 * b), 0.15, 0.45);
  return standing(
    spot,
    l.yaw,
    pose({
      drop: 0.03,
      twist: l.twist,
      lean: 0.03 * h,
      nod: 0.45 * busy,
      left: mixArm(hold, wave, att),
      right: arm(0.05, 0.35 + 1.3 * h, 0.55 + 0.6 * h),
    }),
  );
}

function vendAct({ b, att, spot, world }: Frame): Performer {
  const inBar = frac(b / 8) * 8;
  const offer = Math.max(att, smooth(inBar - 6) * smooth(8 - inBar));
  const chop = 0.12 * Math.sin(TAU * b);
  const l = lookAt(spot.x, spot.z, spot.yaw, world, att, 0.3);
  return standing(
    spot,
    l.yaw,
    pose({
      sway: 0.015 * Math.sin(Math.PI * b),
      twist: l.twist,
      nod: 0.4 * (1 - offer) + 0.04 * Math.sin(TAU * b),
      left: arm(0.02, 0.75 - chop, 1.0),
      right: mixArm(arm(0.02, 0.75 + chop, 1.0), arm(0.12, 1.35, 0.15), offer),
    }),
    STILL,
    tap(b, 0.02),
  );
}

function cheerAct({ b, att, train, spot, world }: Frame): Performer {
  const hype = Math.max(att, train * 0.8);
  const u = frac(b);
  const inBar = frac(b / 8) * 8;
  const raise = hype * smooth(inBar - 6.5) * smooth(8 - inBar) * 2;
  const l = lookAt(spot.x, spot.z, spot.yaw, world, hype, 0.7);
  const clap = (side: number): ArmPose =>
    mixArm(arm(-0.12 + 0.35 * Math.sin(Math.PI * u), 1.2, 0.9), arm(0.35 + side * 0.05, 2.7, 0.15), Math.min(1, raise));
  const rest = arm(0.12, 0.1, 0.3);
  return standing(
    spot,
    l.yaw,
    pose({
      drop: 0.03 + 0.05 * hype * Math.abs(Math.sin(Math.PI * b)),
      hop: 0.06 * hype * Math.max(0, Math.sin(TAU * b)),
      sway: 0.03 * Math.sin(Math.PI * b),
      twist: l.twist,
      nod: 0.08 * Math.sin(TAU * b) - 0.1 * hype,
      left: mixArm(rest, clap(1), hype),
      right: mixArm(rest, clap(-1), hype),
    }),
    tap(b + 0.5, 0.03 * (1 - hype)),
    tap(b, 0.03 * (1 - hype)),
  );
}

function photoAct({ b, att, spot, world }: Frame): Performer {
  const l = lookAt(spot.x, spot.z, spot.yaw, world, att, 0.9);
  return standing(
    spot,
    l.yaw,
    pose({
      sway: 0.02 * Math.sin((TAU * b) / 4),
      twist: l.twist,
      nod: 0.3 * (1 - att) - 0.05 * att,
      left: mixArm(arm(0.1, 0.12, 0.3), arm(-0.05, 1.3, 1.3), att),
      right: mixArm(arm(0.04, 0.55, 1.6), arm(-0.05, 1.35, 1.25), att),
    }),
    STILL,
    tap(b, 0.02),
  );
}

function buskAct({ b, att, spot, world }: Frame): Performer {
  const l = lookAt(spot.x, spot.z, spot.yaw, world, att, 0.35);
  const big = 1 + att;
  return standing(
    spot,
    l.yaw,
    pose({
      drop: 0.02 + 0.03 * big * Math.abs(Math.sin(Math.PI * b)),
      sway: 0.025 * Math.sin(Math.PI * b),
      twist: l.twist,
      lean: 0.05 * Math.sin(Math.PI * b) * big,
      nod: 0.15 + 0.08 * Math.sin(TAU * b),
      left: arm(0.25, 1.0, 1.25 + 0.05 * Math.sin(TAU * b)),
      right: arm(0.05 + 0.1 * Math.sin(TAU * 2 * b), 0.55, 1.35),
    }),
    STILL,
    tap(b, 0.04),
  );
}

/** Beats one leg of a walk takes, at least two. */
export function walkLegBeats(spot: ExtraSpot): number {
  if (!spot.to) return 2;
  return Math.max(2, Math.round(Math.hypot(spot.to[0] - spot.x, spot.to[1] - spot.z) / PACE));
}

function walkAct({ b, spot, world }: Frame): Performer {
  const [tx, tz] = spot.to ?? [spot.x, spot.z];
  const dx = tx - spot.x;
  const dz = tz - spot.z;
  const out = Math.atan2(dx, dz);
  const T = walkLegBeats(spot);
  const length = Math.hypot(dx, dz);
  // Walk there (T beats), turn round (1), walk back (T), turn round (1).
  const c = ((b % (2 * T + 2)) + 2 * T + 2) % (2 * T + 2);
  const back = c >= T + 1;
  const local = back ? c - (T + 1) : c;
  const walking = local < T;
  const share = walking ? local / T : 1;
  const along = back ? 1 - share : share;
  const heading = back ? out + Math.PI : out;
  const yaw0 = walking ? heading : lerpAngle(heading, heading + Math.PI, smooth(local - T));
  const env = walking ? Math.min(1, local, T - local) : 0;
  const stride = (length / T) * env;
  const u = frac(local);
  const half = stride / 2;
  const leftPlanted = Math.floor(local) % 2 === 0;
  const planted = half * (1 - 2 * u);
  const lift = FOOT_LIFT * Math.min(1, stride / 0.4) * Math.sin(Math.PI * u);
  const fl = leftPlanted ? planted : -planted;
  const fr = -fl;
  const x = spot.x + dx * along;
  const z = spot.z + dz * along;
  const att = attentionOf(x, z, world);
  const look = world.lead ? Math.atan2(world.lead.x - x, world.lead.z - z) : yaw0;
  const twist = clamp(wrap(look - yaw0), -LOOK_TURN, LOOK_TURN) * att;
  return {
    x,
    z,
    yaw: yaw0,
    pose: pose({
      stride,
      twist,
      sway: 0.02 * Math.sin(Math.PI * local) * env,
      nod: 0.08 - 0.08 * att,
      left: arm(0.12, 0.1 - fl * 1.2, 0.3),
      right: spot.carry ? arm(-0.15, 1.15, 2.05) : arm(0.12, 0.1 - fr * 1.2, 0.3),
    }),
    left: { forward: fl, out: 0, lift: leftPlanted ? 0 : lift },
    right: { forward: fr, out: 0, lift: leftPlanted ? lift : 0 },
  };
}

const scaleArm = (a: ArmPose, rest: ArmPose, k: number): ArmPose => mixArm(rest, a, k);

function grooveAct({ b, att, spot, world }: Frame): Performer {
  const d = danceAt(b, spot.style ?? 'chill');
  const k = 0.45 + 0.55 * att;
  const l = lookAt(spot.x, spot.z, spot.yaw, world, att, 0.8);
  const rest = IDLE_POSE.left;
  return standing(
    spot,
    l.yaw,
    pose({
      drop: d.drop * k,
      sway: d.sway * k,
      hop: d.hop * k,
      lean: d.lean * k,
      twist: d.twist * k * (1 - att) + l.twist,
      nod: d.nod * k,
      stride: 0,
      left: scaleArm(d.left, rest, k),
      right: scaleArm(d.right, rest, k),
    }),
  );
}

const ACTS: Record<ExtraAct, (f: Frame) => Performer> = {
  wait: waitAct,
  sit: sitAct,
  work: workAct,
  vend: vendAct,
  cheer: cheerAct,
  photo: photoAct,
  busk: buskAct,
  walk: walkAct,
  groove: grooveAct,
};

/** The extra at a beat, given what it can see. */
export function extraAt(spot: ExtraSpot, beats: number, world: ExtraWorld): Performer {
  const b = (Number.isFinite(beats) ? Math.max(0, beats) : 0) + (spot.seed ?? 0);
  const att = attentionOf(spot.x, spot.z, world);
  const train = moverNear(spot.z, world);
  return ACTS[spot.act]({ b, att, train, spot, world });
}
