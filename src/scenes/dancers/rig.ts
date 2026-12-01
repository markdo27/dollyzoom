// Shared skeleton for every dancer variant: the same joint tree, bone lengths and anchors as the
// original figure, so src/performer.ts (leg IK) and src/dance.ts drive every costume unchanged.
// Variants only hang coloured boxes on these joints and add their own secondary-motion joints.
import * as THREE from 'three';
import { PartBuilder, type BuiltPart } from '../../builder';
import { HIP_HALF, stanceOf, type LegSolve, type Performer, type Stance } from '../../performer';
import type { ArmPose } from '../../dance';
import { MOCAP_PELVIS_POS } from '../../mocap';

export type PersonRole = 'lead' | 'shadow';

export const ANKLE_Y = 0.08;
export const THIGH = 0.41;
export const SHIN = 0.39;
export const LEG = THIGH + SHIN;
export const SHOULDER: readonly [number, number, number] = [0.32, 0.56, -0.01];
export const UPPER_ARM = 0.3;
/** Elbow to wrist for the detailed variants (the classic sleeve and hand are one block). */
export const FOREARM = 0.25;
export const NECK_Y = 0.6;
/** Stride that counts as a full walking step for secondary motion. */
const FULL_STRIDE = 0.7;
/** Spin estimates ignore frame gaps longer than this (a scrub or a jump), beats. */
const MAX_FRAME_BEATS = 0.5;
const MAX_SPIN = 12;

export interface Limb {
  /** +1 for the figure's left (+x), -1 for its right. */
  readonly side: number;
  readonly hip: THREE.Group;
  readonly thigh: THREE.Group;
  readonly knee: THREE.Group;
  readonly ankle: THREE.Group;
  readonly shoulder: THREE.Group;
  readonly elbow: THREE.Group;
  readonly wrist: THREE.Group;
}

export interface Skeleton {
  readonly root: THREE.Group;
  readonly shadow: THREE.Mesh;
  readonly body: THREE.Group;
  readonly pelvis: THREE.Group;
  readonly torso: THREE.Group;
  readonly neck: THREE.Group;
  readonly limbs: readonly [Limb, Limb];
}

/** Hangs one merged, outlined part on a joint. */
export type Hang = (parent: THREE.Object3D, draw: (p: PartBuilder) => void) => void;

/** Per-frame inputs for a variant's secondary motion. One object, rewritten every frame. */
export interface Motion {
  p: Performer;
  beats: number;
  stance: Stance;
  /** 0..1 walking speed from the stride. */
  speed: number;
  /** Smoothed facing change, radians per beat (positive turns toward +x from +z). */
  spin: number;
}

/** A variant dresses the skeleton and returns its secondary-motion update (must not allocate). */
export type Dress = (sk: Skeleton, hang: Hang, role: PersonRole) => (m: Motion) => void;

export function joint(parent: THREE.Object3D, name: string, x = 0, y = 0, z = 0): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

export function makeHang(parts: BuiltPart[]): Hang {
  return (parent, draw) => {
    const b = new PartBuilder();
    draw(b);
    const built = b.build();
    parent.add(built.group);
    parts.push(built);
  };
}

export function createSkeleton(role: PersonRole): Skeleton {
  const root = new THREE.Group();
  root.name = 'dancer';
  // Subtle flat shadow disc on the floor so the dancer feels grounded in every camera angle.
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x050507,
    transparent: true,
    opacity: role === 'lead' ? 0.38 : 0.3,
    depthWrite: false,
  });
  const shadowGeo = new THREE.CircleGeometry(0.42, 18);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.name = 'floorShadow';
  shadow.position.y = 0.014;
  root.add(shadow);

  // Body pivot rotates with yaw and hops off the floor while the shadow stays on the floor.
  const body = joint(root, 'body');
  const pelvis = joint(body, 'pelvis', 0, ANKLE_Y + LEG, 0);
  const torso = joint(pelvis, 'torso');
  const neck = joint(torso, 'neck', 0, NECK_Y, 0);
  const limb = (side: number): Limb => {
    const tag = side > 0 ? 'L' : 'R';
    const hip = joint(pelvis, `hip${tag}`, side * HIP_HALF, 0, 0);
    const thigh = joint(hip, `thigh${tag}`);
    const knee = joint(thigh, `knee${tag}`, 0, -THIGH, 0);
    const ankle = joint(knee, `ankle${tag}`, 0, -SHIN, 0);
    const shoulder = joint(torso, `shoulder${tag}`, side * SHOULDER[0], SHOULDER[1], SHOULDER[2]);
    const elbow = joint(shoulder, `elbow${tag}`, 0, -UPPER_ARM, 0);
    const wrist = joint(elbow, `wrist${tag}`, 0, -FOREARM, 0);
    return { side, hip, thigh, knee, ankle, shoulder, elbow, wrist };
  };
  return { root, shadow, body, pelvis, torso, neck, limbs: [limb(1), limb(-1)] };
}

