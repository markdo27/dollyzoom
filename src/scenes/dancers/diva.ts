// Diva: fitted bodice and a two-tier flared skirt whose panels swing out with hip sway, leg kicks,
// hops and spins; a high ponytail that lags behind the head; opera gloves, bracelets, drop
// earrings and pointed heels. Lead wears the signal colour (the one red left alive in noir red).
import * as THREE from 'three';
import type { PaletteKey } from '../../palette';
import { band, ears, face, hand, heel } from './parts';
import { FOREARM, SHIN, THIGH, UPPER_ARM, joint, type Dress } from './rig';

interface Look {
  readonly dress: PaletteKey;
  readonly hem: PaletteKey;
  readonly skin: PaletteKey;
  readonly hair: PaletteKey;
  readonly glove: PaletteKey;
  readonly gold: PaletteKey;
  readonly shoe: PaletteKey;
  readonly ink: PaletteKey;
}

const LEAD: Look = {
  dress: 'signal', hem: 'slab', skin: 'wall', hair: 'slab', glove: 'slab', gold: 'yellow', shoe: 'slab', ink: 'dark',
};
const SHADOW: Look = {
  dress: 'dark', hem: 'light', skin: 'beam', hair: 'dark', glove: 'slab', gold: 'light', shoe: 'dark', ink: 'dark',
};

const PANELS = 12;
/** Most a panel or its hem tier swings out, radians from hanging straight. */
const MAX_FLARE = 1.15;
const MAX_HEM = 0.45;
const WAIST_X = 0.17;
const WAIST_Z = 0.125;
const UPPER_LEN = 0.27;
const HEM_LEN = 0.22;
const BASE_FLARE = 0.2;
const BEAT = Math.PI * 2;

