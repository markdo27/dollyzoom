// Futuristic cyberpunk megacity skyway: elevated neon promenade suspended over a bottomless canyon,
// stepped brutalist arcology towers with glowing data-ribbons, cantilevered overhead sky-bridges,
// giant holographic neon billboards, arching light pylons, a monumental distant Citadel Spire, and
// a patrolling hover-spinner gliding down the aerial guideway.
import { PartBuilder, type BuiltPart } from '../builder';
import type { PaletteKey } from '../palette';
import type { ExtraSpot } from '../extras';
import type { LightBeam, SceneDef, SignSpot } from './types';
import { hash } from './hash';
import { REFERENCE_SHOTS } from './shots';
import { placeHeroes, type HeroSpot } from './hero-props';

const DECK_W = 8.2;
const DROP = -28;
const LEN = 176;
const MEGAS: readonly PaletteKey[] = ['slab', 'stairs', 'beam', 'tileAlt', 'ceiling'];

function skywayDeck(p: PartBuilder): void {
  // Suspended monolithic skyway underside + smooth promenade surface (no z-fighting).
  p.box('slab', [-DECK_W, DECK_W, -2.4, -0.06, -LEN, 0]);
  p.box('floor', [-DECK_W, DECK_W, -0.06, 0, -LEN, 0], false);
  // Glowing neon guide rails & centre runway chevrons along the deck.
  for (const s of [-1, 1]) {
    p.box('accent', [s * (DECK_W - 0.55), s * (DECK_W - 0.35), 0, 0.025, -LEN, 0], false);
    p.box('light', [s * 3.8, s * 3.92, 0, 0.018, -LEN, 0], false);
    // Transparent cyber balustrade with steel stanchions.
    p.box('glass', [s * (DECK_W - 0.14), s * (DECK_W - 0.04), 0, 1.15, -LEN, 0], false);
    p.box('rail', [s * (DECK_W - 0.2), s * DECK_W, 1.15, 1.24, -LEN, 0]);
    for (let z = -2; z > -LEN; z -= 6) p.box('dark', [s * (DECK_W - 0.22), s * DECK_W, 0, 1.24, z, z - 0.14]);
  }
  // Geometric illuminated cross-bands across the promenade.
  for (let z = -4; z > -LEN; z -= 8) {
    p.line([-DECK_W + 0.3, 0.004, z], [DECK_W - 0.3, 0.004, z]);
    p.box('yellow', [-1.8, 1.8, 0, 0.014, z, z - 0.18], false);
  }
  // Support mega-piers plunging into the city abyss beneath the skyway.
  for (let z = -16; z > -LEN; z -= 28) {
    for (const s of [-1, 1]) p.box('dark', [s * 5.2, s * 6.8, DROP, -2.4, z, z - 2.2]);
  }
}