function poseArm(limb: Limb, arm: ArmPose): void {
  limb.shoulder.rotation.set(-arm.lift, 0, limb.side * arm.swing);
  limb.elbow.rotation.set(-arm.elbow, 0, 0);
  // A soft wrist that follows the elbow a little, so hands never look welded on.
  limb.wrist.rotation.set(-0.18 * arm.elbow - 0.06, 0, 0);
}

function poseLeg(limb: Limb, leg: LegSolve): void {
  limb.hip.rotation.set(0, 0, leg.side);
  limb.thigh.rotation.set(-leg.hip, 0, 0);
  limb.knee.rotation.set(leg.knee, 0, 0);
  limb.ankle.rotation.set(leg.hip - leg.knee, 0, -leg.side);
}

/** Leg angles read back off a captured thigh and knee, for costumes that follow the legs. */
function legFrom(limb: Limb): LegSolve {
  DOWN.set(0, -1, 0).applyQuaternion(limb.thigh.quaternion);
  const knee = 2 * Math.acos(Math.min(1, Math.abs(limb.knee.quaternion.w)));
  return { side: Math.atan2(DOWN.x, -DOWN.y), hip: Math.atan2(DOWN.z, -DOWN.y), knee };
}

const DOWN = new THREE.Vector3();
/** Each skeleton's joints in the captured pose's order, built once. */
const MOCAP_ORDER = new WeakMap<Skeleton, readonly THREE.Object3D[]>();

function mocapOrder(sk: Skeleton): readonly THREE.Object3D[] {
  let order = MOCAP_ORDER.get(sk);
  if (!order) {
    const [l, r] = sk.limbs;
    order = [
      sk.pelvis, sk.torso, sk.neck,
      l.thigh, l.knee, l.ankle, l.shoulder, l.elbow, l.wrist,
      r.thigh, r.knee, r.ankle, r.shoulder, r.elbow, r.wrist,
    ];
    MOCAP_ORDER.set(sk, order);
  }
  return order;
}

/** Puts a captured pose (src/mocap.ts layout) on the joints and returns a stance read back off it. */
function poseMocap(sk: Skeleton, p: Performer, q: Float32Array, groundY: number): Stance {
  const [left, right] = sk.limbs;
  const order = mocapOrder(sk);
  sk.root.position.set(p.x, groundY, p.z);
  sk.body.position.set(0, 0, 0);
  sk.body.rotation.set(0, p.yaw, 0);
  for (let j = 0; j < order.length; j++) order[j].quaternion.set(q[j * 4], q[j * 4 + 1], q[j * 4 + 2], q[j * 4 + 3]);
  left.hip.rotation.set(0, 0, 0);
  right.hip.rotation.set(0, 0, 0);
  const px = q[MOCAP_PELVIS_POS], py = q[MOCAP_PELVIS_POS + 1], pz = q[MOCAP_PELVIS_POS + 2];
  sk.pelvis.position.set(px, py, pz);
  // The floor shadow stays under the hips as the dancer moves about its spot.
  const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
  sk.shadow.position.set(px * c + pz * s, sk.shadow.position.y, -px * s + pz * c);
  sk.shadow.scale.set(1, 1, 1);
  return { hipHeight: py - ANKLE_Y, left: legFrom(left), right: legFrom(right) };
}

