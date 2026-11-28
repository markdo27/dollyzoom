// Rainy night rooftop: brutalist concrete deck with helipad markings, stairwell penthouse, classic
// stilted water tower, giant neon billboard gantry, deep city skyline, luminous moon, and a
// patrolling searchlight helicopter gliding down the skyscraper canyon.
import { PartBuilder, type BuiltPart } from '../builder';
import type { PaletteKey } from '../palette';
import type { ExtraSpot } from '../extras';
import type { LightBeam, SceneDef, SignSpot } from './types';
import { hash } from './hash';
import { REFERENCE_SHOTS } from './shots';
import { placeHeroes, type HeroSpot } from './hero-props';

const ROOF_W = 9;
const ROOF_LEN = 46;
const PARAPET = 1.05;
const DROP = -24;
const SKY_LEN = 170;
const FACADES: readonly PaletteKey[] = ['stairs', 'beam', 'tileAlt', 'ceiling', 'tile'];

function roofDeck(p: PartBuilder): void {
  // Main building block dropping down into the city canyon; stops at y = -0.06 so the concrete deck never z-fights.
  p.box('slab', [-ROOF_W, ROOF_W, DROP, -0.06, -ROOF_LEN, 0]);
  p.box('floor', [-ROOF_W, ROOF_W, -0.06, 0, -ROOF_LEN, 0], false);
  // Concrete deck expansion joints.
  for (let x = -8; x <= 8; x += 2) p.line([x, 0.003, -0.4], [x, 0.003, -ROOF_LEN + 0.4]);
  for (let z = -2; z > -ROOF_LEN; z -= 2.5) p.line([-ROOF_W + 0.4, 0.003, z], [ROOF_W - 0.4, 0.003, z]);

  // Perimeter parapet walls (left, right and far edge; front open as the architectural cut).
  for (const s of [-1, 1]) {
    p.box('wall', [s * ROOF_W, s * (ROOF_W - 0.45), 0, PARAPET, -ROOF_LEN, 0]);
    p.box('beam', [s * (ROOF_W + 0.08), s * (ROOF_W - 0.52), PARAPET, PARAPET + 0.14, -ROOF_LEN, 0]);
    // Safety handrail above the parapet.
    p.line([s * (ROOF_W - 0.22), PARAPET + 0.55, 0], [s * (ROOF_W - 0.22), PARAPET + 0.55, -ROOF_LEN]);
    for (let z = -1; z >= -ROOF_LEN; z -= 3) {
      p.line([s * (ROOF_W - 0.22), PARAPET + 0.14, z], [s * (ROOF_W - 0.22), PARAPET + 0.55, z]);
    }
  }
  p.box('wall', [-ROOF_W, ROOF_W, 0, PARAPET, -ROOF_LEN, -ROOF_LEN + 0.45]);
  p.box('beam', [-ROOF_W, ROOF_W, PARAPET, PARAPET + 0.14, -ROOF_LEN - 0.05, -ROOF_LEN + 0.5]);

  // Helipad square + H marking + corner signal beacons right in the dance arena.
  const [hx, hz0, hz1] = [3.6, -12, -28];
  p.box('yellow', [-hx, hx, 0, 0.015, hz0, hz0 - 0.22], false);
  p.box('yellow', [-hx, hx, 0, 0.015, hz1 + 0.22, hz1], false);
  p.box('yellow', [-hx, -hx + 0.22, 0, 0.015, hz0, hz1], false);
  p.box('yellow', [hx - 0.22, hx, 0, 0.015, hz0, hz1], false);
  // Central H.
  p.box('yellow', [-1.5, -1.15, 0, 0.016, -16.5, -23.5], false);
  p.box('yellow', [1.15, 1.5, 0, 0.016, -16.5, -23.5], false);
  p.box('yellow', [-1.5, 1.5, 0, 0.016, -19.8, -20.2], false);
  // Four glowing crimson helipad beacons.
  for (const bx of [-hx - 0.25, hx + 0.25]) {
    for (const bz of [hz0 + 0.25, hz1 - 0.25]) {
      p.box('dark', [bx - 0.14, bx + 0.14, 0, 0.18, bz - 0.14, bz + 0.14]);
      p.box('signal', [bx - 0.09, bx + 0.09, 0.18, 0.3, bz - 0.09, bz + 0.09], false);
    }
  }
}

