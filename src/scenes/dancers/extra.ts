// Costumes for the secondary characters: one plain figure (shirt, trousers, shoes, a simple head)
// dressed per look with a hat, an apron or a coat, and the prop that goes with the job: a phone,
// a newspaper, a hammer, a guitar, a shopping bag, a juice cup, a carrying pole with two baskets,
// or a wrapped present. Elves are the same figure, smaller, in a tunic with pointed ears and hat.
// Silhouettes vary too: build (slim to stocky), height, long hair or a bun, a motorbike helmet and
// a backpack, so a crowd never reads as one figure copied down the street.
import type { PaletteKey } from '../../palette';
import type { PartBuilder } from '../../builder';
import type { ExtraLookId } from '../../extras';
import { band, boot, ears, face, hand, oxford, sneaker } from './parts';
import { FOREARM, SHIN, THIGH, UPPER_ARM, joint, type Dress } from './rig';

type Hat = 'none' | 'cap' | 'beanie' | 'bowler' | 'nonla' | 'elf' | 'helmet' | 'bun';
type Prop = 'none' | 'phone' | 'paper' | 'hammer' | 'guitar' | 'bag' | 'cup' | 'pole' | 'parcel';
type Shoe = 'sneaker' | 'oxford' | 'boot';

export interface ExtraLook {
  readonly skin: PaletteKey;
  readonly hair: PaletteKey;
  readonly top: PaletteKey;
  readonly bottom: PaletteKey;
  readonly shoe: Shoe;
  readonly shoeKey: PaletteKey;
  readonly sole: PaletteKey;
  readonly hat: Hat;
  readonly hatKey: PaletteKey;
  readonly apron?: PaletteKey;
  /** A knee-length coat over the shirt. */
  readonly coat?: boolean;
  /** An elf: tunic hem, pointed ears and curled shoes. */
  readonly elf?: boolean;
  readonly prop: Prop;
  readonly propKey: PaletteKey;
  /** Uniform size, 1 = the dancers' 1.78 m. */
  readonly scale: number;
  /** Build across the body: under 1 slim, over 1 stocky (default 1). */
  readonly girth?: number;
  /** Hair down to the collar at the back. */
  readonly longHair?: boolean;
  /** A backpack on the back, in this colour. */
  readonly backpack?: PaletteKey;
}

/** Girth stays in this range so the arms still clear the body and the locals their spots. */
export const GIRTH_RANGE = [0.88, 1.2] as const;

/** A look's build across the body, clamped to GIRTH_RANGE. */
export function girthOf(k: Pick<ExtraLook, 'girth'>): number {
  const g = k.girth ?? 1;
  return Number.isFinite(g) ? Math.min(GIRTH_RANGE[1], Math.max(GIRTH_RANGE[0], g)) : 1;
}

