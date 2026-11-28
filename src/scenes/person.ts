// A flat-shaded rigged dancer: feet on the ground, facing +z when yaw = 0, about 1.78 m tall.
// Driven by Performer (route placement, heading, dance pose, foot targets) via two-bone leg IK.
// Several costumes share one skeleton (src/scenes/dancers/rig.ts): the original coat-and-fedora
// figure plus more detailed variants (The Rat among them), each with its own secondary motion.
// The shadow role is the darker silhouette partner for the 4-act story duet and can wear any variant.
import type * as THREE from 'three';
import type { BuiltPart } from '../builder';
import type { Performer } from '../performer';
import { dressAndroid } from './dancers/android';
import { dressClassic } from './dancers/classic';
import { dressDiva } from './dancers/diva';
import { dressRat } from './dancers/rat';
import { dressSanta } from './dancers/santa';
import { createSkeleton, makeHang, poseSkeleton, speedOf, SpinMeter, type Dress, type Motion, type PersonRole } from './dancers/rig';
import { dressStreet } from './dancers/street';
import { dressSuit } from './dancers/suit';

export type { PersonRole } from './dancers/rig';

export interface PersonRig {
  /** Add this to the scene; the parts below hang from it. */
  readonly root: THREE.Group;
  /** Every coloured part of the figure, for palette updates and disposal. */
  readonly parts: readonly BuiltPart[];
  /** Applies a full travelling Performer state at ground height `groundY`. */
  apply(p: Performer, groundY: number, beats: number): void;
}

export type DancerId = 'classic' | 'diva' | 'street' | 'android' | 'suit' | 'rat' | 'santa';

export const DANCER_IDS: readonly DancerId[] = ['classic', 'diva', 'street', 'android', 'suit', 'rat', 'santa'];

export const DANCER_NAMES: Record<DancerId, string> = {
  classic: 'Gent in a coat (original)',
  diva: 'Diva in a flared skirt',
  street: 'Hip-hop kid',
  android: 'City android',
  suit: 'Tuxedo gent',
  rat: 'The Rat (warehouse raver)',
  santa: 'Santa Claus',
};

export const DEFAULT_DANCER: DancerId = 'classic';

const DRESSES: Record<DancerId, Dress> = {
  classic: dressClassic,
  diva: dressDiva,
  street: dressStreet,
  android: dressAndroid,
  suit: dressSuit,
  rat: dressRat,
  santa: dressSanta,
};

export function isDancerId(v: unknown): v is DancerId {
  return typeof v === 'string' && (DANCER_IDS as readonly string[]).includes(v);
}

export function buildPerson(role: PersonRole = 'lead', variant: DancerId = DEFAULT_DANCER): PersonRig {
  const parts: BuiltPart[] = [];
  const sk = createSkeleton(role);
  const dress = DRESSES[isDancerId(variant) ? variant : DEFAULT_DANCER];
  const update = dress(sk, makeHang(parts), role);
  const spin = new SpinMeter();
  // One scratch object rewritten every frame, created on the first frame.
  let motion: Motion | null = null;

  return {
    root: sk.root,
    parts,
    apply(p, groundY, beats) {
      const stance = poseSkeleton(sk, p, groundY);
      const speed = speedOf(p);
      const turn = spin.update(p.yaw, beats);
      if (motion) {
        motion.p = p;
        motion.beats = beats;
        motion.stance = stance;
        motion.speed = speed;
        motion.spin = turn;
      } else {
        motion = { p, beats, stance, speed, spin: turn };
      }
      update(motion);
    },
  };
}
