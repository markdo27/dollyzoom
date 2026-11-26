// A flat-shaded rigged dancer: feet on the ground, facing +z when yaw = 0, about 1.78 m tall.
// Driven by Performer (route placement, heading, dance pose, foot targets) via two-bone leg IK.
// Lead role wears a long coat, hat and a signal-coloured trailing scarf that swings on the beat;
// shadow role is a darker silhouette partner with a crisp rim collar for the 4-act story duet.
import * as THREE from 'three';
import { PartBuilder, type BuiltPart } from '../builder';
import { HIP_HALF, stanceOf, type LegSolve, type Performer } from '../performer';
import type { ArmPose } from '../dance';

export type PersonRole = 'lead' | 'shadow';

export interface PersonRig {
  /** Add this to the scene; the parts below hang from it. */
  readonly root: THREE.Group;
  /** Every coloured part of the figure, for palette updates and disposal. */
  readonly parts: readonly BuiltPart[];
  /** Applies a full travelling Performer state at ground height `groundY`. */
  apply(p: Performer, groundY: number, beats: number): void;
}

const ANKLE_Y = 0.08;
const THIGH = 0.41;
const SHIN = 0.39;
const LEG = THIGH + SHIN;
const SHOULDER: readonly [number, number, number] = [0.32, 0.56, -0.01];
const UPPER_ARM = 0.3;
const NECK_Y = 0.6;

interface Limb {
  readonly side: number;
  readonly hip: THREE.Group;
  readonly thigh: THREE.Group;
  readonly knee: THREE.Group;
  readonly ankle: THREE.Group;
  readonly shoulder: THREE.Group;
  readonly elbow: THREE.Group;
}

function joint(parent: THREE.Object3D, x = 0, y = 0, z = 0): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