/** Arching futuristic light pylons, transit kiosks, and cantilevered sky-bridges spanning overhead. */
function pylonsAndBridges(p: PartBuilder): void {
  // Sleek inward-cantilevered streetlamp pylons + glowing strips every 14m.
  for (let z = -6; z > -LEN + 10; z -= 14) {
    for (const s of [-1, 1]) {
      const x = s * (DECK_W - 0.45);
      p.box('beam', [x - s * 0.25, x, 0, 7.2, z, z - 0.32]);
      p.box('beam', [x - s * 2.2, x, 7.0, 7.26, z, z - 0.32]);
      p.box('light', [x - s * 2.1, x - s * 0.55, 6.88, 7.0, z - 0.04, z - 0.28], false);
      // Vertical neon strip on each pylon leg.
      const stripKey: PaletteKey = Math.abs(z) % 28 === 6 ? 'signal' : 'accent';
      p.box(stripKey, [x - s * 0.28, x - s * 0.24, 1.2, 6.4, z - 0.08, z - 0.24], false);
    }
  }

  // Sleek futuristic data kiosks along the outer promenade edges (|x| >= 5.4, clear of dancers!).
  for (const kz of [-18, -46, -74]) {
    p.box('dark', [-7.2, -5.6, 0, 2.7, kz, kz - 3.6]);
    p.box('light', [-5.62, -5.56, 0.7, 2.2, kz - 0.3, kz - 3.3], false);
    p.box('signal', [-5.62, -5.54, 2.35, 2.55, kz - 0.2, kz - 3.4], false);
  }

  // Monumental overhead pedestrian & maglev sky-bridges crossing the canyon!
  for (const [bz, by, bh] of [[-26, 11.5, 2.4], [-62, 15.5, 2.8], [-104, 19.0, 3.2]] as const) {
    p.box('slab', [-28, 28, by, by + bh, bz - 3.8, bz]);
    // Illuminated glazed transit gallery along the bridge face.
    p.box('light', [-26, 26, by + 0.55, by + bh - 0.65, bz, bz + 0.08], false);
    p.box('signal', [-26, 26, by - 0.14, by, bz + 0.06, bz - 0.12], false);
    for (let bx = -22; bx <= 22; bx += 4) p.box('dark', [bx - 0.18, bx + 0.18, by + 0.4, by + bh - 0.4, bz + 0.06, bz + 0.12], false);
  }
}

/** Towering stepped brutalist arcologies, glowing data strips, holographic billboards & Citadel Spire. */
function arcologiesAndSpire(p: PartBuilder): void {
  for (const s of [-1, 1]) {
    let z = -8;
    let i = s > 0 ? 300 : 200;
    while (z > -LEN + 18) {
      const span = 14 + Math.floor(hash(i, 1) * 12);
      const z1 = Math.max(-LEN + 14, z - span);
      const gap = 3.2 + hash(i, 2) * 3.5;
      const xIn = s * (DECK_W + gap);
      const xOut = s * (DECK_W + gap + 14 + hash(i, 3) * 10);
      const h1 = 22 + hash(i, 4) * 16;
      const h2 = h1 + 8 + hash(i, 5) * 12;
      const key = MEGAS[Math.floor(hash(i, 6) * MEGAS.length)];

      // Stepped arcology lower monolith + setback upper crown!
      p.box(key, [xIn, xOut, DROP, h1, z1, z]);
      p.box(key, [xIn + s * 2.2, xOut, h1, h2, z1 + 2, z - 2]);

      // Horizontal glowing cyber ribbon strips & narrow vertical slit windows.
      for (let wy = 4; wy < h1 - 2; wy += 4.2) {
        const ribbon: PaletteKey = hash(i, wy) > 0.72 ? 'signal' : hash(i, wy + 3) > 0.45 ? 'light' : 'trainWindow';
        p.box(ribbon, [xIn, xIn - s * 0.08, wy, wy + 0.55, z - 1.2, z1 + 1.2], false);
      }
      // Crown beacon + antenna.
      const cx = (xIn + xOut) / 2;
      const cz = (z + z1) / 2;
      p.line([cx, h2, cz], [cx, h2 + 7, cz]);
      p.box('signal', [cx - 0.3, cx + 0.3, h2 + 7, h2 + 7.6, cz - 0.3, cz + 0.3], false);

      // Cantilevered holographic neon billboard frames sticking out over the skyway!
      if (hash(i, 8) > 0.45 && z < -14) {
        const hz = (z + z1) / 2;
        const hy = 5.2 + hash(i, 9) * 5.0;
        const hh = 4.6 + hash(i, 10) * 3.0;
        const signKey: PaletteKey = hash(i, 11) > 0.4 ? 'signal' : 'yellow';
        p.box('poster', [xIn - s * 0.4, xIn - s * 3.8, hy, hy + hh, hz + 0.14, hz - 0.14]);
        p.box(signKey, [xIn - s * 0.3, xIn - s * 3.9, hy + hh - 0.25, hy + hh + 0.05, hz + 0.18, hz - 0.18], false);
        p.box(signKey, [xIn - s * 0.3, xIn - s * 3.9, hy - 0.05, hy + 0.25, hz + 0.18, hz - 0.18], false);
        p.box('light', [xIn - s * 0.8, xIn - s * 3.3, hy + hh * 0.45, hy + hh * 0.68, hz + 0.18, hz - 0.18], false);
      }

      z = z1 - (3 + hash(i, 7) * 4);
      i++;
    }
  }

  // Monumental stepped Arcology Citadel closing the far horizon with a sky-piercing light spire!
  const cz = -LEN + 4;
  p.box('slab', [-20, 20, DROP, 20, cz - 14, cz]);
  p.box('stairs', [-13, 13, 20, 34, cz - 12, cz - 2]);
  p.box('beam', [-7, 7, 34, 46, cz - 10, cz - 4]);
  // Giant glowing crimson + white vertical core running up the Citadel facade.
  p.box('signal', [-1.8, 1.8, 2, 46, cz - 0.1, cz + 0.15], false);
  p.box('light', [-0.65, 0.65, 2, 56, cz - 0.05, cz + 0.22], false);
  for (let y = 6; y < 42; y += 5) {
    const w = y < 20 ? 15 : y < 34 ? 10 : 5;
    p.box('light', [-w, w, y, y + 0.45, cz - 0.05, cz + 0.12], false);
  }
}

