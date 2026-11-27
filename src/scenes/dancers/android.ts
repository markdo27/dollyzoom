// Android: a helmet with a glowing visor strip and a scanner bead that sweeps across it on the
// beat, segmented chest and ab plates, layered pauldrons, plated forearms and shins, glowing rings
// at every joint, slim three-slat mechanical hands and armoured boots. Glow uses the signal and
// light keys, so it pierces the noir haze and stays red in noir red.
import type { PaletteKey } from '../../palette';
import { band, boot, hand } from './parts';
import { FOREARM, SHIN, THIGH, UPPER_ARM, joint, type Dress } from './rig';

interface Look {
  readonly plate: PaletteKey;
  readonly core: PaletteKey;
  readonly seam: PaletteKey;
  readonly glow: PaletteKey;
  readonly ring: PaletteKey;
  readonly metal: PaletteKey;
}

const LEAD: Look = { plate: 'trainBody', core: 'ceiling', seam: 'slab', glow: 'signal', ring: 'light', metal: 'rail' };
const SHADOW: Look = { plate: 'slab', core: 'dark', seam: 'dark', glow: 'light', ring: 'light', metal: 'beam' };

const BEAT = Math.PI * 2;
const VISOR_SWEEP = 0.07;

export const dressAndroid: Dress = (sk, hang, role) => {
  const k = role === 'lead' ? LEAD : SHADOW;
  const { torso, neck, pelvis } = sk;

  // Hip armour on the pelvis: belt with a glowing buckle and two side tassets.
  hang(pelvis, (p) => {
    p.box(k.core, [-0.2, 0.2, -0.07, 0.07, -0.11, 0.1]);
    p.box(k.plate, [-0.21, 0.21, 0.02, 0.075, -0.12, 0.115]);
    p.box(k.glow, [-0.035, 0.035, 0.03, 0.065, 0.115, 0.125], false);
  });

  hang(torso, (p) => {
    p.box(k.core, [-0.2, 0.2, 0.05, 0.56, -0.11, 0.1]);
    // Chest plate with a glowing core and a trim line across.
    p.box(k.plate, [-0.25, 0.25, 0.34, 0.58, -0.125, 0.135]);
    p.box(k.glow, [-0.04, 0.04, 0.42, 0.5, 0.135, 0.148]);
    p.box(k.glow, [-0.25, -0.07, 0.36, 0.372, 0.135, 0.142], false);
    p.box(k.glow, [0.07, 0.25, 0.36, 0.372, 0.135, 0.142], false);
    p.line([-0.2, 0.58, 0.136], [-0.12, 0.34, 0.136]);
    p.line([0.2, 0.58, 0.136], [0.12, 0.34, 0.136]);
    // Three ab plates with gaps that show the dark core between them.
    for (let i = 0; i < 3; i++) {
      const y0 = 0.08 + i * 0.085;
      p.box(k.plate, [-0.15, 0.15, y0, y0 + 0.07, 0.09, 0.125]);
      p.line([0, y0, 0.126], [0, y0 + 0.07, 0.126]);
    }
    // Back plate with a spine ridge.
    p.box(k.plate, [-0.21, 0.21, 0.22, 0.57, -0.14, -0.1]);
    p.box(k.seam, [-0.025, 0.025, 0.1, 0.56, -0.155, -0.13]);
    // Neck collar ring.
    p.box(k.seam, [-0.08, 0.08, 0.56, 0.62, -0.08, 0.08]);
    p.box(k.ring, [-0.085, 0.085, 0.585, 0.6, -0.085, 0.085], false);
  });

  // Helmet: plated dome, dark face plate, visor strip that wraps the sides, crest fin, ear pods.
  hang(neck, (p) => {
    p.box(k.core, [-0.05, 0.05, 0.0, 0.08, -0.05, 0.05]);
    p.box(k.plate, [-0.108, 0.108, 0.07, 0.3, -0.11, 0.105]);
    p.box(k.seam, [-0.094, 0.094, 0.095, 0.225, 0.1, 0.112]);
    p.box(k.glow, [-0.1, 0.1, 0.152, 0.19, 0.11, 0.122]);
    for (const s of [1, -1]) {
      p.box(k.glow, [s * 0.106, s * 0.114, 0.152, 0.19, 0.0, 0.1], false);
      p.box(k.metal, [s * 0.108, s * 0.13, 0.1, 0.2, -0.06, 0.03]);
      p.box(k.ring, [s * 0.13, s * 0.136, 0.13, 0.17, -0.035, 0.005], false);
    }
    p.box(k.plate, [-0.02, 0.02, 0.3, 0.345, -0.11, 0.06]);
    p.box(k.seam, [-0.04, 0.04, 0.095, 0.13, 0.112, 0.118], false);
    p.line([-0.108, 0.24, 0.106], [0.108, 0.24, 0.106]);
  });

  // Scanner bead slides along the visor; the antenna springs with the nod and the beat.
  const scanner = joint(neck, 'visorScanner', 0, 0.171, 0.122);
  hang(scanner, (p) => p.box(k.ring, [-0.018, 0.018, -0.012, 0.012, 0, 0.006], false));
  const antenna = joint(neck, 'antenna', 0.122, 0.2, -0.03);
  hang(antenna, (p) => {
    p.box(k.metal, [-0.006, 0.006, 0, 0.17, -0.006, 0.006], false);
    p.box(k.glow, [-0.014, 0.014, 0.165, 0.19, -0.014, 0.014]);
  });

  for (const limb of sk.limbs) {
    const s = limb.side;
    hang(limb.thigh, (p) => {
      p.box(k.core, [-0.07, 0.07, -THIGH, 0, -0.085, 0.07]);
      p.box(k.plate, [-0.08, 0.08, -0.33, -0.06, 0.02, 0.085]);
      p.box(k.plate, [s * 0.065, s * 0.088, -0.3, -0.08, -0.06, 0.06]);
      band(p, k.ring, 0.076, -0.09, 0.078, -0.02, 0.022, false);
    });
    hang(limb.knee, (p) => {
      // Knee cap, glowing knee ring, shin plate with a vertical trim line, calf block.
      p.box(k.core, [-0.06, 0.06, -SHIN, 0.02, -0.075, 0.06]);
      p.box(k.plate, [-0.072, 0.072, -0.05, 0.05, 0.04, 0.095]);
      band(p, k.ring, 0.068, -0.08, 0.066, 0.0, 0.022, false);
      p.box(k.plate, [-0.072, 0.072, -0.33, -0.07, 0.03, 0.085]);
      p.box(k.glow, [-0.008, 0.008, -0.3, -0.1, 0.085, 0.092], false);
      p.box(k.plate, [-0.068, 0.068, -0.26, -0.08, -0.095, -0.03]);
      band(p, k.ring, 0.066, -0.08, 0.066, -SHIN + 0.03, 0.018, false);
    });
    hang(limb.ankle, (p) => boot(p, { upper: k.plate, sole: k.seam, trim: k.glow }));
    // Layered pauldron (two stacked plates), slim upper arm with a bicep plate.
    hang(limb.shoulder, (p) => {
      p.box(k.plate, [-0.085 + s * 0.02, 0.085 + s * 0.02, -0.06, 0.07, -0.1, 0.1]);
      p.box(k.plate, [-0.075 + s * 0.03, 0.075 + s * 0.03, -0.12, -0.05, -0.09, 0.09]);
      p.box(k.glow, [s * 0.1, s * 0.112, -0.04, 0.05, -0.06, 0.06], false);
      p.box(k.core, [-0.042, 0.042, -UPPER_ARM, -0.05, -0.045, 0.045]);
      p.box(k.plate, [-0.05, 0.05, -0.25, -0.13, -0.02, 0.055]);
      band(p, k.ring, 0.05, -0.052, 0.052, -UPPER_ARM + 0.015, 0.02, false);
    });
    hang(limb.elbow, (p) => {
      p.box(k.core, [-0.038, 0.038, -FOREARM, 0.0, -0.04, 0.04]);
      p.box(k.plate, [-0.052, 0.052, -0.2, -0.03, -0.055, 0.055]);
      p.box(k.glow, [s * 0.052, s * 0.058, -0.18, -0.05, -0.02, 0.02], false);
      band(p, k.glow, 0.044, -0.046, 0.046, -FOREARM + 0.015, 0.018, false);
    });
    hang(limb.wrist, (p) => hand(p, s, { skin: k.metal, slim: true }));
  }

  return ({ p, beats, speed }) => {
    const pose = p.pose;
    scanner.position.x = VISOR_SWEEP * Math.sin(Math.PI * beats);
    antenna.rotation.set(-0.15 - pose.nod * 0.8 - pose.hop * 3 + 0.1 * Math.sin(BEAT * (beats - 0.2)) - 0.12 * speed, 0, 0.1 - pose.lean * 1.2 + 0.05 * Math.sin(BEAT * (beats - 0.35)));
  };
};