export function buildPerson(role: PersonRole = 'lead'): PersonRig {
  const parts: BuiltPart[] = [];
  const hang = (parent: THREE.Object3D, draw: (p: PartBuilder) => void): void => {
    const b = new PartBuilder();
    draw(b);
    const built = b.build();
    parent.add(built.group);
    parts.push(built);
  };

  const isLead = role === 'lead';
  const coatKey = isLead ? 'accent' : 'dark';
  const pantsKey = isLead ? 'trainSkirt' : 'slab';
  const skinKey = isLead ? 'pillar' : 'beam';
  const hatKey = isLead ? 'slab' : 'dark';
  const trimKey = isLead ? 'signal' : 'light';

  const root = new THREE.Group();

  // Subtle flat shadow disc on the floor so the dancer feels grounded in every camera angle.
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x050507,
    transparent: true,
    opacity: isLead ? 0.38 : 0.3,
    depthWrite: false,
  });
  const shadowGeo = new THREE.CircleGeometry(0.42, 18);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.position.y = 0.014;
  root.add(shadow);

  // Body pivot rotates with yaw and hops off the floor while the shadow stays on the floor.
  const body = joint(root);
  const pelvis = joint(body, 0, ANKLE_Y + LEG, 0);
  const torso = joint(pelvis);

  // Tailored noir coat torso + crisp scarf collar band + belt.
  hang(torso, (p) => {
    p.box(coatKey, [-0.26, 0.26, -0.06, 0.59, -0.14, 0.12]);
    p.box(trimKey, [-0.095, 0.095, 0.5, 0.6, -0.15, 0.145], false);
    p.box('dark', [-0.27, 0.27, 0.04, 0.1, -0.15, 0.13], false);
  });

  // Flaring coat tails hanging from the hips: tilts back slightly as the dancer moves.
  const coatTail = joint(torso, 0, 0.02, -0.12);
  hang(coatTail, (p) => {
    p.box(coatKey, [-0.25, 0.25, -0.34, 0.02, -0.05, 0.04]);
  });

  // Trailing scarf (lead: vivid crimson signal scarf; shadow: subtle pale ribbon).
  const scarf = joint(torso, isLead ? 0.09 : -0.09, 0.55, -0.15);
  hang(scarf, (p) => {
    p.box(trimKey, [-0.05, 0.05, -0.48, 0.02, -0.03, 0.03]);
  });
  const scarfTip = joint(scarf, 0, -0.46, 0);
  hang(scarfTip, (p) => {
    p.box(trimKey, [-0.042, 0.042, -0.38, 0.02, -0.025, 0.025]);
  });

  const neck = joint(torso, 0, NECK_Y, 0);
  hang(neck, (p) => {
    p.box(skinKey, [-0.06, 0.06, 0, 0.06, -0.06, 0.06]);
    p.box(skinKey, [-0.105, 0.105, 0.06, 0.29, -0.1, 0.11]);
    // Noir fedora hat with crisp angled brim and band!
    p.box(hatKey, [-0.19, 0.19, 0.25, 0.285, -0.19, 0.21]);
    p.box(hatKey, [-0.12, 0.12, 0.285, 0.41, -0.13, 0.13]);
    p.box(trimKey, [-0.125, 0.125, 0.285, 0.325, -0.135, 0.135], false);
  });

  const limbs: Limb[] = [1, -1].map((side) => {
    const hip = joint(pelvis, side * HIP_HALF, 0, 0);
    const thigh = joint(hip);
    hang(thigh, (p) => p.box(pantsKey, [-0.085, 0.085, -THIGH, 0, -0.11, 0.08]));
    const knee = joint(thigh, 0, -THIGH, 0);
    hang(knee, (p) => p.box(pantsKey, [-0.078, 0.078, -SHIN, 0.02, -0.1, 0.07]));
    const ankle = joint(knee, 0, -SHIN, 0);
    hang(ankle, (p) => p.box('dark', [-0.095, 0.095, -ANKLE_Y, 0, -0.11, 0.15]));
    const shoulder = joint(torso, side * SHOULDER[0], SHOULDER[1], SHOULDER[2]);
    hang(shoulder, (p) => p.box(coatKey, [-0.06, 0.06, -UPPER_ARM, 0.02, -0.085, 0.07]));
    const elbow = joint(shoulder, 0, -UPPER_ARM, 0);
    hang(elbow, (p) => {
      p.box(coatKey, [-0.054, 0.054, -0.26, 0.02, -0.075, 0.06]);
      p.box(skinKey, [-0.048, 0.048, -0.35, -0.26, -0.065, 0.065]);
    });
    return { side, hip, thigh, knee, ankle, shoulder, elbow };
  });

  const poseArm = (limb: Limb, arm: ArmPose): void => {
    limb.shoulder.rotation.set(-arm.lift, 0, limb.side * arm.swing);
    limb.elbow.rotation.set(-arm.elbow, 0, 0);
  };

  const poseLeg = (limb: Limb, leg: LegSolve): void => {
    limb.hip.rotation.set(0, 0, leg.side);
    limb.thigh.rotation.set(-leg.hip, 0, 0);
    limb.knee.rotation.set(leg.knee, 0, 0);
    limb.ankle.rotation.set(leg.hip - leg.knee, 0, -leg.side);
  };

  return {
    root,
    parts,
    apply(p, groundY, beats) {
      const stance = stanceOf(p, THIGH, SHIN);
      root.position.set(p.x, groundY, p.z);
      body.position.set(0, p.pose.hop, 0);
      body.rotation.set(0, p.yaw, 0);
      // Shadow shrinks slightly when hopping off the floor.
      const sScale = Math.max(0.65, 1 - p.pose.hop * 1.6);
      shadow.scale.set(sScale, 1, sScale);
      pelvis.position.set(p.pose.sway, ANKLE_Y + stance.hipHeight, 0);
      torso.rotation.set(0, p.pose.twist, p.pose.lean);
      neck.rotation.set(p.pose.nod, 0, 0);

      // Secondary motion: coat tails and scarf stream back with stride and ripple with the beat!
      const speed = Math.min(1, p.pose.stride / 0.7);
      const flutter = Math.sin(beats * Math.PI * 2);
      const flutter2 = Math.cos(beats * Math.PI * 2 - 0.8);
      coatTail.rotation.set(0.18 * speed + 0.08 * p.pose.hop * 6 + 0.05 * flutter, 0, -p.pose.sway * 1.2);
      scarf.rotation.set(0.32 + 0.42 * speed + 0.16 * flutter, 0, 0.18 * flutter2 - p.pose.lean * 0.8);
      scarfTip.rotation.set(0.22 + 0.25 * flutter2, 0, 0.26 * Math.sin(beats * Math.PI * 2 - 1.4));

      for (const limb of limbs) {
        const isLeft = limb.side > 0;
        poseLeg(limb, isLeft ? stance.left : stance.right);
        poseArm(limb, isLeft ? p.pose.left : p.pose.right);
      }
    },
  };
}