/** The scene's hero props (hero-props.ts), clear of the route and the camera lines. */
const HEROES: readonly HeroSpot[] = [
  { kind: 'kiosk', x: 7, z: -12, turn: 3 },
];

function buildCyberCity(): BuiltPart {
  const p = new PartBuilder();
  skywayDeck(p);
  pylonsAndBridges(p);
  arcologiesAndSpire(p);
  placeHeroes(p, HEROES);
  return p.build();
}

/** Sleek futuristic patrolling hover-spinner gliding down the aerial lane, nose at z = 0. */
function buildSpinner(): BuiltPart {
  const p = new PartBuilder();
  const [cx, cy] = [4.0, 5.4];
  // Wedge-shaped stealth hull + wraparound dark visor.
  p.box('trainBody', [cx - 1.15, cx + 1.15, cy, cy + 0.85, -4.6, 0]);
  p.box('trainWindow', [cx - 0.85, cx + 0.85, cy + 0.65, cy + 1.25, -3.4, -0.65]);
  // Twin side hover-nacelles with glowing vents.
  for (const s of [-1, 1]) {
    p.box('dark', [cx + s * 1.15, cx + s * 1.55, cy - 0.12, cy + 0.55, -4.4, -0.4]);
    p.box('signal', [cx + s * 1.18, cx + s * 1.52, cy - 0.16, cy - 0.06, -4.2, -0.6], false);
  }
  // Twin bright nose beams & wide crimson rear thruster bar.
  p.box('light', [cx - 0.95, cx - 0.35, cy + 0.22, cy + 0.46, 0, 0.08], false);
  p.box('light', [cx + 0.35, cx + 0.95, cy + 0.22, cy + 0.46, 0, 0.08], false);
  p.box('signal', [cx - 1.05, cx + 1.05, cy + 0.25, cy + 0.55, -4.68, -4.6], false);
  return p.build();
}

const CYBER_LIGHTS: readonly LightBeam[] = [
  { x: -6.2, y: 6.88, z: -6.16, width: 3.4, height: 6.9, tilt: 0.16 },
  { x: 6.2, y: 6.88, z: -6.16, width: 3.4, height: 6.9, tilt: -0.16 },
  { x: -6.2, y: 6.88, z: -20.16, width: 3.6, height: 6.9, tilt: 0.16 },
  { x: 6.2, y: 6.88, z: -20.16, width: 3.6, height: 6.9, tilt: -0.16 },
  { x: -6.2, y: 6.88, z: -34.16, width: 3.6, height: 6.9, tilt: 0.16 },
  { x: 6.2, y: 6.88, z: -34.16, width: 3.6, height: 6.9, tilt: -0.16 },
  // Crimson hologram & bridge glow washing down onto the skyway promenade.
  { x: 0, y: 11.4, z: -26, width: 8.5, height: 11.4, signal: true },
  { x: -5.5, y: 8.2, z: -42, width: 4.5, height: 8.2, tilt: 0.28, signal: true },
  { x: 5.5, y: 8.2, z: -56, width: 4.5, height: 8.2, tilt: -0.28, signal: true },
];