/** Left-side stairwell penthouse, HVAC chillers, and iconic wooden/steel water tower on stilts. */
function penthouseAndWaterTower(p: PartBuilder): void {
  // Stairwell bulkhead penthouse.
  p.box('tile', [-8.4, -5.0, 0, 3.6, -12, -22]);
  p.box('beam', [-8.55, -4.85, 3.6, 3.9, -11.8, -22.2]);
  // Heavy steel door facing the deck + glowing red EXIT sign above it.
  p.box('door', [-5.0, -4.92, 0, 2.2, -15.4, -16.8]);
  p.box('signal', [-4.98, -4.88, 2.45, 2.85, -15.5, -16.7], false);
  // Wall-mounted floodlight on penthouse.
  p.box('dark', [-5.0, -4.55, 3.2, 3.45, -18.5, -19.2]);
  p.box('light', [-4.95, -4.6, 3.12, 3.22, -18.55, -19.15], false);

  // Rooftop HVAC duct units.
  for (const z of [-6.5, -24.5, -27.2]) {
    p.box('pillar', [-8.1, -5.6, 0, 1.35, z, z - 2.0]);
    p.box('dark', [-5.62, -5.58, 0.25, 1.1, z - 0.25, z - 1.75], false);
    for (let y = 0.4; y < 1.05; y += 0.18) p.line([-5.57, y, z - 0.25], [-5.57, y, z - 1.75]);
  }

  // Classic rooftop water tower on four steel stilts + conical cap.
  const [wx0, wx1, wz0, wz1] = [-8.2, -5.0, -32, -35.2];
  for (const sx of [wx0 + 0.25, wx1 - 0.25]) {
    for (const sz of [wz0 - 0.25, wz1 + 0.25]) {
      p.box('rail', [sx - 0.1, sx + 0.1, 0, 5.2, sz + 0.1, sz - 0.1]);
    }
  }
  // Cross-bracing on the tower legs.
  p.line([wx0 + 0.25, 0.2, wz0 - 0.25], [wx1 - 0.25, 5.0, wz0 - 0.25]);
  p.line([wx1 - 0.25, 0.2, wz0 - 0.25], [wx0 + 0.25, 5.0, wz0 - 0.25]);
  // Tank barrel + hoops + stepped roof.
  p.box('stairs', [wx0, wx1, 5.2, 9.4, wz0, wz1]);
  for (const y of [6.0, 7.2, 8.4]) p.box('dark', [wx0 - 0.05, wx1 + 0.05, y, y + 0.12, wz0 + 0.05, wz1 - 0.05], false);
  p.box('slab', [wx0 - 0.2, wx1 + 0.2, 9.4, 9.8, wz0 + 0.2, wz1 - 0.2]);
  p.box('slab', [wx0 + 0.45, wx1 - 0.45, 9.8, 10.6, wz0 - 0.45, wz1 + 0.45]);
  p.box('slab', [wx0 + 1.05, wx1 - 1.05, 10.6, 11.2, wz0 - 1.05, wz1 + 1.05]);
  // Aviation red warning beacon on top of the water tower.
  p.line([(wx0 + wx1) / 2, 11.2, (wz0 + wz1) / 2], [(wx0 + wx1) / 2, 12.6, (wz0 + wz1) / 2]);
  p.box('signal', [(wx0 + wx1) / 2 - 0.12, (wx0 + wx1) / 2 + 0.12, 12.6, 12.9, (wz0 + wz1) / 2 - 0.12, (wz0 + wz1) / 2 + 0.12], false);
}

