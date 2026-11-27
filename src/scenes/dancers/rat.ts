// The Rat: the city's underground raver, the one still dancing in the warehouse at 6 a.m. A
// hunched, pear-shaped fur body with a darker back and a pale belly, an open rave vest, glow bands
// on the wrists, small pink-palmed paws with claws, thick haunches over chunky sneakers, a long
// segmented tail (rat-tail.ts) and a head with snout, round ears, whiskers and a bucket hat
// (rat-head.ts). Same skeleton as every dancer, so leg IK and the routines drive it unchanged.
import type { PartBuilder } from '../../builder';
import type { PaletteKey } from '../../palette';
import { band, sneaker } from './parts';
import { buildRatHead, type HeadKeys } from './rat-head';
import { buildTail, type TailKeys } from './rat-tail';
import { FOREARM, SHIN, THIGH, UPPER_ARM, type Dress } from './rig';

interface Look extends HeadKeys, TailKeys {
  readonly vest: PaletteKey;
  readonly glow: PaletteKey;
  readonly shoe: PaletteKey;
  readonly sole: PaletteKey;
  readonly palm: PaletteKey;
  readonly claw: PaletteKey;
}

// Fur sits on mid greys in every palette, so the rat reads against pale walls and dark floors alike;
// the pink parts and glow bands use the signal key, the one colour noir red keeps alive.
const LEAD: Look = {
  fur: 'tileAlt', furDark: 'beam', belly: 'rail', pink: 'signal', teeth: 'light', eye: 'dark', glint: 'light',
  hat: 'yellow', hatBand: 'slab', root: 'tileAlt', bare: 'pillar', vest: 'accent', glow: 'signal',
  shoe: 'light', sole: 'slab', palm: 'signal', claw: 'pillar',
};
const SHADOW: Look = {
  fur: 'slab', furDark: 'dark', belly: 'beam', pink: 'light', teeth: 'light', eye: 'dark', glint: 'light',
  hat: 'dark', hatBand: 'light', root: 'slab', bare: 'beam', vest: 'dark', glow: 'light',
  shoe: 'dark', sole: 'light', palm: 'light', claw: 'beam',
};

/** Pear-shaped body, hump on the upper back, pale belly, open vest over the chest. */
function body(p: PartBuilder, k: Look): void {
  // Pear: a round pot belly low down, narrowing to sloped shoulders.
  p.box(k.fur, [-0.26, 0.26, -0.09, 0.26, -0.15, 0.15]);
  p.box(k.fur, [-0.2, 0.2, 0.24, 0.5, -0.13, 0.12]);
  p.box(k.fur, [-0.15, 0.15, 0.48, 0.6, -0.11, 0.1]);
  p.box(k.fur, [-0.3, 0.3, 0.46, 0.56, -0.08, 0.07]);
  p.box(k.belly, [-0.1, 0.1, -0.02, 0.28, 0.15, 0.162]);
  p.box(k.belly, [-0.075, 0.075, 0.3, 0.44, 0.12, 0.132]);
  // The hunch: a darker hump rising from mid back up into the neck.
  p.box(k.furDark, [-0.18, 0.18, 0.2, 0.55, -0.2, -0.12]);
  p.box(k.furDark, [-0.14, 0.14, 0.5, 0.66, -0.17, -0.05]);
  // Open vest: two front panels with the belly showing between them, a back panel over the hump.
  for (const s of [1, -1]) {
    p.box(k.vest, [s * 0.1, s * 0.212, 0.24, 0.54, -0.14, 0.137]);
    p.line([s * 0.1, 0.24, 0.138], [s * 0.1, 0.54, 0.138]);
  }
  p.box(k.vest, [-0.09, 0.09, 0.22, 0.54, -0.21, -0.14]);
}

/** Small paw: pink palm, four pale claws and a thumb nub, hanging from the wrist. */
function paw(p: PartBuilder, side: number, k: Look): void {
  p.box(k.palm, [-0.032, 0.032, -0.065, 0.005, -0.034, 0.044]);
  for (let i = 0; i < 4; i++) {
    const z = -0.024 + i * 0.017;
    p.box(k.claw, [-0.007, 0.007, -0.1, -0.055, z, z + 0.011], false);
  }
  p.box(k.palm, [-side * 0.02, -side * 0.034, -0.05, -0.02, 0.03, 0.05], false);
}

export const dressRat: Dress = (sk, hang, role) => {
  const k = role === 'lead' ? LEAD : SHADOW;
  const { torso, neck, pelvis } = sk;

  // Rump: wide haunches on the pelvis so the hips stay round when the torso leans.
  hang(pelvis, (p) => p.box(k.fur, [-0.235, 0.235, -0.12, 0.05, -0.17, 0.11]));
  hang(torso, (p) => body(p, k));
  const head = buildRatHead(neck, hang, k);
  const tail = buildTail(pelvis, hang, k);

  for (const limb of sk.limbs) {
    const s = limb.side;
    // Thick furry haunch narrowing to a thin shin over chunky rave sneakers.
    hang(limb.thigh, (p) => {
      p.box(k.fur, [-0.1, 0.1, -0.22, 0.04, -0.14, 0.11]);
      p.box(k.fur, [-0.075, 0.075, -THIGH, -0.2, -0.1, 0.075]);
    });
    hang(limb.knee, (p) => {
      p.box(k.fur, [-0.058, 0.058, -SHIN + 0.03, 0.02, -0.07, 0.06]);
      band(p, k.belly, 0.064, -0.076, 0.066, -SHIN + 0.05, 0.04);
    });
    hang(limb.ankle, (p) => sneaker(p, s, { upper: k.shoe, sole: k.sole, trim: k.sole }));
    hang(limb.shoulder, (p) => p.box(k.fur, [-0.055, 0.055, -UPPER_ARM, 0.04, -0.062, 0.06]));
    hang(limb.elbow, (p) => {
      p.box(k.fur, [-0.044, 0.044, -FOREARM + 0.01, 0.02, -0.05, 0.048]);
      band(p, k.glow, 0.048, -0.054, 0.052, -FOREARM + 0.03, 0.03);
    });
    hang(limb.wrist, (p) => paw(p, s, k));
  }

  return (m) => {
    head(m);
    tail(m);
  };
};