const CYBER_SIGNS: readonly SignSpot[] = [
  { x: -(DECK_W + 1.6), y: 13, z: -30, w: 6.5, h: 1.7, face: 'front', style: 'neon', slot: 2 },
  { x: DECK_W + 1.8, y: 17, z: -46, w: 1.6, h: 7.5, face: 'front', style: 'blade', slot: 1 },
  { x: -(DECK_W + 2.2), y: 22, z: -70, w: 1.8, h: 8.5, face: 'front', style: 'blade', slot: 0 },
  { x: DECK_W + 1.6, y: 11, z: -86, w: 7.5, h: 2.0, face: 'front', style: 'neon', slot: 3, broken: true },
  { x: 0, y: 30, z: -120, w: 16, h: 3.6, face: 'front', style: 'neon', slot: 0 },
  { x: -(DECK_W + 1.8), y: 9, z: -104, w: 7, h: 2.2, face: 'front', style: 'marquee', slot: 1 },
];

// Night crowd on the promenade, kept to the rails; the patrol car flies well above them.
const EXTRAS: readonly ExtraSpot[] = [
  { x: -4.9, z: -14, yaw: Math.PI / 2, look: 'raver', act: 'groove' },
  { x: -5.5, z: -24, yaw: Math.PI / 2, look: 'cyber', act: 'wait' },
  { x: -4.9, z: -30, yaw: Math.PI / 2, look: 'tourist', act: 'photo' },
  { x: -4.9, z: -8, yaw: Math.PI / 2, look: 'raver', act: 'cheer', seed: 2 },
  { x: -6.6, z: -9, yaw: Math.PI, look: 'cyber', act: 'walk', to: [-6.6, -16.5], seed: 3 },
  { x: 6.6, z: -16, yaw: -Math.PI / 2, look: 'reader', act: 'wait' },
  { x: 6.7, z: -22, yaw: Math.PI, look: 'office', act: 'walk', to: [6.7, -38], seed: 5 },
];

export const cybercity: SceneDef = {
  id: 'cybercity',
  name: 'Future City',
  bounds: [-42, 42, DROP, 62, -LEN - 16, 0],
  signs: CYBER_SIGNS,
  build: buildCyberCity,
  framings: {
    '16:9': { halfHeight: 5.8, centre: [0, 4.4, 0] },
    '9:16': { halfHeight: 10.4, centre: [0, 7.6, 0] },
    '1:1': { halfHeight: 7.5, centre: [0, 5.6, 0] },
  },
  shots: REFERENCE_SHOTS,
  vertigo: { subject: [-2.2, 0, -11] },
  // Wide open promenade loop clear of outer kiosks (|x| >= 5.6) and pylons.
  route: [
    [-2.2, -10],
    [-2.2, -38],
    [1.8, -38],
    [1.8, -10],
  ],
  extras: EXTRAS,
  heroes: HEROES,
  followerLane: -0.7,
  orbitRadius: 5,
  openAir: true,
  lights: CYBER_LIGHTS,
  highAngle: { lift: 3.2, frame: 1.4, vy: 0.86, spread: 0.8 },
  mover: {
    label: 'A flying patrol car',
    build: buildSpinner,
    length: 5,
    trip: { tripBeats: 18, farZ: -158, stopZ: -26, goneZ: 34 },
  },
};
