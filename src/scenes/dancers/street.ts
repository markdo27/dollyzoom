// Street: oversized hoodie with the hood down, kangaroo pocket and swinging drawstrings, a
// backwards cap, headphones round the neck, baggy cargo pants with side pockets and stacked cuffs,
// chunky sneakers with thick soles and laces, and a wallet chain that bounces on the hip.
import type { PaletteKey } from '../../palette';
import { band, ears, face, hand, sneaker } from './parts';
import { FOREARM, SHIN, THIGH, UPPER_ARM, joint, type Dress } from './rig';

interface Look {
  readonly hoodie: PaletteKey;
  readonly lining: PaletteKey;
  readonly string: PaletteKey;
  readonly pants: PaletteKey;
  readonly skin: PaletteKey;
  readonly cap: PaletteKey;
  readonly shoe: PaletteKey;
  readonly sole: PaletteKey;
  readonly phones: PaletteKey;
  readonly metal: PaletteKey;
  readonly ink: PaletteKey;
}

const LEAD: Look = {
  hoodie: 'yellow', lining: 'slab', string: 'light', pants: 'glass', skin: 'tileAlt', cap: 'accent',
  shoe: 'signal', sole: 'light', phones: 'slab', metal: 'rail', ink: 'dark',
};
const SHADOW: Look = {
  hoodie: 'dark', lining: 'slab', string: 'light', pants: 'slab', skin: 'beam', cap: 'dark',
  shoe: 'slab', sole: 'light', phones: 'dark', metal: 'light', ink: 'dark',
};

const BEAT = Math.PI * 2;