// Big areas avoid dark/slab/poster/sign/yellow, which bloom or vanish in the Noir looks.
export const EXTRA_LOOKS: Readonly<Record<ExtraLookId, ExtraLook>> = {
  commuter: {
    skin: 'tileAlt', hair: 'door', top: 'accent', bottom: 'trainSkirt', shoe: 'sneaker', shoeKey: 'pillar',
    sole: 'rail', hat: 'helmet', hatKey: 'trainBody', prop: 'phone', propKey: 'door', scale: 1.03,
    girth: 0.94, backpack: 'beam',
  },
  reader: {
    skin: 'tileAlt', hair: 'beam', top: 'glass', bottom: 'rail', shoe: 'oxford', shoeKey: 'door',
    sole: 'beam', hat: 'none', hatKey: 'door', prop: 'paper', propKey: 'wall', scale: 0.95,
    girth: 1.14,
  },
  gent: {
    skin: 'tileAlt', hair: 'door', top: 'pillar', bottom: 'rail', shoe: 'oxford', shoeKey: 'door',
    sole: 'beam', hat: 'bowler', hatKey: 'door', coat: true, prop: 'bag', propKey: 'door', scale: 1.07,
    girth: 0.95,
  },
  busker: {
    skin: 'tileAlt', hair: 'beam', top: 'tile', bottom: 'trainSkirt', shoe: 'boot', shoeKey: 'door',
    sole: 'beam', hat: 'beanie', hatKey: 'signal', prop: 'guitar', propKey: 'door', scale: 1,
    longHair: true,
  },
  banhmi: {
    skin: 'tileAlt', hair: 'door', top: 'wall', bottom: 'trainSkirt', shoe: 'sneaker', shoeKey: 'rail',
    sole: 'beam', hat: 'cap', hatKey: 'trainBody', apron: 'tile', prop: 'none', propKey: 'tile', scale: 0.93,
    girth: 1.18,
  },
  juice: {
    skin: 'tileAlt', hair: 'door', top: 'accent', bottom: 'rail', shoe: 'sneaker', shoeKey: 'wall',
    sole: 'beam', hat: 'nonla', hatKey: 'tile', prop: 'cup', propKey: 'pillar', scale: 0.92,
    longHair: true,
  },
  shopper: {
    skin: 'tileAlt', hair: 'beam', top: 'trainBody', bottom: 'wall', shoe: 'sneaker', shoeKey: 'pillar',
    sole: 'rail', hat: 'bun', hatKey: 'beam', prop: 'bag', propKey: 'signal', scale: 0.96,
    girth: 1.06,
  },
  tourist: {
    skin: 'tileAlt', hair: 'tile', top: 'glass', bottom: 'pillar', shoe: 'sneaker', shoeKey: 'wall',
    sole: 'rail', hat: 'cap', hatKey: 'accent', prop: 'phone', propKey: 'door', scale: 1.03,
    girth: 1.1, backpack: 'tile',
  },
  ganh: {
    skin: 'tileAlt', hair: 'door', top: 'pillar', bottom: 'rail', shoe: 'sneaker', shoeKey: 'beam',
    sole: 'rail', hat: 'nonla', hatKey: 'tile', prop: 'pole', propKey: 'tile', scale: 0.9,
  },
  elfGreen: {
    skin: 'tileAlt', hair: 'tile', top: 'trainSkirt', bottom: 'signal', shoe: 'boot', shoeKey: 'trainSkirt',
    sole: 'beam', hat: 'elf', hatKey: 'trainSkirt', elf: true, prop: 'hammer', propKey: 'rail', scale: 0.72,
  },
  elfRed: {
    skin: 'tileAlt', hair: 'tile', top: 'signal', bottom: 'trainSkirt', shoe: 'boot', shoeKey: 'signal',
    sole: 'beam', hat: 'elf', hatKey: 'signal', elf: true, prop: 'parcel', propKey: 'accent', scale: 0.72,
  },
  office: {
    skin: 'tileAlt', hair: 'door', top: 'wall', bottom: 'door', shoe: 'oxford', shoeKey: 'door',
    sole: 'beam', hat: 'none', hatKey: 'door', prop: 'cup', propKey: 'pillar', scale: 1.04,
    girth: 0.9, longHair: true,
  },
  raver: {
    skin: 'tileAlt', hair: 'tile', top: 'signal', bottom: 'trainSkirt', shoe: 'sneaker', shoeKey: 'wall',
    sole: 'rail', hat: 'cap', hatKey: 'accent', prop: 'none', propKey: 'door', scale: 0.97,
    girth: 0.92,
  },
  cyber: {
    skin: 'tileAlt', hair: 'beam', top: 'accent', bottom: 'rail', shoe: 'boot', shoeKey: 'door',
    sole: 'beam', hat: 'beanie', hatKey: 'glass', coat: true, prop: 'phone', propKey: 'door', scale: 1.01,
    backpack: 'glass',
  },
};

const BEAT = Math.PI * 2;

