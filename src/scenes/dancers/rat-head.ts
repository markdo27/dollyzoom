// The Rat's head: a long tapering snout with a nose tip and buck teeth, wraparound shutter shades
// with a glint, big round ears, twitching whiskers and a low bucket hat. Built on its own joint, set
// forward and down off the neck so it juts out in front of the hunch; the head sniffs, the ears
// flick on alternate beats and the whiskers flutter.
import type * as THREE from 'three';
import type { PartBuilder } from '../../builder';
import type { PaletteKey } from '../../palette';
import { joint, type Hang, type Motion } from './rig';

export interface HeadKeys {
  readonly fur: PaletteKey;
  readonly furDark: PaletteKey;
  readonly belly: PaletteKey;
  readonly pink: PaletteKey;
  readonly teeth: PaletteKey;
  readonly eye: PaletteKey;
  readonly glint: PaletteKey;
  readonly hat: PaletteKey;
  readonly hatBand: PaletteKey;
  readonly shades: PaletteKey;
}

/** Forward tilt of the head off the neck: a little, the hunch does the rest. */
const HEAD_PITCH = 0.12;
/** Where the head sits on the neck: pushed forward and down, so it juts out low in front of the hump. */
const HEAD_AT: readonly [number, number, number] = [0, -0.03, 0.1];
/** The whole head is drawn a size up: a big head and long snout are what read as rat at a distance. */
const HEAD_SCALE = 1.4;
/** The ears lean out from the skull at rest. */
const EAR_SPLAY = 0.5;
const EAR_X = 0.085;
const EAR_Y = 0.16;
const SNIFF_RATE = 2;
const SNIFF = 0.045;
const WHISKER_RATE = 4;
const FLICK_ATTACK = 0.06;
const TAU = 2 * Math.PI;

const frac = (v: number): number => v - Math.floor(v);

/** 0..1 flick that snaps up just after the beat and relaxes by the next one; continuous. */
function flickAt(u: number): number {
  if (u < FLICK_ATTACK) return u / FLICK_ATTACK;
  return Math.exp(-9 * (u - FLICK_ATTACK));
}

function skullAndSnout(p: PartBuilder, k: HeadKeys): void {
  p.box(k.fur, [-0.1, 0.1, 0.03, 0.18, -0.11, 0.05]);
  p.box(k.fur, [-0.085, 0.085, 0.02, 0.195, -0.095, 0.035]);
  p.box(k.fur, [-0.08, 0.08, 0.03, 0.15, 0.05, 0.14]);
  p.box(k.fur, [-0.055, 0.055, 0.035, 0.12, 0.14, 0.22]);
  p.box(k.fur, [-0.036, 0.036, 0.045, 0.1, 0.22, 0.29]);
  p.box(k.fur, [-0.024, 0.024, 0.052, 0.09, 0.29, 0.33]);
  p.box(k.pink, [-0.02, 0.02, 0.06, 0.092, 0.33, 0.35]);
  // Pale chin under the snout, two buck teeth peeking below the tip.
  p.box(k.belly, [-0.045, 0.045, 0.0, 0.04, 0.05, 0.28]);
  for (const s of [1, -1]) p.box(k.teeth, [s * 0.002, s * 0.013, -0.004, 0.04, 0.27, 0.28], false);
  // A darker cap of fur over the crown and down the back of the head.
  p.box(k.furDark, [-0.09, 0.09, 0.15, 0.2, -0.115, 0.0], false);
}

/** Wraparound shutter shades: dark lenses round the front of the skull, a glowing top bar, a glint. */
function shades(p: PartBuilder, k: HeadKeys): void {
  p.box(k.shades, [-0.098, 0.098, 0.11, 0.152, 0.1, 0.13]);
  for (const s of [1, -1]) p.box(k.shades, [s * 0.085, s * 0.104, 0.112, 0.15, 0.0, 0.12]);
  p.box(k.hatBand, [-0.1, 0.1, 0.148, 0.158, 0.098, 0.132], false);
  p.box(k.glint, [0.04, 0.07, 0.136, 0.144, 0.13, 0.133], false);
}