export const dressStreet: Dress = (sk, hang, role) => {
  const k = role === 'lead' ? LEAD : SHADOW;
  const { torso, neck, pelvis } = sk;

  // Boxy hoodie body with ribbed hem, kangaroo pocket, the hood folded on the back, headphones.
  hang(torso, (p) => {
    p.box(k.hoodie, [-0.275, 0.275, 0.02, 0.59, -0.15, 0.14]);
    p.box(k.hoodie, [-0.265, 0.265, -0.07, 0.025, -0.14, 0.13]);
    p.box(k.hoodie, [-0.15, 0.15, 0.07, 0.25, 0.14, 0.165]);
    p.line([-0.15, 0.25, 0.166], [-0.11, 0.1, 0.166]);
    p.line([0.15, 0.25, 0.166], [0.11, 0.1, 0.166]);
    p.line([0, 0.27, 0.141], [0, 0.58, 0.141]);
    // Shoulder seams.
    for (const s of [1, -1]) p.line([s * 0.12, 0.59, -0.15], [s * 0.12, 0.59, 0.14]);
    // Hood lying on the back, with its dark lining showing at the opening.
    p.box(k.hoodie, [-0.18, 0.18, 0.38, 0.66, -0.25, -0.13]);
    p.box(k.lining, [-0.13, 0.13, 0.52, 0.665, -0.22, -0.14], false);
    p.box(k.hoodie, [-0.15, 0.15, 0.56, 0.64, -0.14, 0.15]);
    // Headphones: band behind the neck, a cup either side over the hood collar.
    p.box(k.phones, [-0.15, 0.15, 0.64, 0.67, -0.11, -0.07]);
    for (const s of [1, -1]) {
      p.box(k.phones, [s * 0.12, s * 0.175, 0.6, 0.71, -0.06, 0.06]);
      p.box(k.metal, [s * 0.175, s * 0.185, 0.625, 0.685, -0.035, 0.035], false);
    }
  });

  // Drawstrings with metal aglets swing from the hood opening.
  const strings = [1, -1].map((s) => {
    const j = joint(torso, `drawstring${s > 0 ? 'L' : 'R'}`, s * 0.055, 0.58, 0.155);
    hang(j, (p) => {
      p.box(k.string, [-0.008, 0.008, -0.2, 0.0, -0.008, 0.008], false);
      p.box(k.metal, [-0.012, 0.012, -0.235, -0.195, -0.012, 0.012]);
    });
    return j;
  });

  // Wallet chain looping from the belt to the back pocket on the right hip.
  const chain = joint(pelvis, 'walletChain', -0.235, 0.04, -0.02);
  hang(chain, (p) => {
    p.box(k.metal, [-0.008, 0.008, -0.17, 0.0, 0.055, 0.07], false);
    p.box(k.metal, [-0.008, 0.008, -0.17, -0.155, -0.09, 0.07], false);
    p.box(k.metal, [-0.008, 0.008, -0.17, 0.0, -0.09, -0.075], false);
  });

  // Head: face, ears, short sides, backwards cap with the brim over the nape.
  hang(neck, (p) => {
    p.box(k.skin, [-0.058, 0.058, -0.01, 0.08, -0.058, 0.058]);
    p.box(k.skin, [-0.1, 0.1, 0.07, 0.29, -0.1, 0.105]);
    face(p, { front: 0.105, eyeY: 0.19, skin: k.skin, ink: k.ink });
    ears(p, k.skin, 0.1, 0.18);
    for (const s of [1, -1]) p.box(k.lining, [s * 0.092, s * 0.104, 0.17, 0.25, -0.09, 0.02], false);
    p.box(k.cap, [-0.112, 0.112, 0.225, 0.335, -0.115, 0.115]);
    p.box(k.cap, [-0.095, 0.095, 0.225, 0.25, -0.27, -0.11]);
    p.box(k.metal, [-0.02, 0.02, 0.335, 0.35, -0.02, 0.02], false);
    // Snapback opening on the forehead.
    p.box(k.lining, [-0.045, 0.045, 0.235, 0.27, 0.112, 0.118], false);
    for (const s of [1, -1]) p.line([s * 0.112, 0.335, 0], [0, 0.335, s * 0.115]);
  });

  for (const limb of sk.limbs) {
    const s = limb.side;
    // Baggy cargo pants: side pocket with flap on the thigh, bunched cuffs over the sneakers.
    hang(limb.thigh, (p) => {
      p.box(k.pants, [-0.098, 0.098, -THIGH, 0.04, -0.125, 0.1]);
      p.box(k.pants, [s * 0.098, s * 0.128, -0.31, -0.13, -0.07, 0.06]);
      p.box(k.pants, [s * 0.098, s * 0.134, -0.155, -0.12, -0.075, 0.065]);
      p.line([-0.098, -0.03, 0.101], [0.098, -0.03, 0.101]);
    });
    hang(limb.knee, (p) => {
      p.box(k.pants, [-0.092, 0.092, -SHIN + 0.06, 0.03, -0.115, 0.09]);
      band(p, k.pants, 0.1, -0.12, 0.098, -SHIN + 0.07, 0.04);
      band(p, k.pants, 0.104, -0.124, 0.1, -SHIN + 0.035, 0.035);
    });
    hang(limb.ankle, (p) => sneaker(p, s, { upper: k.shoe, sole: k.sole, trim: k.sole }));
    // Dropped-shoulder sleeves with ribbed cuffs.
    hang(limb.shoulder, (p) => p.box(k.hoodie, [-0.072, 0.072, -UPPER_ARM, 0.04, -0.09, 0.08]));
    hang(limb.elbow, (p) => {
      p.box(k.hoodie, [-0.066, 0.066, -FOREARM + 0.035, 0.02, -0.08, 0.072]);
      band(p, k.hoodie, 0.05, -0.058, 0.058, -FOREARM + 0.015, 0.04);
      p.line([-0.05, -FOREARM + 0.02, 0.059], [0.05, -FOREARM + 0.02, 0.059]);
    });
    hang(limb.wrist, (p) => hand(p, s, { skin: k.skin }));
  }

  return ({ p, beats, speed }) => {
    const pose = p.pose;
    const bounce = Math.sin(BEAT * (beats - 0.15));
    const kick = pose.hop * 5 + 0.25 * speed;
    for (let i = 0; i < strings.length; i++) {
      const s = i === 0 ? 1 : -1;
      strings[i].rotation.set(
        -0.08 - kick * 0.6 + 0.1 * bounce + pose.nod * 0.3,
        0,
        -pose.lean * 1.1 - pose.sway * 2 + s * 0.04 + 0.06 * Math.sin(BEAT * (beats - 0.3) + s),
      );
    }
    chain.rotation.set(0.12 * Math.sin(BEAT * (beats - 0.2)) * (0.4 + speed), 0, -0.25 * bounce * (0.3 + kick) - pose.sway * 2.5 - 0.1);
  };
};
