// Suit: a white dinner jacket with black peaked lapels, bow tie, shirt studs, pocket square and
// shirt cuffs with cufflinks; black trousers with a satin side stripe, polished oxfords and slicked
// hair with a side part. The jacket's front quarters swing with the stride.
import type { PaletteKey } from '../../palette';
import { band, ears, face, hand, oxford } from './parts';
import { FOREARM, SHIN, THIGH, UPPER_ARM, joint, type Dress } from './rig';

interface Look {
  readonly jacket: PaletteKey;
  readonly lapel: PaletteKey;
  readonly shirt: PaletteKey;
  readonly tie: PaletteKey;
  readonly pants: PaletteKey;
  readonly stripe: PaletteKey;
  readonly skin: PaletteKey;
  readonly hair: PaletteKey;
  readonly square: PaletteKey;
  readonly gold: PaletteKey;
  readonly shoe: PaletteKey;
  readonly shine: PaletteKey;
  readonly ink: PaletteKey;
}

const LEAD: Look = {
  jacket: 'sign', lapel: 'slab', shirt: 'light', tie: 'dark', pants: 'slab', stripe: 'dark', skin: 'tileAlt',
  hair: 'dark', square: 'signal', gold: 'yellow', shoe: 'dark', shine: 'light', ink: 'dark',
};
const SHADOW: Look = {
  jacket: 'dark', lapel: 'slab', shirt: 'light', tie: 'dark', pants: 'slab', stripe: 'dark', skin: 'beam',
  hair: 'dark', square: 'light', gold: 'light', shoe: 'dark', shine: 'light', ink: 'dark',
};

const BEAT = Math.PI * 2;
/** Lapels fall from the collar toward the button at this slope, radians. */
const LAPEL_TILT = 0.36;