function bucketHat(p: PartBuilder, k: HeadKeys): void {
  // Brim drooping low over the shades, a short crown, one glowing band.
  p.box(k.hat, [-0.115, 0.115, 0.168, 0.186, -0.135, 0.15]);
  p.box(k.hat, [-0.085, 0.085, 0.186, 0.255, -0.1, 0.075]);
  p.box(k.hatBand, [-0.087, 0.087, 0.186, 0.2, -0.102, 0.077], false);
}

function ear(p: PartBuilder, k: HeadKeys): void {
  // Two crossed plates read as one round ear in toon shading; the inside faces forward with a small
  // pink centre. The darker rim keeps the round silhouette against bright sky and bloom.
  p.box(k.furDark, [-0.085, 0.085, 0.035, 0.145, -0.01, 0.01]);
  p.box(k.furDark, [-0.06, 0.06, 0.01, 0.17, -0.01, 0.01]);
  p.box(k.pink, [-0.04, 0.04, 0.05, 0.13, 0.01, 0.014], false);
}

function whiskers(p: PartBuilder, k: HeadKeys): void {
  for (const s of [1, -1]) {
    // A small whisker pad on each cheek of the snout; the whiskers fan out from it.
    p.box(k.fur, [s * 0.016, s * 0.036, -0.014, 0.012, -0.022, 0.008], false);
    for (const dy of [-0.018, 0.0, 0.018]) p.line([s * 0.03, dy * 0.4, 0], [s * 0.2, dy * 2.2 - 0.01, -0.035]);
  }
}

/** Builds the head on `neck` and returns its secondary-motion update (allocation free). */
export function buildRatHead(neck: THREE.Object3D, hang: Hang, k: HeadKeys): (m: Motion) => void {
  hang(neck, (p) => {
    p.box(k.fur, [-0.075, 0.075, -0.08, 0.06, -0.08, 0.13]);
    p.box(k.furDark, [-0.06, 0.06, -0.04, 0.08, -0.1, -0.07], false);
  });
  const head = joint(neck, 'ratHead', ...HEAD_AT);
  head.rotation.order = 'YXZ';
  head.scale.setScalar(HEAD_SCALE);
  hang(head, (p) => {
    skullAndSnout(p, k);
    shades(p, k);
    bucketHat(p, k);
  });
  const ears = [1, -1].map((s) => {
    const e = joint(head, s > 0 ? 'earL' : 'earR', s * EAR_X, EAR_Y, -0.03);
    hang(e, (p) => ear(p, k));
    return e;
  });
  const whisk = joint(head, 'whiskers', 0, 0.075, 0.29);
  hang(whisk, (p) => whiskers(p, k));

  return ({ p, beats, speed }) => {
    const pose = p.pose;
    const sniff = SNIFF * Math.sin(TAU * SNIFF_RATE * beats) * (1 - 0.5 * speed);
    head.rotation.set(HEAD_PITCH + sniff - pose.hop * 1.5, 0.06 * Math.sin((Math.PI * beats) / 4), -pose.lean * 0.5);
    for (let i = 0; i < ears.length; i++) {
      const s = i === 0 ? 1 : -1;
      // Left ear flicks on even beats, right ear on odd ones.
      const u = frac((beats + i) / 2) * 2;
      const flick = u < 1 ? flickAt(u) : 0;
      ears[i].rotation.set(-0.12 - 0.35 * flick - pose.hop * 2, 0, -s * (EAR_SPLAY + 0.22 * flick));
    }
    whisk.rotation.set(0.07 * Math.sin(TAU * WHISKER_RATE * beats), 0, 0.04 * Math.sin(TAU * 1.5 * beats));
  };
}