/** Right-side towering neon billboard steel gantry, overhead arch and cables. */
function billboardAndGantry(p: PartBuilder): void {
  const [bx, bz0, bz1] = [6.3, -15, -35];
  // Steel support columns and cross trusses.
  for (let z = bz0; z >= bz1; z -= 5) {
    p.box('rail', [bx, bx + 0.28, 0, 10.6, z, z - 0.28]);
    p.box('rail', [bx + 1.7, bx + 1.98, 0, 10.6, z, z - 0.28]);
    p.line([bx + 0.14, 0.5, z - 0.14], [bx + 1.84, 5.2, z - 0.14]);
    p.line([bx + 1.84, 0.5, z - 0.14], [bx + 0.14, 5.2, z - 0.14]);
  }
  // Maintenance catwalk.
  p.box('beam', [bx - 0.5, bx + 2.1, 4.1, 4.28, bz0 + 0.4, bz1 - 0.4]);
  // Billboard dark panel facing the rooftop with vivid crimson & white neon frame + graphic bars.
  p.box('poster', [bx - 0.12, bx + 0.08, 4.5, 10.2, bz0 + 0.3, bz1 - 0.3]);
  // Glowing neon border.
  p.box('signal', [bx - 0.18, bx - 0.1, 10.05, 10.25, bz0 + 0.35, bz1 - 0.35], false);
  p.box('signal', [bx - 0.18, bx - 0.1, 4.45, 4.65, bz0 + 0.35, bz1 - 0.35], false);
  p.box('signal', [bx - 0.18, bx - 0.1, 4.5, 10.2, bz0 + 0.35, bz0 + 0.12], false);
  p.box('signal', [bx - 0.18, bx - 0.1, 4.5, 10.2, bz1 - 0.12, bz1 - 0.35], false);
  // Stylized geometric neon glyph bars inside the billboard.
  p.box('light', [bx - 0.2, bx - 0.12, 7.6, 8.9, -17.5, -24.5], false);
  p.box('signal', [bx - 0.2, bx - 0.12, 6.2, 7.1, -18.5, -31.5], false);
  p.box('light', [bx - 0.2, bx - 0.12, 5.2, 5.7, -25.5, -32.5], false);

  // Overhead floodlight gantry spanning the deck — frames the dolly zoom cleanly!
  for (const gz of [-9, -31]) {
    for (const s of [-1, 1]) p.box('rail', [s * 8.4, s * 8.15, PARAPET, 6.8, gz, gz - 0.25]);
    p.box('beam', [-8.4, 8.4, 6.6, 6.9, gz, gz - 0.25]);
    for (const lx of [-4.2, 0, 4.2]) {
      p.box('dark', [lx - 0.45, lx + 0.45, 6.35, 6.6, gz + 0.05, gz - 0.3]);
      p.box('light', [lx - 0.38, lx + 0.38, 6.26, 6.35, gz, gz - 0.25], false);
    }
  }
  // Cables strung between the two overhead gantries.
  for (const cx of [-6.4, 6.4]) {
    p.line([cx, 6.75, -9.12], [cx, 5.8, -20]);
    p.line([cx, 5.8, -20], [cx, 6.75, -31.12]);
  }
}

/** Towering city skyline receding into the fog, plus a luminous full moon over the canyon. */
function skylineAndMoon(p: PartBuilder): void {
  // Left and right flanking canyon skyscrapers: set back enough to frame the skyline and moon cleanly.
  for (const s of [-1, 1]) {
    let z = -12;
    let i = s > 0 ? 200 : 100;
    while (z > -SKY_LEN + 10) {
      const w = 10 + hash(i, 1) * 10;
      const d = 12 + hash(i, 2) * 14;
      const h = (z > -26 ? 12 : 16) + hash(i, 3) * 24;
      const gap = 8 + hash(i, 4) * 5;
      const xInner = s * (ROOF_W + gap);
      const xOuter = s * (ROOF_W + gap + w);
      const key = FACADES[Math.floor(hash(i, 5) * FACADES.length)];
      p.box(key, [xInner, xOuter, DROP, h, z, z - d]);
      // Lit window grid facing the canyon.
      const face = xInner;
      for (let wy = 2; wy < h - 2; wy += 3.2) {
        for (let wz = z - 1.2; wz > z - d + 1.5; wz -= 2.8) {
          if (hash(i + wy, wz) > 0.62) {
            p.box('light', [face, face - s * 0.08, wy, wy + 1.4, wz, wz - 1.5], false);
          } else {
            p.box('trainWindow', [face, face - s * 0.06, wy, wy + 1.4, wz, wz - 1.5], false);
          }
        }
      }
      // Roof antenna + red aviation beacon on taller towers.
      if (h > 24) {
        const ax = (xInner + xOuter) / 2;
        const az = z - d / 2;
        p.line([ax, h, az], [ax, h + 6.5, az]);
        p.box('signal', [ax - 0.25, ax + 0.25, h + 6.5, h + 7.0, az - 0.25, az + 0.25], false);
      }
      z -= d + 3.5 + hash(i, 6) * 4;
      i++;
    }
  }

  // Deep background skyline towers across the canyon mouth (leaving a central gap for the moon).
  const farTowers: readonly [number, number, number, number, number][] = [
    [-26, -12, 34, -84, -98],
    [11, 26, 36, -78, -94],
    [-15, -5.5, 25, -108, -124],
    [5.5, 16, 28, -104, -120],
    [-30, -14, 40, -130, -148],
    [13, 30, 42, -132, -150],
    [-8, 8, 13, -138, -154],
  ];
  farTowers.forEach(([x0, x1, h, z0, z1], idx) => {
    const key = FACADES[idx % FACADES.length];
    p.box(key, [x0, x1, DROP, h, z0, z1]);
    for (let wy = 3; wy < h - 2; wy += 3.5) {
      for (let wx = x0 + 1.4; wx < x1 - 1.8; wx += 2.6) {
        const winKey: PaletteKey = hash(idx * 13 + wx, wy) > 0.65 ? 'light' : 'trainWindow';
        p.box(winKey, [wx, wx + 1.4, wy, wy + 1.5, z0, z0 + 0.1], false);
      }
    }
    if (h > 22) {
      const mx = (x0 + x1) / 2;
      const mz = (z0 + z1) / 2;
      p.line([mx, h, mz], [mx, h + 6, mz]);
      p.box('signal', [mx - 0.3, mx + 0.3, h + 6, h + 6.6, mz - 0.3, mz + 0.3], false);
    }
  });

  // Huge graphic moon framed between the far skyscrapers (uses `light` so it pierces noir haze!).
  const [mx, my, mz] = [0, 22, -162];
  p.box('light', [mx - 4.4, mx + 4.4, my - 4.4, my + 4.4, mz - 0.4, mz], false);
  p.box('light', [mx - 5.4, mx + 5.4, my - 2.6, my + 2.6, mz - 0.35, mz + 0.02], false);
  p.box('light', [mx - 2.6, mx + 2.6, my - 5.4, my + 5.4, mz - 0.35, mz + 0.02], false);
}

