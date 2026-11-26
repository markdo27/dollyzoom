// A flat-shaded figure for the vertigo shot, rigged so it can dance: feet at the origin, facing the
// camera (+z), about 1.75 m tall. Every limb is its own small part hung on a joint group.
import * as THREE from 'three';
import { PartBuilder, type BuiltPart } from '../builder';
import { legAngles, type ArmPose, type DancePose } from '../dance';

export interface PersonRig {
  /** Add this to the scene; the parts below hang from it. */
  readonly root: THREE.Group;
  /** Every coloured part of the figure, for palette updates and disposal. */
  readonly parts: readonly BuiltPart[];
  pose(p: DancePose): void;
}

const ANKLE_Y = 0.08;
const THIGH = 0.4;
const SHIN = 0.38;
const LEG = THIGH + SHIN;
const HIP_X = 0.115;
const SHOULDER: readonly [number, number, number] = [0.33, 0.56, -0.01];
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

export function buildPerson(at: readonly [number, number, number]): PersonRig {
  const parts: BuiltPart[] = [];
  const hang = (parent: THREE.Object3D, draw: (p: PartBuilder) => void): void => {
    const b = new PartBuilder();
    draw(b);
    const built = b.build();
    parent.add(built.group);
    parts.push(built);
  };

  const root = new THREE.Group();
  root.position.set(at[0], at[1], at[2]);
  const pelvis = joint(root, 0, ANKLE_Y + LEG, 0);
  const torso = joint(pelvis);
  hang(torso, (p) => p.box('accent', [-0.27, 0.27, -0.06, 0.6, -0.15, 0.12]));
  const neck = joint(torso, 0, NECK_Y, 0);
  hang(neck, (p) => {
    p.box('sign', [-0.1, 0.1, -0.08, 0.01, -0.05, 0.125], false);
    p.box('pillar', [-0.06, 0.06, 0, 0.06, -0.06, 0.06]);
    p.box('pillar', [-0.11, 0.11, 0.06, 0.3, -0.1, 0.11]);
    p.box('slab', [-0.12, 0.12, 0.23, 0.33, -0.12, 0.08]);
    p.box('slab', [-0.12, 0.12, 0.06, 0.33, -0.13, -0.08]);
  });

  const limbs: Limb[] = [1, -1].map((side) => {
    const hip = joint(pelvis, side * HIP_X, 0, 0);
    const thigh = joint(hip);
    hang(thigh, (p) => p.box('trainSkirt', [-0.085, 0.085, -THIGH, 0, -0.12, 0.08]));
    const knee = joint(thigh, 0, -THIGH, 0);
    hang(knee, (p) => p.box('trainSkirt', [-0.08, 0.08, -SHIN, 0.02, -0.11, 0.07]));
    const ankle = joint(knee, 0, -SHIN, 0);
    hang(ankle, (p) => p.box('dark', [-0.1, 0.1, -ANKLE_Y, 0, -0.12, 0.14]));
    const shoulder = joint(torso, side * SHOULDER[0], SHOULDER[1], SHOULDER[2]);
    hang(shoulder, (p) => p.box('accent', [-0.06, 0.06, -UPPER_ARM, 0.02, -0.09, 0.07]));
    const elbow = joint(shoulder, 0, -UPPER_ARM, 0);
    hang(elbow, (p) => {
      p.box('accent', [-0.055, 0.055, -0.26, 0.02, -0.08, 0.06]);
      p.box('pillar', [-0.05, 0.05, -0.36, -0.26, -0.07, 0.07]);
    });
    return { side, hip, thigh, knee, ankle, shoulder, elbow };
  });

  const poseArm = (limb: Limb, arm: ArmPose): void => {
    limb.shoulder.rotation.set(-arm.lift, 0, limb.side * arm.swing);
    limb.elbow.rotation.set(-arm.elbow, 0, 0);
  };

  return {
    root,
    parts,
    pose(d) {
      const legs = legAngles(d.drop, d.sway, LEG);
      root.position.y = at[1] + d.hop;
      pelvis.position.set(d.sway, ANKLE_Y + legs.hipAboveAnkle, 0);
      torso.rotation.set(0, d.twist, d.lean);
      neck.rotation.set(d.nod, 0, 0);
      for (const limb of limbs) {
        limb.hip.rotation.set(0, 0, legs.side);
        limb.thigh.rotation.set(-legs.knee, 0, 0);
        limb.knee.rotation.set(2 * legs.knee, 0, 0);
        limb.ankle.rotation.set(-legs.knee, 0, 0);
        poseArm(limb, limb.side > 0 ? d.left : d.right);
      }
    },
  };
}
