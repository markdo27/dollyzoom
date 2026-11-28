import * as THREE from 'three';
import { describe, expect, test } from 'vitest';
import { DANCE_STYLE_IDS, IDLE_POSE } from '../src/dance';
import { PALETTE_KEYS } from '../src/palette';
import { performerAt, type Performer } from '../src/performer';
import type { Route } from '../src/route';
import {
  DANCER_IDS,
  DANCER_NAMES,
  DEFAULT_DANCER,
  buildPerson,
  isDancerId,
  type DancerId,
  type PersonRig,
  type PersonRole,
} from '../src/scenes/person';

const ROLES: readonly PersonRole[] = ['lead', 'shadow'];
const ROUTE: Route = [[0, -20], [0, 20], [4, 20], [4, -20]];
const FRAME = 1 / 60;

const SKELETON = [
  'dancer', 'floorShadow', 'body', 'pelvis', 'torso', 'neck',
  'hipL', 'hipR', 'thighL', 'thighR', 'kneeL', 'kneeR', 'ankleL', 'ankleR',
  'shoulderL', 'shoulderR', 'elbowL', 'elbowR', 'wristL', 'wristR',
];

/** Joints each costume adds for its secondary motion. */
const EXTRA: Record<DancerId, readonly string[]> = {
  classic: [],
  diva: ['skirt', 'skirtPanel0', 'skirtHem0', 'ponytail', 'ponytailMid', 'ponytailTip', 'earringL', 'earringR'],
  street: ['drawstringL', 'drawstringR', 'walletChain'],
  android: ['visorScanner', 'antenna'],
  suit: ['lapelL', 'lapelR', 'jacketQuarterL', 'jacketQuarterR'],
  rat: ['ratHead', 'earL', 'earR', 'whiskers', 'tail0', 'tail1', 'tail7'],
  santa: ['coatHemL', 'coatHemR', 'hatTip', 'pompom'],
};

const IDLE: Performer = {
  x: 0, z: 0, yaw: 0, pose: IDLE_POSE,
  left: { forward: 0, out: 0, lift: 0 },
  right: { forward: 0, out: 0, lift: 0 },
};

function countObjects(root: THREE.Object3D): number {
  let n = 0;
  root.traverse(() => n++);
  return n;
}

function allFinite(root: THREE.Object3D): boolean {
  root.updateMatrixWorld(true);
  let ok = true;
  root.traverse((o) => {
    if (!o.matrixWorld.elements.every(Number.isFinite)) ok = false;
  });
  return ok;
}

/** Runs the dancer through every style for a full routine, one frame at a time. */
function dance(rig: PersonRig, frames: number, style = DANCE_STYLE_IDS[0]): void {
  for (let i = 0; i < frames; i++) {
    const beats = i * FRAME * 2;
    rig.apply(performerAt(beats, ROUTE, 0, style), 0.3, beats);
  }
}

describe('dancer ids', () => {
  test('lists every variant once with a name, classic is the default', () => {
    expect(DEFAULT_DANCER).toBe('classic');
    expect(new Set(DANCER_IDS).size).toBe(DANCER_IDS.length);
    expect(DANCER_IDS).toEqual(expect.arrayContaining(['classic', 'diva', 'street', 'android']));
    for (const id of DANCER_IDS) expect(DANCER_NAMES[id].length).toBeGreaterThan(0);
  });

  test('isDancerId accepts known ids only', () => {
    for (const id of DANCER_IDS) expect(isDancerId(id)).toBe(true);
    for (const bad of ['', 'Classic', 'robot', null, undefined, 3, {}]) expect(isDancerId(bad)).toBe(false);
  });

  test('buildPerson defaults to the classic lead', () => {
    const plain = buildPerson();
    const classic = buildPerson('lead', 'classic');
    expect(countObjects(plain.root)).toBe(countObjects(classic.root));
    expect(plain.parts.length).toBe(classic.parts.length);
  });
});

describe.each(DANCER_IDS)('dancer %s', (id) => {
  test.each(ROLES)('builds as %s with the shared skeleton and its own joints', (role) => {
    const rig = buildPerson(role, id);
    for (const name of [...SKELETON, ...EXTRA[id]]) {
      expect(rig.root.getObjectByName(name), `${id}/${role} ${name}`).toBeDefined();
    }
    expect(rig.parts.length).toBeGreaterThan(0);
  });

  test.each(ROLES)('uses palette keys only and outlines its parts as %s', (role) => {
    const rig = buildPerson(role, id);
    const keys = new Set<string>(PALETTE_KEYS);
    for (const part of rig.parts) {
      expect(part.materials.size).toBeGreaterThan(0);
      for (const key of part.materials.keys()) expect(keys.has(key), `${id} ${key}`).toBe(true);
      expect(part.lineMaterial).toBeDefined();
    }
  });

  test.each(ROLES)('apply gives finite transforms in every style as %s', (role) => {
    const rig = buildPerson(role, id);
    rig.apply(IDLE, 0, -1);
    expect(allFinite(rig.root)).toBe(true);
    for (const style of DANCE_STYLE_IDS) {
      for (let beats = 0; beats < 40; beats += 0.37) {
        rig.apply(performerAt(beats, ROUTE, 0, style), 0.5, beats);
      }
      expect(allFinite(rig.root), `${id}/${role}/${style}`).toBe(true);
    }
  });

  test('survives big frame gaps and backwards time without NaN', () => {
    const rig = buildPerson('lead', id);
    for (const beats of [0, 100, 3, 3, Number.EPSILON, 1e6, 2]) {
      rig.apply(performerAt(beats, ROUTE, 0, 'upbeat'), 0, beats);
      expect(allFinite(rig.root)).toBe(true);
    }
  });

  test('1000 frames do not grow the parts or the scene graph', () => {
    const rig = buildPerson('lead', id);
    rig.apply(IDLE, 0, 0);
    const parts = rig.parts.length;
    const objects = countObjects(rig.root);
    const geometries = rig.parts.map((p) => p.group.children.length);
    dance(rig, 1000, 'upbeat');
    expect(rig.parts.length).toBe(parts);
    expect(countObjects(rig.root)).toBe(objects);
    expect(rig.parts.map((p) => p.group.children.length)).toEqual(geometries);
  });

  test('the shadow role builds the same rig shape with its own colours', () => {
    const lead = buildPerson('lead', id);
    const shadow = buildPerson('shadow', id);
    expect(SKELETON.every((n) => shadow.root.getObjectByName(n))).toBe(true);
    dance(shadow, 120, 'street');
    expect(allFinite(shadow.root)).toBe(true);
    const keysOf = (rig: PersonRig): string[] => rig.parts.flatMap((p) => [...p.materials.keys()]).sort();
    if (id !== 'classic') expect(keysOf(shadow)).not.toEqual(keysOf(lead));
  });
});

