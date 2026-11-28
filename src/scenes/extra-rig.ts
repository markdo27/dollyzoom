// Puts a secondary character (src/extras.ts) on the shared skeleton, in its costume, plus the
// crate it stands on if it has one. One rig per spot; src/scene.ts poses them every frame.
import * as THREE from 'three';
import { PartBuilder, type BuiltPart } from '../builder';
import { extraAt, type ExtraSpot, type ExtraWorld } from '../extras';
import { EXTRA_LOOKS, dressExtra } from './dancers/extra';
import { createSkeleton, makeHang, poseSkeleton, speedOf, type Motion } from './dancers/rig';

export interface ExtraRig {
  readonly spot: ExtraSpot;
  /** Add this to the scene. */
  readonly root: THREE.Group;
  readonly parts: readonly BuiltPart[];
  /** Where the figure stands now (it moves when walking). */
  readonly at: { x: number; z: number };
  apply(beats: number, world: ExtraWorld): void;
}

const CRATE_HALF = 0.2;

function crate(spot: ExtraSpot, height: number): BuiltPart {
  const p = new PartBuilder();
  const top = spot.y ?? 0;
  const [x, z] = [spot.x, spot.z];
  p.box('beam', [x - CRATE_HALF, x + CRATE_HALF, top - height, top, z - CRATE_HALF, z + CRATE_HALF]);
  p.line([x - CRATE_HALF, top - height / 2, z + CRATE_HALF + 0.002], [x + CRATE_HALF, top - height / 2, z + CRATE_HALF + 0.002]);
  return p.build();
}

export function buildExtra(spot: ExtraSpot): ExtraRig {
  const parts: BuiltPart[] = [];
  const look = EXTRA_LOOKS[spot.look];
  const sk = createSkeleton('shadow');
  sk.root.scale.setScalar(look.scale);
  const update = dressExtra(look)(sk, makeHang(parts), 'shadow');
  const root = new THREE.Group();
  root.name = `extra-${spot.look}`;
  root.add(sk.root);
  if (spot.crate) {
    const c = crate(spot, spot.crate);
    root.add(c.group);
    parts.push(c);
  }
  const groundY = spot.y ?? 0;
  const at = { x: spot.x, z: spot.z };
  let motion: Motion | null = null;
  return {
    spot,
    root,
    parts,
    at,
    apply(beats, world) {
      const p = extraAt(spot, beats, world);
      at.x = p.x;
      at.z = p.z;
      const stance = poseSkeleton(sk, p, groundY);
      const speed = speedOf(p);
      if (motion) {
        motion.p = p;
        motion.beats = beats;
        motion.stance = stance;
        motion.speed = speed;
      } else {
        motion = { p, beats, stance, speed, spin: 0 };
      }
      update(motion);
    },
  };
}
