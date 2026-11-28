// Santa Claus: a red coat over a round belly, white fur at the collar, placket, cuffs and hem, a
// wide black belt with a gold buckle, red trousers tucked into tall black boots with fur tops,
// white gloves, a full white beard and moustache, little round spectacles and a floppy red hat
// whose tip and pom-pom bounce on the beat. The coat hem swings with the stride.
import type { PaletteKey } from '../../palette';
import { band, boot, ears, face, hand } from './parts';
import { FOREARM, SHIN, THIGH, UPPER_ARM, joint, type Dress } from './rig';

interface Look {
  readonly coat: PaletteKey;
  readonly fur: PaletteKey;
  readonly beard: PaletteKey;
  readonly skin: PaletteKey;
  readonly belt: PaletteKey;
  readonly buckle: PaletteKey;
  readonly boot: PaletteKey;
  readonly sole: PaletteKey;
  readonly glove: PaletteKey;
  readonly cheek: PaletteKey;
  readonly ink: PaletteKey;
}

// Red coat in `signal`: it is the one live colour in Noir Red, so Santa keeps his red there too.
const LEAD: Look = {
  coat: 'signal', fur: 'sign', beard: 'light', skin: 'tileAlt', belt: 'dark', buckle: 'yellow',
  boot: 'dark', sole: 'slab', glove: 'light', cheek: 'signal', ink: 'dark',
};
const SHADOW: Look = {
  coat: 'dark', fur: 'beam', beard: 'light', skin: 'beam', belt: 'slab', buckle: 'light',
  boot: 'slab', sole: 'dark', glove: 'beam', cheek: 'beam', ink: 'dark',
};

const BEAT = Math.PI * 2;
/** Belly bulge: how far the coat front sticks out past the chest, metres. */
const BELLY = 0.09;
const CHEST_FRONT = 0.125;