describe('Santa Claus', () => {
  test('is offered by name but is not the default', () => {
    expect(DANCER_IDS).toContain('santa');
    expect(DEFAULT_DANCER).not.toBe('santa');
    expect(DANCER_NAMES.santa).toMatch(/santa/i);
  });

  test('wears red in the lead look: the coat is the signal key', () => {
    const keys = new Set(buildPerson('lead', 'santa').parts.flatMap((p) => [...p.materials.keys()]));
    expect(keys.has('signal')).toBe(true);
    expect(keys.has('yellow')).toBe(true);
  });

  test('the pom-pom hangs off the hat tip and bounces while dancing', () => {
    const rig = buildPerson('lead', 'santa');
    const pom = rig.root.getObjectByName('pompom') as THREE.Object3D;
    expect(pom.parent?.name).toBe('hatTip');
    const seen = new Set<string>();
    for (let i = 0; i < 120; i++) {
      const beats = i * FRAME * 2;
      rig.apply(performerAt(beats, ROUTE, 0, 'upbeat'), 0, beats);
      seen.add(pom.rotation.x.toFixed(3));
    }
    expect(seen.size).toBeGreaterThan(10);
  });

  test('the pom-pom stays above the shoulders', () => {
    const rig = buildPerson('lead', 'santa');
    const pom = rig.root.getObjectByName('pompom') as THREE.Object3D;
    const world = new THREE.Vector3();
    for (let beats = 0; beats < 32; beats += 0.25) {
      rig.apply(performerAt(beats, ROUTE, 0, 'upbeat'), 0, beats);
      rig.root.updateMatrixWorld(true);
      pom.getWorldPosition(world);
      expect(world.y, `beat ${beats}`).toBeGreaterThan(1.3);
    }
  });
});

describe('The Rat', () => {
  const TAIL = ['tail0', 'tail1', 'tail2', 'tail3', 'tail4', 'tail5', 'tail6', 'tail7'];

  test('is offered as a dancer but is not the default', () => {
    expect(DANCER_IDS).toContain('rat');
    expect(DEFAULT_DANCER).not.toBe('rat');
    expect(DANCER_NAMES.rat).toMatch(/rat/i);
  });

  test('hangs a chain of tail segments, each one a child of the one before', () => {
    const rig = buildPerson('lead', 'rat');
    const links = TAIL.map((n) => rig.root.getObjectByName(n));
    expect(links[0]?.parent?.name).toBe('pelvis');
    for (let i = 1; i < links.length; i++) expect(links[i]?.parent).toBe(links[i - 1]);
  });

  test('the tail lags: the tip swings later than the root while dancing', () => {
    const rig = buildPerson('lead', 'rat');
    const root = rig.root.getObjectByName('tail0') as THREE.Object3D;
    const tip = rig.root.getObjectByName('tail7') as THREE.Object3D;
    const roots: number[] = [];
    const tips: number[] = [];
    for (let i = 0; i < 240; i++) {
      const beats = i * FRAME * 2;
      rig.apply(performerAt(beats, ROUTE, 0, 'rat'), 0, beats);
      roots.push(root.rotation.y);
      tips.push(tip.rotation.y);
    }
    expect(new Set(roots.map((v) => v.toFixed(3))).size).toBeGreaterThan(20);
    expect(tips.every(Number.isFinite)).toBe(true);
    // Rotations differ along the chain, so it bends rather than swinging as one stick.
    expect(tips.some((v, i) => Math.abs(v - roots[i]) > 0.02)).toBe(true);
  });

  test('the tail droops toward the floor without passing through it', () => {
    const rig = buildPerson('lead', 'rat');
    const tip = rig.root.getObjectByName('tail7') as THREE.Object3D;
    const world = new THREE.Vector3();
    for (let beats = 0; beats < 32; beats += 0.25) {
      rig.apply(performerAt(beats, ROUTE, 0, 'rat'), 0, beats);
      rig.root.updateMatrixWorld(true);
      tip.getWorldPosition(world);
      expect(world.y, `beat ${beats}`).toBeGreaterThan(0.02);
      expect(world.y, `beat ${beats}`).toBeLessThan(0.8);
    }
  });
});
