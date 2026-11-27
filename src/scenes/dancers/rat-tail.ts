// The Rat's long segmented tail: a chain of tapering joints hanging off the back of the pelvis.
// It droops toward the floor, sweeps out to one side and curls round at the tip, trails the hip
// sway, flies out in a spin and sends a whip down its length on every beat, each segment a
// little later than the one before.
import type * as THREE from 'three';
import type { PaletteKey } from '../../palette';
import { joint, type Hang, type Motion } from './rig';

export interface TailKeys {
  /** Furry root of the tail. */
  readonly root: PaletteKey;
  /** Bare, scaly rest of the tail. */
  readonly bare: PaletteKey;
}

const SEGMENTS = 8;
const SEGMENT_LEN = 0.12;
const ROOT_HALF = 0.045;
const TIP_HALF = 0.009;
/** The root points back and down; each later segment curls back up a little. */
const ROOT_PITCH = -1.1;
const CURL = 0.07;
/** The tail sweeps out to one side and curls round, so it shows in a front view too. */
const ROOT_YAW = 0.55;
const CURL_YAW = -0.14;
/** Beats each segment trails the one before it. */
const LAG = 0.06;
const SWING = 0.12;
const WHIP = 0.16;
const MAX_SPIN_LIFT = 0.25;
const MAX_TRAIL = 0.45;
const TAU = 2 * Math.PI;

const frac = (v: number): number => v - Math.floor(v);

/** A kick that runs along the tail: rises fast after the beat and dies out before the next one. */
function whipAt(beats: number): number {
  const u = frac(beats);
  return Math.sin(TAU * u) * Math.exp(-4 * u);
}

/** Hangs the tail on `parent` (the pelvis) and returns its per-frame update (allocation free). */
export function buildTail(parent: THREE.Object3D, hang: Hang, keys: TailKeys): (m: Motion) => void {
  const links: THREE.Group[] = [];
  let at: THREE.Object3D = parent;
  for (let i = 0; i < SEGMENTS; i++) {
    const half = ROOT_HALF + ((TIP_HALF - ROOT_HALF) * i) / (SEGMENTS - 1);
    const link = i === 0 ? joint(at, 'tail0', 0, -0.03, -0.15) : joint(at, `tail${i}`, 0, 0, -SEGMENT_LEN);
    link.rotation.order = 'YXZ';
    const key = i === 0 ? keys.root : keys.bare;
    // Segments overlap a touch so the chain never shows gaps when it bends.
    hang(link, (p) => p.box(key, [-half, half, -half, half, -SEGMENT_LEN - half * 0.6, half * 0.4]));
    links.push(link);
    at = link;
  }

  return ({ p, beats, speed, spin }) => {
    const pose = p.pose;
    const spinLift = Math.min(MAX_SPIN_LIFT, Math.abs(spin) * 0.1);
    const trail = Math.max(-MAX_TRAIL, Math.min(MAX_TRAIL, -spin * 0.06));
    // The tail swings opposite the hips, so a hip sway reads all the way to the tip.
    const hips = -pose.sway * 3.2 - pose.twist * 0.6;
    for (let i = 0; i < SEGMENTS; i++) {
      const t = beats - i * LAG;
      const swing = SWING * Math.sin(Math.PI * t);
      const whip = WHIP * whipAt(t) * (0.4 + i / SEGMENTS);
      const yaw = (i === 0 ? ROOT_YAW + hips + trail : CURL_YAW + trail * 0.15) + swing + whip;
      const pitch =
        i === 0
          ? ROOT_PITCH + pose.drop * 2.2 + pose.hop * 4 + 0.25 * speed + spinLift
          : CURL + 0.04 * Math.sin(TAU * (t - 0.2)) + spinLift * 0.1;
      links[i].rotation.set(pitch, yaw, 0);
    }
  };
}
