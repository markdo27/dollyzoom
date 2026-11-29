// The Rat: the city's underground raver, the one still dancing in the warehouse at 6 a.m. Wiry, not
// heavy: a narrow chest under a cropped dark tank, a soft hunch behind the neck so the head juts
// forward and low, glow bands on the wrists, pale paws with claws, lean legs over chunky sneakers, a long segmented tail (rat-tail.ts) and a head with a long snout, round
// ears, whiskers, shutter shades and a bucket hat (rat-head.ts). One accent colour (the signal key)
// carries every glow, so the rest stays fur, ink and pale. Same skeleton as every dancer, so leg IK
// and the routines drive it unchanged.
import type { PartBuilder } from '../../builder';
import type { PaletteKey } from '../../palette';
import { band, sneaker } from './parts';
import { buildRatHead, type HeadKeys } from './rat-head';
import { buildTail, type TailKeys } from './rat-tail';
import { FOREARM, SHIN, THIGH, UPPER_ARM, type Dress } from './rig';

interface Look extends HeadKeys, TailKeys {
  readonly tank: PaletteKey;
  readonly glow: PaletteKey;
  readonly shoe: PaletteKey;
  readonly sole: PaletteKey;
  readonly palm: PaletteKey;
  readonly claw: PaletteKey;
}

// Fur sits on mid greys in every palette, so the rat reads against pale walls and dark floors alike.
// The signal key is the only accent (noir red keeps it alive); clothes stay in the ink keys.
const LEAD: Look = {
  fur: 'tileAlt', furDark: 'beam', belly: 'tile', pink: 'signal', teeth: 'light', eye: 'dark', glint: 'light',
  hat: 'slab', hatBand: 'signal', shades: 'dark', root: 'tileAlt', bare: 'rail', tank: 'slab',
  glow: 'signal', shoe: 'light', sole: 'slab', palm: 'tile', claw: 'pillar',
};
const SHADOW: Look = {
  fur: 'slab', furDark: 'dark', belly: 'beam', pink: 'light', teeth: 'light', eye: 'dark', glint: 'light',
  hat: 'dark', hatBand: 'light', shades: 'dark', root: 'slab', bare: 'beam', tank: 'dark',
  glow: 'light', shoe: 'dark', sole: 'light', palm: 'beam', claw: 'beam',
};

/** A box with its four vertical edges cut back by `cut`: reads round in the flat toon shading. */
function chamfer(p: PartBuilder, key: PaletteKey, b: readonly [number, number, number, number, number, number], cut: number): void {
  const [x0, x1, y0, y1, z0, z1] = b;
  p.box(key, [x0, x1, y0, y1, z0 + cut, z1 - cut]);
  p.box(key, [x0 + cut, x1 - cut, y0, y1, z0, z1]);
}

/** Lean pear: a small belly, narrow chest, a soft hunch behind the neck; cropped tank over the chest. */
function body(p: PartBuilder, k: Look): void {
  chamfer(p, k.fur, [-0.2, 0.2, -0.08, 0.2, -0.13, 0.14], 0.065);
  chamfer(p, k.fur, [-0.17, 0.17, 0.18, 0.42, -0.12, 0.12], 0.055);
  chamfer(p, k.fur, [-0.13, 0.13, 0.4, 0.56, -0.11, 0.09], 0.045);
  // Shoulder caps bridging to the arms, kept slim.
  for (const x of [0.11, -0.3]) chamfer(p, k.fur, [x, x + 0.19, 0.44, 0.55, -0.06, 0.06], 0.022);
  // The hunch: one rounded swell of fur behind the shoulders, easing into the neck.
  chamfer(p, k.fur, [-0.12, 0.12, 0.34, 0.6, -0.17, -0.04], 0.06);
  chamfer(p, k.fur, [-0.08, 0.08, 0.56, 0.7, -0.14, -0.02], 0.04);
  p.box(k.furDark, [-0.025, 0.025, 0.42, 0.66, -0.172, -0.15], false);
  // Cropped tank: a front panel with thin straps over the shoulders and a glow hem.
  p.box(k.tank, [-0.155, 0.155, 0.22, 0.47, 0.09, 0.128]);
  p.box(k.tank, [-0.12, 0.12, 0.47, 0.52, 0.07, 0.1]);
  for (const x of [0.06, -0.1]) p.box(k.tank, [x, x + 0.04, 0.5, 0.6, -0.15, 0.09]);
  band(p, k.glow, 0.16, 0.09, 0.132, 0.22, 0.016, false);
}

/** Small paw: pale palm, four claws and a thumb nub, hanging from the wrist. */
function paw(p: PartBuilder, side: number, k: Look): void {
  p.box(k.palm, [-0.03, 0.03, -0.06, 0.005, -0.032, 0.04]);
  for (let i = 0; i < 4; i++) {
    const z = -0.024 + i * 0.016;
    p.box(k.claw, [-0.006, 0.006, -0.095, -0.05, z, z + 0.01], false);
  }
  p.box(k.palm, [-side * 0.018, -side * 0.032, -0.045, -0.018, 0.028, 0.046], false);
}

export const dressRat: Dress = (sk, hang, role) => {
  const k = role === 'lead' ? LEAD : SHADOW;
  const { torso, neck, pelvis } = sk;

  // Rump: round hips on the pelvis so the hips stay round when the torso leans.
  hang(pelvis, (p) => chamfer(p, k.fur, [-0.19, 0.19, -0.12, 0.06, -0.15, 0.11], 0.055));
  hang(torso, (p) => body(p, k));
  const head = buildRatHead(neck, hang, k);
  const tail = buildTail(pelvis, hang, k);

  for (const limb of sk.limbs) {
    const s = limb.side;
    // Lean haunch narrowing to a thin shin over chunky rave sneakers.
    hang(limb.thigh, (p) => {
      chamfer(p, k.fur, [-0.08, 0.08, -0.22, 0.05, -0.11, 0.09], 0.03);
      chamfer(p, k.fur, [-0.06, 0.06, -THIGH, -0.2, -0.07, 0.06], 0.018);
    });
    hang(limb.knee, (p) => {
      chamfer(p, k.fur, [-0.045, 0.045, -SHIN + 0.03, 0.02, -0.05, 0.048], 0.013);
      band(p, k.furDark, 0.052, -0.058, 0.054, -SHIN + 0.05, 0.04);
    });
    hang(limb.ankle, (p) => sneaker(p, s, { upper: k.shoe, sole: k.sole, trim: k.sole }));
    hang(limb.shoulder, (p) => chamfer(p, k.fur, [-0.048, 0.048, -UPPER_ARM, 0.04, -0.052, 0.05], 0.015));
    hang(limb.elbow, (p) => {
      chamfer(p, k.fur, [-0.038, 0.038, -FOREARM + 0.01, 0.02, -0.042, 0.04], 0.01);
      band(p, k.glow, 0.042, -0.046, 0.044, -FOREARM + 0.03, 0.03);
    });
    hang(limb.wrist, (p) => paw(p, s, k));
  }

  return (m) => {
    head(m);
    tail(m);
  };
};