export const dressSanta: Dress = (sk, hang, role) => {
  const k = role === 'lead' ? LEAD : SHADOW;
  const { torso, neck } = sk;
  const front = CHEST_FRONT + BELLY;

  hang(torso, (p) => {
    // Coat body with the belly pushed out in front, a fur collar and a fur placket down the middle.
    p.box(k.coat, [-0.27, 0.27, -0.02, 0.59, -0.14, CHEST_FRONT]);
    p.box(k.coat, [-0.25, 0.25, 0.02, 0.42, CHEST_FRONT - 0.01, front]);
    p.box(k.coat, [-0.2, 0.2, 0.42, 0.48, CHEST_FRONT - 0.01, front - 0.04]);
    p.box(k.fur, [-0.14, 0.14, 0.54, 0.63, -0.13, CHEST_FRONT + 0.03]);
    p.box(k.fur, [-0.036, 0.036, 0.16, 0.42, front, front + 0.014]);
    p.box(k.fur, [-0.036, 0.036, 0.42, 0.55, CHEST_FRONT + 0.02, CHEST_FRONT + 0.034]);
    // Wide belt round the belly, a square gold buckle with its dark hole and prong.
    p.box(k.belt, [-0.278, 0.278, 0.07, 0.16, -0.148, front + 0.008]);
    p.box(k.buckle, [-0.06, 0.06, 0.055, 0.175, front + 0.008, front + 0.022]);
    p.box(k.belt, [-0.032, 0.032, 0.085, 0.145, front + 0.022, front + 0.026], false);
    p.box(k.buckle, [-0.006, 0.006, 0.09, 0.14, front + 0.026, front + 0.03], false);
    // Fur buttons up the placket and a back seam.
    for (const y of [0.25, 0.34]) p.box(k.belt, [-0.012, 0.012, y, y + 0.022, front + 0.014, front + 0.02], false);
    p.line([0, 0.16, -0.141], [0, 0.55, -0.141]);
  });

  // Coat skirt below the belt, split into two halves that part and swing with the legs.
  const hems = [1, -1].map((s) => {
    const q = joint(torso, `coatHem${s > 0 ? 'L' : 'R'}`, s * 0.135, 0.04, 0);
    hang(q, (p) => {
      p.box(k.coat, [-0.135, 0.135, -0.2, 0.03, -0.145, front - 0.01]);
      p.box(k.fur, [-0.14, 0.14, -0.27, -0.19, -0.152, front - 0.002]);
      if (s > 0) p.box(k.fur, [-s * 0.135, -s * 0.105, -0.2, 0.0, front - 0.01, front + 0.004]);
    });
    return q;
  });

  // Head: face, red cheeks, spectacles, white side hair, full beard and a curled moustache.
  hang(neck, (p) => {
    p.box(k.skin, [-0.058, 0.058, -0.01, 0.07, -0.058, 0.058]);
    p.box(k.skin, [-0.1, 0.1, 0.06, 0.28, -0.1, 0.105]);
    face(p, { front: 0.105, eyeY: 0.185, skin: k.skin, ink: k.ink });
    ears(p, k.skin, 0.1, 0.17);
    for (const s of [1, -1]) {
      p.box(k.cheek, [s * 0.05, s * 0.085, 0.13, 0.155, 0.103, 0.109], false);
      // Round spectacles as wire squares and the bridge.
      const x = s * 0.042;
      const z = 0.112;
      p.line([x - 0.022, 0.172, z], [x + 0.022, 0.172, z]);
      p.line([x - 0.022, 0.2, z], [x + 0.022, 0.2, z]);
      p.line([x - 0.022, 0.172, z], [x - 0.022, 0.2, z]);
      p.line([x + 0.022, 0.172, z], [x + 0.022, 0.2, z]);
      p.box(k.beard, [s * 0.098, s * 0.112, 0.1, 0.25, -0.09, 0.06]);
      p.box(k.beard, [s * 0.03, s * 0.065, 0.205, 0.218, 0.106, 0.112], false);
    }
    p.line([-0.02, 0.19, 0.112], [0.02, 0.19, 0.112]);
    // Beard: cheeks to chin, then a rounded point down over the collar.
    p.box(k.beard, [-0.112, 0.112, 0.02, 0.135, 0.02, 0.14]);
    p.box(k.beard, [-0.09, 0.09, -0.06, 0.03, 0.03, 0.15]);
    p.box(k.beard, [-0.055, 0.055, -0.12, -0.05, 0.05, 0.15]);
    p.box(k.beard, [-0.075, -0.004, 0.115, 0.145, 0.115, 0.155]);
    p.box(k.beard, [0.004, 0.075, 0.115, 0.145, 0.115, 0.155]);
    for (const s of [1, -1]) p.box(k.beard, [s * 0.07, s * 0.1, 0.125, 0.15, 0.11, 0.145], false);
    // Hat: fur band and the crown; the floppy part hangs from its own joint.
    p.box(k.fur, [-0.122, 0.122, 0.25, 0.315, -0.124, 0.128]);
    p.box(k.coat, [-0.108, 0.108, 0.315, 0.38, -0.11, 0.112]);
  });

  const hatTip = joint(neck, 'hatTip', 0, 0.37, -0.01);
  hang(hatTip, (p) => {
    p.box(k.coat, [-0.085, 0.085, -0.01, 0.1, -0.085, 0.085]);
    p.box(k.coat, [-0.06, 0.06, 0.09, 0.19, -0.06, 0.06]);
    p.box(k.coat, [-0.038, 0.038, 0.18, 0.26, -0.038, 0.038]);
  });
  const pompom = joint(hatTip, 'pompom', 0, 0.255, 0);
  hang(pompom, (p) => p.box(k.fur, [-0.048, 0.048, -0.02, 0.07, -0.048, 0.048]));

  for (const limb of sk.limbs) {
    const s = limb.side;
    hang(limb.thigh, (p) => p.box(k.coat, [-0.09, 0.09, -THIGH, 0, -0.112, 0.088]));
    hang(limb.knee, (p) => {
      p.box(k.coat, [-0.08, 0.08, -0.17, 0.02, -0.1, 0.078]);
      // Tall boot shaft with a fur turn-down at the top.
      p.box(k.boot, [-0.086, 0.086, -SHIN, -0.15, -0.1, 0.082]);
      band(p, k.fur, 0.094, -0.108, 0.09, -0.15, 0.06);
    });
    hang(limb.ankle, (p) => boot(p, { upper: k.boot, sole: k.sole, trim: k.fur }));
    hang(limb.shoulder, (p) => {
      p.box(k.coat, [-0.072, 0.072, -UPPER_ARM, 0.04, -0.092, 0.08]);
      p.box(k.coat, [-0.078 + s * 0.012, 0.078 + s * 0.012, -0.04, 0.05, -0.096, 0.084]);
    });
    hang(limb.elbow, (p) => {
      p.box(k.coat, [-0.064, 0.064, -FOREARM + 0.04, 0.02, -0.082, 0.07]);
      band(p, k.fur, 0.075, -0.09, 0.078, -FOREARM + 0.03, 0.07);
    });
    hang(limb.wrist, (p) => hand(p, s, { skin: k.glove }));
  }

  return ({ p, beats, speed, stance, spin }) => {
    const pose = p.pose;
    for (let i = 0; i < hems.length; i++) {
      const leg = i === 0 ? stance.left : stance.right;
      const s = i === 0 ? 1 : -1;
      const lift = Math.max(0, leg.hip) * 0.5 + pose.hop * 2 + 0.03 * Math.sin(BEAT * (beats - 0.25));
      hems[i].rotation.set(-lift - 0.05 * speed, 0, s * (0.05 + pose.hop * 0.5) - pose.sway * 1.1);
    }
    // The hat flops back and to the left, bounces on the beat and trails a turn.
    const bounce = Math.sin(BEAT * (beats - 0.15));
    const lag = Math.max(-1, Math.min(1, spin * 0.15));
    hatTip.rotation.set(-0.85 - pose.hop * 3 - 0.08 * bounce - 0.1 * speed, lag * 0.3, 0.55 - pose.lean * 1.2 + 0.06 * bounce);
    pompom.rotation.set(-0.5 - pose.hop * 4 - 0.18 * Math.sin(BEAT * (beats - 0.35)), 0, 0.3 + 0.1 * bounce - lag * 0.3);
  };
};