function drawHat(p: PartBuilder, k: ExtraLook): void {
  const key = k.hatKey;
  switch (k.hat) {
    case 'cap':
      p.box(key, [-0.108, 0.108, 0.25, 0.33, -0.108, 0.11]);
      p.box(key, [-0.09, 0.09, 0.25, 0.265, 0.11, 0.2]);
      break;
    case 'beanie':
      p.box(key, [-0.11, 0.11, 0.23, 0.33, -0.11, 0.112]);
      p.box(key, [-0.08, 0.08, 0.33, 0.37, -0.08, 0.08]);
      band(p, key, 0.114, -0.114, 0.116, 0.245, 0.04);
      break;
    case 'bowler':
      p.box(key, [-0.15, 0.15, 0.27, 0.285, -0.15, 0.15]);
      p.box(key, [-0.1, 0.1, 0.285, 0.36, -0.1, 0.1]);
      p.box(key, [-0.07, 0.07, 0.36, 0.385, -0.07, 0.07]);
      break;
    case 'nonla':
      // The conical leaf hat as stacked rings narrowing to the tip.
      [0.21, 0.16, 0.11, 0.065, 0.025].forEach((r, i) => {
        const y = 0.27 + i * 0.035;
        p.box(key, [-r, r, y, y + 0.035, -r, r]);
      });
      p.line([-0.08, 0.27, 0.09], [0, 0.05, 0.09]);
      p.line([0.08, 0.27, 0.09], [0, 0.05, 0.09]);
      break;
    case 'elf':
      p.box('light', [-0.116, 0.116, 0.24, 0.29, -0.116, 0.118]);
      break;
    case 'helmet':
      // The half-shell motorbike helmet, kept on off the bike too: dome, short peak, chin strap.
      p.box(key, [-0.125, 0.125, 0.2, 0.34, -0.13, 0.12]);
      p.box(key, [-0.09, 0.09, 0.34, 0.375, -0.1, 0.09]);
      p.box(key, [-0.1, 0.1, 0.235, 0.255, 0.12, 0.18], false);
      p.line([-0.115, 0.2, 0.03], [-0.07, 0.04, 0.08]);
      p.line([0.115, 0.2, 0.03], [0.07, 0.04, 0.08]);
      break;
    case 'bun':
      p.box(k.hair, [-0.06, 0.06, 0.27, 0.38, -0.17, -0.06]);
      break;
    default:
      break;
  }
}

function drawProp(p: PartBuilder, k: ExtraLook, side: number): void {
  const key = k.propKey;
  const inner = -side;
  switch (k.prop) {
    case 'phone':
      p.box(key, [-0.032, 0.032, -0.15, -0.03, 0.045, 0.06]);
      p.box('trainWindow', [-0.026, 0.026, -0.14, -0.04, 0.06, 0.063], false);
      break;
    case 'paper':
      p.box(key, [Math.min(0, inner * 0.3), Math.max(0, inner * 0.3), -0.2, 0.05, 0.05, 0.058]);
      for (const y of [-0.02, -0.06, -0.1, -0.14]) p.line([inner * 0.03, y, 0.06], [inner * 0.27, y, 0.06]);
      break;
    case 'hammer':
      p.box('beam', [-0.014, 0.014, -0.3, -0.07, -0.014, 0.014]);
      p.box(key, [-0.03, 0.03, -0.34, -0.28, -0.045, 0.07]);
      break;
    case 'bag':
      p.box(key, [-0.035, 0.035, -0.4, -0.16, -0.14, 0.12]);
      p.line([0, -0.16, -0.08], [0, -0.09, 0]);
      p.line([0, -0.16, 0.06], [0, -0.09, 0]);
      break;
    case 'cup':
      p.box(key, [-0.032, 0.032, -0.15, -0.04, 0.045, 0.11]);
      p.box('accent', [-0.034, 0.034, -0.08, -0.06, 0.043, 0.112], false);
      p.line([0, -0.04, 0.08], [0, 0.04, 0.09]);
      break;
    case 'parcel':
      p.box(key, [inner * 0.02 - 0.11, inner * 0.02 + 0.11, -0.3, -0.09, 0.04, 0.24]);
      p.box('yellow', [inner * 0.02 - 0.112, inner * 0.02 + 0.112, -0.205, -0.185, 0.038, 0.242], false);
      p.box('yellow', [inner * 0.02 - 0.012, inner * 0.02 + 0.012, -0.302, -0.088, 0.038, 0.242], false);
      break;
    default:
      break;
  }
}

/** A guitar slung across the chest, neck up to the figure's left. */
function guitar(sk: Parameters<Dress>[0], hang: Parameters<Dress>[1], k: ExtraLook): void {
  const g = joint(sk.torso, 'guitar', -0.02, 0.2, 0.17);
  g.rotation.set(0, 0, 0.55);
  hang(g, (p) => {
    p.box(k.propKey, [-0.19, 0.1, -0.13, 0.13, -0.035, 0.05]);
    p.box('dark', [-0.07, -0.01, -0.03, 0.03, 0.05, 0.054], false);
    p.box('beam', [0.1, 0.5, -0.024, 0.024, -0.01, 0.035]);
    p.box(k.propKey, [0.5, 0.6, -0.034, 0.034, -0.015, 0.04]);
    p.line([-0.12, 0, 0.055], [0.5, 0, 0.04]);
  });
  hang(sk.torso, (p) => p.line([-0.2, 0.08, 0.13], [0.22, 0.56, 0.1]));
}

