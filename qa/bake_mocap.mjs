// Retargets Mixamo FBX dance clips onto the Dolly Swing shared rig and bakes per-frame joint data.
// Usage: node bake.mjs <in-dir> <out-dir>. Raw FBX stays private; only the baked JSON ships.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, basename } from 'node:path';
import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';

// Mirrors src/scenes/dancers/rig.ts and src/performer.ts (kept in sync by the runtime self-check).
const ANKLE_Y = 0.08, THIGH = 0.41, SHIN = 0.39, LEG = THIGH + SHIN, HIP_HALF = 0.115;
const SHOULDER = [0.32, 0.56, -0.01], UPPER_ARM = 0.3, FOREARM = 0.25, NECK_Y = 0.6;
const FPS = 30;
export const JOINTS = ['pelvis', 'torso', 'neck', 'thighL', 'kneeL', 'ankleL', 'shoulderL', 'elbowL', 'wristL',
  'thighR', 'kneeR', 'ankleR', 'shoulderR', 'elbowR', 'wristR'];

function joint(parent, name, x = 0, y = 0, z = 0) {
  const g = new THREE.Group(); g.name = name; g.position.set(x, y, z); parent.add(g); return g;
}
function targetRig() {
  const root = new THREE.Group();
  const pelvis = joint(root, 'pelvis', 0, ANKLE_Y + LEG, 0);
  const torso = joint(pelvis, 'torso');
  const j = { pelvis, torso, neck: joint(torso, 'neck', 0, NECK_Y, 0) };
  for (const [side, t] of [[1, 'L'], [-1, 'R']]) {
    const hip = joint(pelvis, `hip${t}`, side * HIP_HALF, 0, 0);
    j[`thigh${t}`] = joint(hip, `thigh${t}`);
    j[`knee${t}`] = joint(j[`thigh${t}`], `knee${t}`, 0, -THIGH, 0);
    j[`ankle${t}`] = joint(j[`knee${t}`], `ankle${t}`, 0, -SHIN, 0);
    j[`shoulder${t}`] = joint(torso, `shoulder${t}`, side * SHOULDER[0], SHOULDER[1], SHOULDER[2]);
    j[`elbow${t}`] = joint(j[`shoulder${t}`], `elbow${t}`, 0, -UPPER_ARM, 0);
    j[`wrist${t}`] = joint(j[`elbow${t}`], `wrist${t}`, 0, -FOREARM, 0);
  }
  return { root, j };
}

const DOWN = new THREE.Vector3(0, -1, 0);
const wp = (o) => o.getWorldPosition(new THREE.Vector3());
const wq = (o) => o.getWorldQuaternion(new THREE.Quaternion());