export const dressDiva: Dress = (sk, hang, role) => {
  const k = role === 'lead' ? LEAD : SHADOW;
  const { torso, neck, pelvis } = sk;

  // Bodice: narrow waist, fuller bust, a sweetheart neckline with straps and a jewelled belt.
  hang(torso, (p) => {
    p.box(k.dress, [-0.15, 0.15, 0.03, 0.3, -0.095, 0.095]);
    p.box(k.dress, [-0.185, 0.185, 0.28, 0.49, -0.11, 0.125]);
    for (const s of [1, -1]) p.box(k.dress, [s * 0.02, s * 0.16, 0.48, 0.515, -0.1, 0.12]);
    p.box(k.skin, [-0.165, 0.165, 0.47, 0.6, -0.085, 0.095]);
    p.box(k.skin, [-0.3, 0.3, 0.5, 0.575, -0.065, 0.06]);
    for (const s of [1, -1]) p.box(k.dress, [s * 0.12, s * 0.16, 0.48, 0.585, -0.09, 0.1]);
    p.box(k.dress, [-0.04, 0.04, 0.46, 0.5, 0.1, 0.13], false);
    p.box(k.gold, [-0.157, 0.157, 0.05, 0.095, -0.1, 0.1]);
    p.box(k.gold, [-0.032, 0.032, 0.04, 0.105, 0.1, 0.118]);
    // Bodice darts as seam lines.
    for (const s of [1, -1]) p.line([s * 0.08, 0.1, 0.096], [s * 0.1, 0.44, 0.126]);
  });

  // Skirt hangs from the pelvis so it stays level while the torso bends; each panel flares on its own.
  const skirt = joint(pelvis, 'skirt', 0, 0.07, 0);
  hang(skirt, (p) => {
    p.box(k.dress, [-WAIST_X, WAIST_X, -0.07, 0.03, -WAIST_Z, WAIST_Z]);
  });
  const angles: number[] = [];
  const panels: THREE.Group[] = [];
  const hems: THREE.Group[] = [];
  for (let i = 0; i < PANELS; i++) {
    const a = (i / PANELS) * Math.PI * 2;
    angles.push(a);
    const panel = joint(skirt, `skirtPanel${i}`, WAIST_X * Math.sin(a), 0, WAIST_Z * Math.cos(a));
    panel.rotation.order = 'YXZ';
    hang(panel, (p) => p.box(k.dress, [-0.05, 0.05, -UPPER_LEN, 0.0, -0.012, 0.012]));
    const hem = joint(panel, `skirtHem${i}`, 0, -UPPER_LEN + 0.01, 0);
    hang(hem, (p) => {
      p.box(k.dress, [-0.066, 0.066, -HEM_LEN, 0.0, -0.01, 0.01]);
      p.box(k.hem, [-0.067, 0.067, -HEM_LEN, -HEM_LEN + 0.026, -0.014, 0.014], false);
    });
    panels.push(panel);
    hems.push(hem);
  }
  const sinA = angles.map(Math.sin);
  const cosA = angles.map(Math.cos);

  // Slim neck, face, swept hair with a fringe, and the gold hair tie.
  hang(neck, (p) => {
    p.box(k.skin, [-0.045, 0.045, -0.01, 0.08, -0.05, 0.05]);
    p.box(k.skin, [-0.092, 0.092, 0.07, 0.28, -0.09, 0.1]);
    face(p, { front: 0.1, eyeY: 0.188, skin: k.skin, ink: k.ink, eyeGap: 0.04 });
    p.box(k.dress, [-0.022, 0.022, 0.104, 0.116, 0.098, 0.106], false);
    ears(p, k.skin, 0.092, 0.17);
    p.box(k.hair, [-0.102, 0.102, 0.215, 0.305, -0.105, 0.07]);
    p.box(k.hair, [-0.1, 0.1, 0.1, 0.22, -0.105, -0.035]);
    for (const s of [1, -1]) p.box(k.hair, [s * 0.088, s * 0.105, 0.15, 0.25, -0.04, 0.075]);
    p.box(k.hair, [-0.094, 0.05, 0.24, 0.292, 0.06, 0.112]);
    p.box(k.gold, [-0.034, 0.034, 0.27, 0.32, -0.125, -0.08]);
  });

  // High ponytail: three tapering segments; each lags a little more behind the head.
  const tail0 = joint(neck, 'ponytail', 0, 0.3, -0.112);
  hang(tail0, (p) => p.box(k.hair, [-0.042, 0.042, -0.15, 0.015, -0.036, 0.036]));
  const tail1 = joint(tail0, 'ponytailMid', 0, -0.14, 0);
  hang(tail1, (p) => p.box(k.hair, [-0.036, 0.036, -0.15, 0.0, -0.031, 0.031]));
  const tail2 = joint(tail1, 'ponytailTip', 0, -0.14, 0);
  hang(tail2, (p) => p.box(k.hair, [-0.025, 0.025, -0.13, 0.0, -0.022, 0.022]));

  // Drop earrings on tiny pivots so they swing.
  const earrings = [1, -1].map((s) => {
    const e = joint(neck, `earring${s > 0 ? 'L' : 'R'}`, s * 0.1, 0.135, -0.005);
    hang(e, (p) => {
      p.box(k.gold, [-0.006, 0.006, -0.04, 0.0, -0.006, 0.006], false);
      p.box(k.gold, [-0.014, 0.014, -0.068, -0.036, -0.014, 0.014]);
    });
    return e;
  });

  for (const limb of sk.limbs) {
    const s = limb.side;
    hang(limb.thigh, (p) => p.box(k.skin, [-0.068, 0.068, -THIGH, 0, -0.08, 0.07]));
    hang(limb.knee, (p) => {
      p.box(k.skin, [-0.056, 0.056, -SHIN, 0.02, -0.065, 0.06]);
      p.box(k.skin, [-0.06, 0.06, -0.22, -0.04, -0.08, 0.05]);
    });
    hang(limb.ankle, (p) => heel(p, { upper: k.shoe, sole: k.shoe, trim: k.gold }));
    // Bare shoulder, then an opera glove from mid upper arm to the fingertips.
    hang(limb.shoulder, (p) => {
      p.box(k.skin, [-0.046, 0.046, -0.15, 0.03, -0.05, 0.05]);
      p.box(k.glove, [-0.048, 0.048, -UPPER_ARM, -0.14, -0.052, 0.052]);
      band(p, k.glove, 0.052, -0.056, 0.056, -0.15, 0.02);
    });
    hang(limb.elbow, (p) => {
      p.box(k.glove, [-0.042, 0.042, -FOREARM, 0.02, -0.046, 0.046]);
      band(p, k.gold, 0.05, -0.054, 0.054, -FOREARM + 0.035, 0.022);
      band(p, k.gold, 0.048, -0.052, 0.052, -FOREARM + 0.07, 0.014);
    });
    hang(limb.wrist, (p) => hand(p, s, { skin: k.glove }));
  }

  return ({ p, beats, stance, speed, spin }) => {
    const pose = p.pose;
    const spinAbs = Math.abs(spin);
    const spinFlare = Math.min(1.0, spinAbs * 0.3);
    const hop = pose.hop * 2.6;
    const fwdL = Math.max(0, stance.left.hip);
    const fwdR = Math.max(0, stance.right.hip);
    const backL = Math.max(0, -stance.left.hip);
    const backR = Math.max(0, -stance.right.hip);
    // Whole skirt trails the turn and overshoots the hip sway.
    skirt.rotation.set(-0.12 * speed, Math.max(-0.5, Math.min(0.5, -spin * 0.07)) + pose.twist * 0.4, pose.sway * 1.6 + pose.lean * 0.4);
    for (let i = 0; i < PANELS; i++) {
      const sa = sinA[i];
      const ca = cosA[i];
      const leftW = (1 + sa) / 2;
      const rightW = 1 - leftW;
      const legPush =
        Math.max(0, ca) * (fwdL * leftW + fwdR * rightW) * 1.1 +
        Math.max(0, -ca) * (backL * leftW + backR * rightW) * 0.9;
      const swayPush = Math.max(0, sa * pose.sway) * 4;
      const wave = 0.05 * Math.sin(BEAT * beats + angles[i] * 2);
      const flare = Math.min(MAX_FLARE, BASE_FLARE + spinFlare + hop + legPush + swayPush + wave + 0.08 * speed * Math.max(0, -ca));
      panels[i].rotation.set(-flare, angles[i], 0);
      const lag = 0.06 * Math.sin(BEAT * (beats - 0.25) + angles[i] * 2);
      const hemFlare = Math.min(MAX_HEM, 0.16 + 0.5 * (flare - BASE_FLARE) + lag);
      hems[i].rotation.set(-hemFlare, 0, 0);
      // Panels widen as they swing out so the bell stays closed instead of splitting into petals.
      panels[i].scale.x = 1 + 0.55 * Math.sin(flare - BASE_FLARE);
      hems[i].scale.x = 1 + 0.9 * Math.sin(hemFlare);
    }
    // Ponytail: counters the nod, swings opposite the lean, flies out in a spin, bounces after the beat.
    const bounce = Math.sin(BEAT * (beats - 0.18));
    const side = -pose.lean * 1.3 - pose.sway * 2.2 - pose.twist * 0.6;
    tail0.rotation.set(1.05 + pose.nod * 1.1 + hop * 1.2 + 0.14 * bounce + 0.15 * speed + Math.min(0.5, spinAbs * 0.12), Math.max(-0.6, Math.min(0.6, -spin * 0.1)), side);
    tail1.rotation.set(-0.5 + 0.12 * Math.sin(BEAT * (beats - 0.3)) - hop * 0.5, 0, side * 0.5 + 0.08 * Math.sin(BEAT * (beats - 0.35) * 0.5));
    tail2.rotation.set(-0.3 + 0.14 * Math.sin(BEAT * (beats - 0.42)), 0, side * 0.4);
    for (let i = 0; i < earrings.length; i++) {
      earrings[i].rotation.set(-pose.nod * 0.9 + 0.12 * bounce, 0, -pose.lean * 1.5 - pose.sway * 3);
    }
  };
};