/** A bamboo pole across the right shoulder with a basket hanging from each end. */
function pole(sk: Parameters<Dress>[0], hang: Parameters<Dress>[1], k: ExtraLook): ReturnType<typeof joint>[] {
  hang(sk.torso, (p) => p.box('beam', [-0.335, -0.295, 0.6, 0.64, -0.78, 0.78]));
  return [1, -1].map((s) => {
    const q = joint(sk.torso, s > 0 ? 'basketF' : 'basketB', -0.315, 0.6, s * 0.72);
    hang(q, (p) => {
      p.line([0, 0, 0], [-0.14, -0.62, -0.14]);
      p.line([0, 0, 0], [0.14, -0.62, 0.14]);
      p.box(k.propKey, [-0.19, 0.19, -0.78, -0.6, -0.19, 0.19]);
      p.box(s > 0 ? 'yellow' : 'signal', [-0.14, 0.14, -0.6, -0.54, -0.14, 0.14], false);
    });
    return q;
  });
}

function shoe(p: PartBuilder, k: ExtraLook, side: number): void {
  const keys = { upper: k.shoeKey, sole: k.sole, trim: k.elf ? 'yellow' : k.sole } as const;
  if (k.elf) {
    boot(p, keys);
    // Curled toe.
    p.box(k.shoeKey, [-0.04, 0.04, -0.03, 0.03, 0.15, 0.22]);
    p.box('yellow', [-0.025, 0.025, 0.03, 0.06, 0.2, 0.23], false);
    return;
  }
  if (k.shoe === 'oxford') oxford(p, keys);
  else if (k.shoe === 'boot') boot(p, keys);
  else sneaker(p, side, keys);
}