/** The scene's hero props (hero-props.ts), clear of the route and the camera lines. */
const HEROES: readonly HeroSpot[] = [
  { kind: 'dish', x: 6.8, z: -22.5, turn: 3 },
  { kind: 'condensers', x: -7.6, z: -32, turn: 1 },
];

function buildRooftop(): BuiltPart {
  const p = new PartBuilder();
  roofDeck(p);
  penthouseAndWaterTower(p);
  billboardAndGantry(p);
  skylineAndMoon(p);
  placeHeroes(p, HEROES);
  return p.build();
}

/** Patrolling nocturnal helicopter gliding down the canyon, nose at z = 0. */
function buildHelicopter(): BuiltPart {
  const p = new PartBuilder();
  const [cx, cy] = [3.4, 9.6];
  // Main fuselage + glazed nose cockpit.
  p.box('trainBody', [cx - 0.85, cx + 0.85, cy, cy + 1.45, -3.8, 0]);
  p.box('trainWindow', [cx - 0.72, cx + 0.72, cy + 0.45, cy + 1.25, -0.8, 0.25]);
  // Searchlight pod under the nose.
  p.box('dark', [cx - 0.24, cx + 0.24, cy - 0.35, cy, -0.4, 0.15]);
  p.box('light', [cx - 0.18, cx + 0.18, cy - 0.32, cy - 0.06, 0.15, 0.22], false);
  // Accent stripe + tail boom + vertical fin + red beacon.
  p.box('accent', [cx - 0.87, cx + 0.87, cy + 0.32, cy + 0.55, -3.82, 0.02]);
  p.box('trainSkirt', [cx - 0.24, cx + 0.24, cy + 0.6, cy + 1.1, -8.2, -3.8]);
  p.box('trainBody', [cx - 0.12, cx + 0.12, cy + 0.7, cy + 2.2, -8.5, -7.4]);
  p.box('signal', [cx - 0.16, cx + 0.16, cy + 2.2, cy + 2.48, -8.2, -7.8], false);
  // Landing skids.
  for (const s of [-1, 1]) {
    p.box('dark', [cx + s * 0.9 - 0.06, cx + s * 0.9 + 0.06, cy - 0.55, cy - 0.45, -3.4, 0.2]);
    p.line([cx + s * 0.65, cy, -0.8], [cx + s * 0.9, cy - 0.5, -0.8]);
    p.line([cx + s * 0.65, cy, -2.8], [cx + s * 0.9, cy - 0.5, -2.8]);
  }
  // Main rotor mast + wide cross blades.
  p.box('dark', [cx - 0.14, cx + 0.14, cy + 1.45, cy + 2.05, -2.1, -1.7]);
  p.box('dark', [cx - 4.4, cx + 4.4, cy + 1.98, cy + 2.08, -2.02, -1.78]);
  p.box('dark', [cx - 0.14, cx + 0.14, cy + 1.98, cy + 2.08, -6.3, 2.5]);
  return p.build();
}