export function bakeClip(buffer) {
  const src = new FBXLoader().parse(buffer, '');
  if (!src.animations.length) throw new Error('no animation');
  const clip = src.animations[0];
  const bone = (n) => { const b = src.getObjectByName(`mixamorig${n}`); if (!b) throw new Error(`missing ${n}`); return b; };
  src.updateMatrixWorld(true);
  const { root, j } = targetRig();
  root.updateMatrixWorld(true);
  const maps = [];
  const map = (t, n, bind = new THREE.Quaternion()) => maps.push({ t: j[t], s: bone(n), c: wq(bone(n)).invert().multiply(bind) });
  const dir = (a, b) => wp(bone(b)).sub(wp(bone(a))).normalize();
  const fromDown = (v) => new THREE.Quaternion().setFromUnitVectors(DOWN, v);
  map('pelvis', 'Hips'); map('torso', 'Spine2'); map('neck', 'Head');
  for (const [s, t] of [['Left', 'L'], ['Right', 'R']]) {
    map(`thigh${t}`, `${s}UpLeg`, fromDown(dir(`${s}UpLeg`, `${s}Leg`)));
    map(`knee${t}`, `${s}Leg`, fromDown(dir(`${s}Leg`, `${s}Foot`)));
    map(`ankle${t}`, `${s}Foot`);
    const upper = dir(`${s}Arm`, `${s}ForeArm`), lower = dir(`${s}ForeArm`, `${s}Hand`);
    map(`shoulder${t}`, `${s}Arm`, fromDown(upper));
    map(`elbow${t}`, `${s}ForeArm`, fromDown(lower));
    map(`wrist${t}`, `${s}Hand`, fromDown(lower));
  }
  const hipRest = wp(bone('Hips'));
  const footRest = Math.min(wp(bone('LeftFoot')).y, wp(bone('RightFoot')).y);
  const scale = LEG / (wp(bone('LeftLeg')).distanceTo(wp(bone('LeftUpLeg'))) + wp(bone('LeftFoot')).distanceTo(wp(bone('LeftLeg'))));
  const mixer = new THREE.AnimationMixer(src);
  mixer.clipAction(clip).play();
  const frames = Math.max(2, Math.round(clip.duration * FPS));
  const quats = [], pos = [], hands = [];
  const inv = new THREE.Quaternion(), q = new THREE.Quaternion();
  for (let f = 0; f < frames; f++) {
    mixer.setTime(f / FPS);
    src.updateMatrixWorld(true);
    const hp = wp(bone('Hips'));
    j.pelvis.position.set((hp.x - hipRest.x) * scale, ANKLE_Y + LEG + (hp.y - hipRest.y) * scale, (hp.z - hipRest.z) * scale);
    const fq = [];
    for (const m of maps) {
      q.copy(wq(m.s)).multiply(m.c);
      m.t.parent.getWorldQuaternion(inv).invert();
      m.t.quaternion.copy(inv.multiply(q));
      m.t.updateWorldMatrix(false, true);
    }
    // Ground: the lower ankle sits where the source's lower foot sits, scaled (keeps jumps, kills sinking).
    root.updateMatrixWorld(true);
    const srcLift = Math.max(0, (Math.min(wp(bone('LeftFoot')).y, wp(bone('RightFoot')).y) - footRest) * scale);
    const ankle = Math.min(wp(j.ankleL).y, wp(j.ankleR).y);
    j.pelvis.position.y += ANKLE_Y + srcLift - ankle;
    for (const n of JOINTS) fq.push(...j[n].quaternion.toArray());
    quats.push(fq);
    pos.push(j.pelvis.position.toArray());
    root.updateMatrixWorld(true);
    hands.push([...wp(j.wristL).toArray(), ...wp(j.wristR).toArray(), ...wp(j.ankleL).toArray(), ...wp(j.ankleR).toArray()]);
  }
  return { duration: clip.duration, frames, quats, pos, hands };
}

const yawOf = (qa) => { const v = new THREE.Vector3(0, 0, 1).applyQuaternion(new THREE.Quaternion(...qa)); return Math.atan2(v.x, v.z); };

if (process.argv[1] && basename(process.argv[1]) === 'bake_mocap.mjs') {
  const [inDir, outDir] = process.argv.slice(2);
  for (const file of readdirSync(inDir).filter((f) => f.endsWith('.fbx'))) {
    const buf = readFileSync(join(inDir, file));
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    try {
      const b = bakeClip(ab);
      const p0 = b.pos[0], p1 = b.pos[b.frames - 1];
      const ys = b.pos.map((p) => p[1]);
      console.log(JSON.stringify({ file, dur: +b.duration.toFixed(2), frames: b.frames,
        travel: [+(p1[0] - p0[0]).toFixed(2), +(p1[2] - p0[2]).toFixed(2)],
        yaw: [+yawOf(b.quats[0].slice(0, 4)).toFixed(2), +yawOf(b.quats[b.frames - 1].slice(0, 4)).toFixed(2)],
        pelvisY: [+Math.min(...ys).toFixed(2), +Math.max(...ys).toFixed(2)] }));
      writeFileSync(join(outDir, file.replace(/\.fbx$/, '.raw.json')), JSON.stringify(b));
    } catch (e) { console.log(JSON.stringify({ file, error: String(e) })); }
  }
}
