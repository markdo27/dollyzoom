// The original dancer, unchanged: long noir coat, fedora and a signal scarf that swings on the beat
// (lead), or the dark silhouette partner with a pale ribbon (shadow).
import { ANKLE_Y, SHIN, THIGH, UPPER_ARM, joint, type Dress } from './rig';

export const dressClassic: Dress = (sk, hang, role) => {
  const isLead = role === 'lead';
  const coatKey = isLead ? 'accent' : 'dark';
  const pantsKey = isLead ? 'trainSkirt' : 'slab';
  const skinKey = isLead ? 'pillar' : 'beam';
  const hatKey = isLead ? 'slab' : 'dark';
  const trimKey = isLead ? 'signal' : 'light';
  const { torso, neck } = sk;

  // Tailored noir coat torso + crisp scarf collar band + belt.
  hang(torso, (p) => {
    p.box(coatKey, [-0.26, 0.26, -0.06, 0.59, -0.14, 0.12]);
    p.box(trimKey, [-0.095, 0.095, 0.5, 0.6, -0.15, 0.145], false);
    p.box('dark', [-0.27, 0.27, 0.04, 0.1, -0.15, 0.13], false);
  });

  // Flaring coat tails hanging from the hips: tilts back slightly as the dancer moves.
  const coatTail = joint(torso, 'coatTail', 0, 0.02, -0.12);
  hang(coatTail, (p) => {
    p.box(coatKey, [-0.25, 0.25, -0.34, 0.02, -0.05, 0.04]);
  });

  // Trailing scarf (lead: vivid crimson signal scarf; shadow: subtle pale ribbon).
  const scarf = joint(torso, 'scarf', isLead ? 0.09 : -0.09, 0.55, -0.15);
  hang(scarf, (p) => {
    p.box(trimKey, [-0.05, 0.05, -0.48, 0.02, -0.03, 0.03]);
  });
  const scarfTip = joint(scarf, 'scarfTip', 0, -0.46, 0);
  hang(scarfTip, (p) => {
    p.box(trimKey, [-0.042, 0.042, -0.38, 0.02, -0.025, 0.025]);
  });

  hang(neck, (p) => {
    p.box(skinKey, [-0.06, 0.06, 0, 0.06, -0.06, 0.06]);
    p.box(skinKey, [-0.105, 0.105, 0.06, 0.29, -0.1, 0.11]);
    // Noir fedora hat with crisp angled brim and band.
    p.box(hatKey, [-0.19, 0.19, 0.25, 0.285, -0.19, 0.21]);
    p.box(hatKey, [-0.12, 0.12, 0.285, 0.41, -0.13, 0.13]);
    p.box(trimKey, [-0.125, 0.125, 0.285, 0.325, -0.135, 0.135], false);
  });

  for (const limb of sk.limbs) {
    hang(limb.thigh, (p) => p.box(pantsKey, [-0.085, 0.085, -THIGH, 0, -0.11, 0.08]));
    hang(limb.knee, (p) => p.box(pantsKey, [-0.078, 0.078, -SHIN, 0.02, -0.1, 0.07]));
    hang(limb.ankle, (p) => p.box('dark', [-0.095, 0.095, -ANKLE_Y, 0, -0.11, 0.15]));
    hang(limb.shoulder, (p) => p.box(coatKey, [-0.06, 0.06, -UPPER_ARM, 0.02, -0.085, 0.07]));
    hang(limb.elbow, (p) => {
      p.box(coatKey, [-0.054, 0.054, -0.26, 0.02, -0.075, 0.06]);
      p.box(skinKey, [-0.048, 0.048, -0.35, -0.26, -0.065, 0.065]);
    });
  }

  // Secondary motion: coat tails and scarf stream back with stride and ripple with the beat.
  return ({ p, beats, speed }) => {
    const flutter = Math.sin(beats * Math.PI * 2);
    const flutter2 = Math.cos(beats * Math.PI * 2 - 0.8);
    coatTail.rotation.set(0.18 * speed + 0.08 * p.pose.hop * 6 + 0.05 * flutter, 0, -p.pose.sway * 1.2);
    scarf.rotation.set(0.32 + 0.42 * speed + 0.16 * flutter, 0, 0.18 * flutter2 - p.pose.lean * 0.8);
    scarfTip.rotation.set(0.22 + 0.25 * flutter2, 0, 0.26 * Math.sin(beats * Math.PI * 2 - 1.4));
  };
};