export const dressSuit: Dress = (sk, hang, role) => {
  const k = role === 'lead' ? LEAD : SHADOW;
  const { torso, neck } = sk;

  hang(torso, (p) => {
    // Jacket body, shirt front and bow tie at the collar.
    p.box(k.jacket, [-0.25, 0.25, 0.0, 0.59, -0.13, 0.115]);
    p.box(k.shirt, [-0.075, 0.075, 0.3, 0.6, 0.11, 0.122]);
    p.box(k.shirt, [-0.07, 0.07, 0.58, 0.64, -0.07, 0.08]);
    p.box(k.tie, [-0.065, -0.012, 0.545, 0.595, 0.122, 0.14]);
    p.box(k.tie, [0.012, 0.065, 0.545, 0.595, 0.122, 0.14]);
    p.box(k.tie, [-0.014, 0.014, 0.55, 0.59, 0.122, 0.146]);
    for (const y of [0.4, 0.47]) p.box(k.tie, [-0.009, 0.009, y, y + 0.018, 0.122, 0.128], false);
    // Single button, breast pocket with the square, hip pocket flaps, back vent seam.
    p.box(k.tie, [-0.014, 0.014, 0.26, 0.29, 0.115, 0.124], false);
    p.box(k.square, [0.1, 0.19, 0.44, 0.48, 0.115, 0.124]);
    p.box(k.square, [0.11, 0.135, 0.48, 0.5, 0.115, 0.124], false);
    p.box(k.square, [0.15, 0.175, 0.48, 0.505, 0.115, 0.124], false);
    p.line([0.095, 0.44, 0.125], [0.2, 0.44, 0.125]);
    for (const s of [1, -1]) p.box(k.jacket, [s * 0.09, s * 0.21, 0.12, 0.145, 0.115, 0.13]);
    p.line([0, 0.0, -0.131], [0, 0.22, -0.131]);
  });

  // Peaked lapels: static tilted strips from the shoulder line down to the button.
  for (const s of [1, -1]) {
    const lapel = joint(torso, `lapel${s > 0 ? 'L' : 'R'}`, s * 0.04, 0.27, 0.12);
    lapel.rotation.set(0, 0, -s * LAPEL_TILT);
    hang(lapel, (p) => {
      p.box(k.lapel, [s * 0.0, s * 0.055, 0.0, 0.34, 0.0, 0.014]);
      p.box(k.lapel, [s * 0.04, s * 0.11, 0.25, 0.3, 0.0, 0.014]);
    });
  }

  // Jacket front quarters below the button; they part and swing with the stride.
  const quarters = [1, -1].map((s) => {
    const q = joint(torso, `jacketQuarter${s > 0 ? 'L' : 'R'}`, s * 0.125, 0.02, 0.0);
    hang(q, (p) => {
      p.box(k.jacket, [-0.125, 0.125, -0.16, 0.02, -0.125, 0.11]);
      p.line([-s * 0.125, -0.16, 0.111], [s * 0.06, -0.16, 0.111]);
    });
    return q;
  });

  // Head: slicked hair with a side part, sideburns, face and ears.
  hang(neck, (p) => {
    p.box(k.skin, [-0.058, 0.058, -0.01, 0.07, -0.058, 0.058]);
    p.box(k.skin, [-0.1, 0.1, 0.06, 0.28, -0.1, 0.105]);
    face(p, { front: 0.105, eyeY: 0.18, skin: k.skin, ink: k.ink });
    ears(p, k.skin, 0.1, 0.17);
    p.box(k.hair, [-0.108, 0.108, 0.235, 0.315, -0.112, 0.112]);
    p.box(k.hair, [-0.106, 0.106, 0.13, 0.25, -0.112, -0.045]);
    for (const s of [1, -1]) p.box(k.hair, [s * 0.098, s * 0.108, 0.15, 0.25, -0.05, 0.05]);
    p.box(k.hair, [-0.1, 0.06, 0.29, 0.335, -0.09, 0.11]);
    p.box(k.shine, [0.03, 0.04, 0.316, 0.337, -0.08, 0.1], false);
  });

  for (const limb of sk.limbs) {
    const s = limb.side;
    // Sharp trousers: front crease line and a satin stripe down the outer seam.
    hang(limb.thigh, (p) => {
      p.box(k.pants, [-0.082, 0.082, -THIGH, 0, -0.105, 0.08]);
      p.box(k.stripe, [s * 0.082, s * 0.088, -THIGH, -0.05, -0.02, 0.02], false);
      p.line([0, -THIGH, 0.081], [0, -0.05, 0.081]);
    });
    hang(limb.knee, (p) => {
      p.box(k.pants, [-0.076, 0.076, -SHIN + 0.01, 0.02, -0.098, 0.074]);
      p.box(k.stripe, [s * 0.076, s * 0.082, -SHIN + 0.01, 0.0, -0.02, 0.02], false);
      p.line([0, -SHIN + 0.01, 0.075], [0, 0.0, 0.075]);
    });
    hang(limb.ankle, (p) => oxford(p, { upper: k.shoe, sole: k.shoe, trim: k.shine }));
    hang(limb.shoulder, (p) => {
      p.box(k.jacket, [-0.066, 0.066, -UPPER_ARM, 0.035, -0.088, 0.072]);
      p.box(k.jacket, [-0.07 + s * 0.01, 0.07 + s * 0.01, -0.03, 0.045, -0.092, 0.076]);
    });
    hang(limb.elbow, (p) => {
      p.box(k.jacket, [-0.058, 0.058, -FOREARM + 0.02, 0.02, -0.078, 0.064]);
      band(p, k.shirt, 0.046, -0.054, 0.054, -FOREARM + 0.008, 0.034);
      p.box(k.gold, [s * 0.046, s * 0.054, -FOREARM - 0.002, -FOREARM + 0.016, -0.01, 0.01], false);
    });
    hang(limb.wrist, (p) => hand(p, s, { skin: k.skin }));
  }

  return ({ p, beats, speed, stance }) => {
    const pose = p.pose;
    for (let i = 0; i < quarters.length; i++) {
      const leg = i === 0 ? stance.left : stance.right;
      const s = i === 0 ? 1 : -1;
      const lift = Math.max(0, leg.hip) * 0.55 + pose.hop * 2 + 0.03 * Math.sin(BEAT * (beats - 0.2));
      quarters[i].rotation.set(-lift - 0.05 * speed, 0, s * (0.04 + pose.hop * 0.6) - pose.sway * 1.2);
    }
  };
};