/** Dresses the shared skeleton as the extra `k`; the update swings coat tails and baskets. */
export function dressExtra(k: ExtraLook): Dress {
  return (sk, hang) => {
    const { torso, neck } = sk;
    // A stocky build widens the body and pushes the belly forward; a slim one narrows both.
    const g = girthOf(k);
    const w = (x: number) => x * g;
    const front = (z: number) => z + (g - 1) * 0.2;
    hang(torso, (p) => {
      p.box(k.top, [w(-0.24), w(0.24), -0.04, 0.58, -0.13, front(0.12)]);
      p.box(k.top, [-0.09, 0.09, 0.54, 0.62, -0.11, 0.1]);
      p.box(k.bottom, [w(-0.245), w(0.245), -0.06, 0.06, -0.135, front(0.125)], false);
      if (k.apron) {
        p.box(k.apron, [w(-0.17), w(0.17), -0.34, 0.46, front(0.12), front(0.135)]);
        p.line([w(-0.17), 0.46, front(0.136)], [-0.09, 0.6, 0.11]);
        p.line([w(0.17), 0.46, front(0.136)], [0.09, 0.6, 0.11]);
      }
      if (k.elf) {
        p.box('door', [-0.25, 0.25, 0.02, 0.09, -0.14, 0.13]);
        p.box('yellow', [-0.045, 0.045, 0.025, 0.085, 0.13, 0.14], false);
        p.box('light', [-0.12, 0.12, 0.54, 0.6, -0.12, 0.125]);
      }
      if (k.coat) {
        p.box(k.top, [w(-0.255), w(0.255), -0.06, 0.6, -0.14, front(0.13)]);
        p.box('door', [-0.012, 0.012, 0.05, 0.5, front(0.13), front(0.136)], false);
      }
      if (k.backpack) {
        p.box(k.backpack, [-0.17, 0.17, 0.12, 0.52, -0.28, -0.13]);
        p.box(k.backpack, [-0.12, 0.12, 0.16, 0.32, -0.31, -0.28], false);
        // Straps over the shoulders, down the chest.
        for (const x of [-0.13, 0.13]) {
          p.box(k.backpack, [w(x) - 0.02, w(x) + 0.02, 0.12, 0.6, front(0.12), front(0.135)], false);
        }
      }
    });

    // Tunic hem or coat skirt from the hips; it lifts with the stride.
    const skirt = k.elf || k.coat ? joint(torso, 'skirt', 0, 0.0, 0) : null;
    if (skirt) {
      const len = k.coat ? 0.42 : 0.2;
      hang(skirt, (p) => {
        p.box(k.top, [w(-0.26), w(0.26), -len, 0.02, -0.15, front(k.coat ? 0.135 : 0.14)]);
        if (k.elf) for (const x of [-0.2, -0.07, 0.07, 0.2]) p.box('yellow', [x - 0.03, x + 0.03, -len - 0.03, -len + 0.01, 0.1, 0.145], false);
      });
    }

    hang(neck, (p) => {
      p.box(k.skin, [-0.055, 0.055, -0.01, 0.07, -0.055, 0.055]);
      p.box(k.skin, [-0.1, 0.1, 0.06, 0.28, -0.1, 0.105]);
      face(p, { front: 0.105, eyeY: 0.185, skin: k.skin, ink: 'dark' });
      if (k.elf) {
        for (const s of [1, -1]) {
          p.box(k.skin, [s * 0.1, s * 0.125, 0.15, 0.2, -0.03, 0.02]);
          p.box(k.skin, [s * 0.125, s * 0.15, 0.19, 0.25, -0.025, 0.012]);
        }
      } else {
        ears(p, k.skin, 0.1, 0.17);
      }
      // Hair at the back and sides, under any hat.
      p.box(k.hair, [-0.106, 0.106, 0.17, 0.3, -0.108, 0.02]);
      p.box(k.hair, [-0.104, 0.104, 0.27, 0.305, -0.1, 0.09]);
      if (k.longHair) p.box(k.hair, [-0.11, 0.11, -0.02, 0.2, -0.115, -0.03]);
      drawHat(p, k);
    });

    let hatTip: ReturnType<typeof joint> | null = null;
    if (k.hat === 'elf') {
      hatTip = joint(neck, 'elfHat', 0, 0.28, -0.01);
      const tip = hatTip;
      hang(tip, (p) => {
        p.box(k.hatKey, [-0.1, 0.1, 0, 0.09, -0.1, 0.1]);
        p.box(k.hatKey, [-0.07, 0.07, 0.08, 0.18, -0.07, 0.07]);
        p.box(k.hatKey, [-0.04, 0.04, 0.17, 0.27, -0.04, 0.04]);
        p.box('light', [-0.04, 0.04, 0.26, 0.33, -0.04, 0.04]);
      });
    }

    for (const limb of sk.limbs) {
      const s = limb.side;
      hang(limb.thigh, (p) => p.box(k.bottom, [w(-0.085), w(0.085), -THIGH, 0.02, -0.1, 0.085]));
      hang(limb.knee, (p) => p.box(k.bottom, [-0.074, 0.074, -SHIN + 0.04, 0.02, -0.088, 0.074]));
      hang(limb.ankle, (p) => shoe(p, k, s));
      hang(limb.shoulder, (p) => p.box(k.top, [-0.066, 0.066, -UPPER_ARM, 0.045, -0.08, 0.075]));
      hang(limb.elbow, (p) => {
        p.box(k.top, [-0.058, 0.058, -FOREARM + 0.05, 0.02, -0.07, 0.065]);
        p.box(k.skin, [-0.05, 0.05, -FOREARM + 0.02, -FOREARM + 0.06, -0.06, 0.056], false);
      });
      hang(limb.wrist, (p) => {
        hand(p, s, { skin: k.skin });
        if (s < 0) drawProp(p, k, s);
      });
    }

    if (k.prop === 'guitar') guitar(sk, hang, k);
    const baskets = k.prop === 'pole' ? pole(sk, hang, k) : [];

    return ({ p, beats, stance, speed }) => {
      if (skirt) {
        const lift = Math.max(0, Math.max(stance.left.hip, stance.right.hip)) * 0.55;
        skirt.rotation.set(-lift - 0.04 * speed, 0, -p.pose.sway * 1.1);
      }
      if (hatTip) {
        const bounce = Math.sin(BEAT * (beats - 0.2));
        hatTip.rotation.set(-0.45 - p.pose.hop * 3 - 0.06 * bounce, 0, 0.35 + 0.05 * bounce);
      }
      // Baskets swing fore and aft with the walk.
      for (let i = 0; i < baskets.length; i++) {
        const sway = Math.sin(Math.PI * (beats + i * 0.15));
        baskets[i].rotation.set(0.12 * speed * sway, 0, 0.05 * speed * sway);
      }
    };
  };
}