const ROOFTOP_LIGHTS: readonly LightBeam[] = [
  // Gantry overhead spotlights washing down onto the wet helipad.
  { x: -4.2, y: 6.26, z: -9.12, width: 3.4, height: 6.3, tilt: 0.12 },
  { x: 0, y: 6.26, z: -9.12, width: 3.8, height: 6.3 },
  { x: 4.2, y: 6.26, z: -9.12, width: 3.4, height: 6.3, tilt: -0.12 },
  { x: -4.2, y: 6.26, z: -31.12, width: 3.6, height: 6.3, tilt: 0.1 },
  { x: 0, y: 6.26, z: -31.12, width: 4.0, height: 6.3 },
  { x: 4.2, y: 6.26, z: -31.12, width: 3.6, height: 6.3, tilt: -0.1 },
  // Crimson neon spill from the giant right-hand billboard onto the deck.
  { x: 5.8, y: 8.0, z: -21, width: 5.5, height: 8.2, tilt: 0.34, signal: true },
  { x: 5.8, y: 8.0, z: -29, width: 5.5, height: 8.2, tilt: 0.34, signal: true },
  // Penthouse doorway floodlight.
  { x: -4.75, y: 3.12, z: -18.85, width: 2.6, height: 3.2, tilt: -0.18 },
];

const ROOFTOP_SIGNS: readonly SignSpot[] = [
  { x: 6.3, y: 11.6, z: -25, w: 16, h: 1.8, face: 'right', style: 'neon', slot: 2 },
  { x: -4.92, y: 3.25, z: -19.6, w: 2.4, h: 0.55, face: 'right', style: 'board', slot: 0 },
  { x: -6.6, y: 7.3, z: -31.9, w: 2.8, h: 1.1, face: 'front', style: 'neon', slot: 1, broken: true },
  { x: -18, y: 20, z: -80, w: 14, h: 3.4, face: 'front', style: 'neon', slot: 0 },
  { x: 20, y: 15, z: -100, w: 3, h: 12, face: 'front', style: 'blade', slot: 3 },
  { x: 0, y: 26, z: -150, w: 22, h: 5, face: 'front', style: 'marquee', slot: 1 },
];

// A rooftop party along the parapets; the helicopter passes far overhead.
const EXTRAS: readonly ExtraSpot[] = [
  { x: -4.0, z: -9.5, yaw: Math.PI / 2, look: 'raver', act: 'groove' },
  { x: -4.3, z: -24, yaw: Math.PI / 2, look: 'raver', act: 'groove', seed: 3 },
  { x: -3.9, z: -32, yaw: Math.PI / 2, look: 'tourist', act: 'photo' },
  { x: -6.5, z: -3, yaw: Math.PI / 2, look: 'gent', act: 'wait' },
  { x: 7.4, z: -10, yaw: -Math.PI / 2, look: 'cyber', act: 'wait' },
  { x: 7.4, z: -35, yaw: -Math.PI / 2, look: 'raver', act: 'cheer', seed: 2 },
];

export const rooftop: SceneDef = {
  id: 'rooftop',
  name: 'Rainy Night Rooftop',
  bounds: [-46, 46, DROP, 48, -SKY_LEN, 0],
  signs: ROOFTOP_SIGNS,
  build: buildRooftop,
  framings: {
    '16:9': { halfHeight: 5.8, centre: [0, 4.4, 0] },
    '9:16': { halfHeight: 10.2, centre: [0, 7.6, 0] },
    '1:1': { halfHeight: 7.4, centre: [0, 5.6, 0] },
  },
  shots: REFERENCE_SHOTS,
  vertigo: { subject: [-2.2, 0, -12] },
  // Open rectangular dance loop right around the glowing helipad, clear of penthouse and gantry.
  route: [
    [-2.2, -11],
    [-2.2, -29],
    [2.2, -29],
    [2.2, -11],
  ],
  extras: EXTRAS,
  heroes: HEROES,
  followerLane: -0.65,
  orbitRadius: 5,
  openAir: true,
  lights: ROOFTOP_LIGHTS,
  highAngle: { lift: 3.0, frame: 1.38, vy: 0.85, spread: 0.8 },
  mover: {
    label: 'A patrol helicopter',
    build: buildHelicopter,
    length: 9,
    trip: { tripBeats: 24, farZ: -150, stopZ: -24, goneZ: 34 },
  },
};