/** Poses the shared joints exactly as the original figure did and returns the leg solution. */
export function poseSkeleton(sk: Skeleton, p: Performer, groundY: number): Stance {
  const mix = p.mocapMix ?? 1;
  if (p.mocap && mix >= 1) return poseMocap(sk, p, p.mocap, groundY);
  const stance = poseAuthored(sk, p, groundY);
  if (!p.mocap || mix <= 0) return stance;
  return blendMocap(sk, p.mocap, mix, stance);
}

const MIX_Q = new THREE.Quaternion();

/** Pulls the authored pose toward a captured one by `mix`, for the seams between the two. */
function blendMocap(sk: Skeleton, q: Float32Array, mix: number, stance: Stance): Stance {
  const order = mocapOrder(sk);
  for (let j = 0; j < order.length; j++) {
    MIX_Q.set(q[j * 4], q[j * 4 + 1], q[j * 4 + 2], q[j * 4 + 3]);
    order[j].quaternion.slerp(MIX_Q, mix);
  }
  const [left, right] = sk.limbs;
  left.hip.rotation.z *= 1 - mix;
  right.hip.rotation.z *= 1 - mix;
  const px = q[MOCAP_PELVIS_POS], py = q[MOCAP_PELVIS_POS + 1], pz = q[MOCAP_PELVIS_POS + 2];
  sk.pelvis.position.lerp(MIX_V.set(px, py, pz), mix);
  sk.shadow.position.x *= 1 - mix;
  sk.shadow.position.z *= 1 - mix;
  const hipHeight = stance.hipHeight + (py - ANKLE_Y - stance.hipHeight) * mix;
  return { hipHeight, left: legFrom(left), right: legFrom(right) };
}

const MIX_V = new THREE.Vector3();

function poseAuthored(sk: Skeleton, p: Performer, groundY: number): Stance {
  sk.shadow.position.set(0, sk.shadow.position.y, 0);
  const stance = stanceOf(p, THIGH, SHIN);
  sk.root.position.set(p.x, groundY, p.z);
  sk.body.position.set(0, p.pose.hop, 0);
  sk.body.rotation.set(0, p.yaw, 0);
  // Shadow shrinks slightly when hopping off the floor.
  const sScale = Math.max(0.65, 1 - p.pose.hop * 1.6);
  sk.shadow.scale.set(sScale, 1, sScale);
  sk.pelvis.position.set(p.pose.sway, ANKLE_Y + stance.hipHeight, 0);
  // A captured clip may have rotated the pelvis. Clear it when returning to authored motion.
  sk.pelvis.rotation.set(0, 0, 0);
  sk.torso.rotation.set(p.pose.pitch ?? 0, p.pose.twist, p.pose.lean);
  sk.neck.rotation.set(p.pose.nod, 0, 0);
  const [left, right] = sk.limbs;
  poseLeg(left, stance.left);
  // Pivot after the X/Z ground correction, about the sole's now-upright local Y axis.
  if (p.left.yaw) left.ankle.rotateY(p.left.yaw);
  poseArm(left, p.pose.left);
  poseLeg(right, stance.right);
  if (p.right.yaw) right.ankle.rotateY(p.right.yaw);
  poseArm(right, p.pose.right);
  return stance;
}

const wrapAngle = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** Tracks facing speed between frames for skirt flare and hair swing; allocation free. */
export class SpinMeter {
  private lastYaw = 0;
  private lastBeats = Number.NaN;
  private rate = 0;

  update(yaw: number, beats: number): number {
    const db = beats - this.lastBeats;
    if (db > 0 && db < MAX_FRAME_BEATS) {
      const raw = Math.max(-MAX_SPIN, Math.min(MAX_SPIN, wrapAngle(yaw - this.lastYaw) / db));
      this.rate += (raw - this.rate) * Math.min(1, db * 6);
    } else if (db !== 0) {
      this.rate = 0;
    }
    this.lastYaw = yaw;
    this.lastBeats = beats;
    return this.rate;
  }
}

export function speedOf(p: Performer): number {
  return Math.min(1, p.pose.stride / FULL_STRIDE);
}
