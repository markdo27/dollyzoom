import * as THREE from 'three';
import { bakeIrisTexture, bakeSkinTexture, paintEye } from './eyePainter';
import { fade, score } from './score';
import { portalFragment } from './portal';
import type { createLink } from './link';
import type { Patch } from './patch';

export interface PerformanceFrame {
  beat: number;
  cut: number;
  punch: number;
  routes: Patch['routes'];
  memory: number;
  aspect: number;
  link: ReturnType<typeof createLink>;
}
export function createStage(scene: THREE.Scene) {
  const group = new THREE.Group();
  scene.add(group);
  const assets = { iris: bakeIrisTexture(71), skin: bakeSkinTexture(256, 160) };
  const plane = new THREE.PlaneGeometry(1, 1);
  const gateEye = Object.assign(document.createElement('canvas'), { width: 384, height: 216 });
  const gateCtx = gateEye.getContext('2d')!;
  const positions = ['centre', 'left', 'right'] as const;
  const signs = [0, -5.2, 5.2].map((x, i) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 512, height: 256 });
    const ctx = canvas.getContext('2d')!;
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ map, toneMapped: false }));
    mesh.position.set(x, 5.5, -42);
    mesh.scale.set(4.96, 2.48, 1);
    group.add(mesh);
    const gyroid = new THREE.Mesh(
      plane,
      new THREE.ShaderMaterial({
        uniforms: {
          beat: { value: 0 },
          amount: { value: 1 },
          lid: { value: 0 },
          memory: { value: 0 },
          live: { value: 0 },
          source: { value: map },
        },
        vertexShader:
          'varying vec2 coord; void main(){coord=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader: portalFragment,
      }),
    );
    gyroid.position.copy(mesh.position);
    gyroid.scale.copy(mesh.scale);
    gyroid.visible = false;
    group.add(gyroid);
    return { mesh, ctx, map, i, gyroid };
  });
  // Allocate at the stream's fixed size even when the first pass is the local shader.
  const source = new THREE.CanvasTexture(
    Object.assign(document.createElement('canvas'), { width: 384, height: 216 }),
  );
  source.colorSpace = THREE.SRGBColorSpace;
  const uniforms = {
    beat: { value: 0 },
    memory: { value: 0 },
    amount: { value: 0 },
    lid: { value: 0 },
    live: { value: 0 },
    source: { value: source },
  };
  const portal = new THREE.Mesh(
    plane,
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      vertexShader: 'varying vec2 coord; void main(){coord=uv;gl_Position=vec4(position.xy*2.,0.,1.);}',
      fragmentShader: portalFragment,
    }),
  );
  portal.frustumCulled = false;
  portal.renderOrder = 10000;
  group.add(portal);
  let painted = -Infinity;
  const target = new THREE.Vector3();
  return {
    update(camera: THREE.PerspectiveCamera, lead: { x: number; z: number } | null, frame: PerformanceFrame) {
      const { beat, cut, memory, aspect, link, routes, punch } = frame;
      const cue = score(beat, cut);
      const { b, blink, reverse, title, overhead } = cue;
      const amount = routes.portal ? cue.portal : 0;
      const approach = routes.portal ? cue.approach : 0;
      const x = lead?.x ?? -3.2,
        z = lead?.z ?? -9;
      const wide = fade(9, 20, b) * (1 - fade(58, 64, b));
      const distance = (5 + wide * 7) / Math.min(1, aspect);
      camera.aspect = aspect;
      camera.near = 0.05;
      camera.far = 300;
      const zoom = beat >= punch ? 1 - fade(0, 1.25, beat - punch) : 0;
      camera.fov = 39 + wide * 12 - 10 * zoom;
      camera.updateProjectionMatrix();
      camera.position.set(
        x * (1 - wide) + Math.sin((b * Math.PI) / 8) * 1.4,
        1.55 + 1.5 * wide,
        z + distance,
      );
      target.set(x * (1 - wide * 0.7), 1.1 + wide * 2.5, z - 5 * wide);
      // First frame all three signs, then push through the centre iris.
      const streetToSigns = fade(28, 36, b) * (1 - fade(54, 56, b));
      const focus = 1 - (1 - approach) * (1 - reverse);
      const gap = 17 / Math.min(1, aspect);
      camera.position.lerp(new THREE.Vector3(0, 4.1, -42 + gap), streetToSigns);
      target.lerp(new THREE.Vector3(0, 5.5, -42), streetToSigns);
      const push = 1 - Math.pow(1 - approach, 2);
      camera.position.lerp(new THREE.Vector3(0, 5.5, -41.88), push);
      target.lerp(new THREE.Vector3(0, 5.5, -42), push);
      const high = Math.max(overhead, reverse);
      camera.position.lerp(new THREE.Vector3(0, 6 + 12 * overhead, Math.min(z - 3, -41.75)), high);
      target.lerp(new THREE.Vector3(x, 1, z), high);
      camera.lookAt(target);
      portal.visible = amount > 0 || blink > 0;
      uniforms.lid.value = blink;
      uniforms.amount.value = amount;
      uniforms.beat.value = b;
      uniforms.memory.value = memory;
      const eyePortal = routes.portal === 'eye';
      uniforms.live.value = Number(eyePortal || link.decayLive);
      if (amount > 0 && uniforms.live.value) {
        if (eyePortal && !link.eyeLive) {
          gateCtx.setTransform(2.75, 0, 0, 2.75, -160, -125);
          paintEye(gateCtx, assets, {
            width: 256,
            height: 160,
            offsetX: 0,
            isRight: false,
            gazeX: Math.sin(b) * 0.4,
            gazeY: 0,
            wide: 1,
            closure: blink,
            pupilScale: 1.25,
            nowSec: b * 0.45,
          });
        }
        source.image = eyePortal ? (link.eyeLive ? link.eyeAt(beat - memory) : gateEye) : link.decayAt(beat);
        source.needsUpdate = true;
      }
      const t = performance.now();
      if (t - painted < 50 && !focus && !blink) return;
      painted = t;
      for (const { mesh, ctx, map, i, gyroid } of signs) {
        const feed = routes[positions[i]];
        const delayed = b - i * memory;
        const on = !!feed && delayed >= 12 && b < 63.95;
        gyroid.visible = on && feed === 'decay' && !link.decayLive && delayed >= 16;
        gyroid.material.uniforms.beat.value = delayed;
        gyroid.material.uniforms.memory.value = memory;
        mesh.visible = on && !gyroid.visible;
        if (!mesh.visible) continue;
        ctx.fillStyle = '#0a0909';
        ctx.fillRect(0, 0, 512, 256);
        if (delayed >= 16) {
          if (feed === 'decay') ctx.drawImage(link.decayAt(beat - i * memory), 0, 0, 512, 256);
          else if (link.eyeLive) ctx.drawImage(link.eyeAt(beat - i * memory), 0, 0, 512, 256);
          else {
            ctx.save();
            ctx.setTransform(3.25, 0, 0, 3.25, -160, -147);
            const lid = Math.max(blink, 1 - fade(0.04, 0.42, Math.abs(((delayed + 4) % 8) - 4)));
            paintEye(ctx, assets, {
              width: 256,
              height: 160,
              offsetX: 0,
              isRight: i === 1,
              gazeX: Math.sin(delayed * 0.65) * 0.62 * (1 - fade(30, 44, b)),
              gazeY: 0.15,
              wide: fade(30, 44, b),
              closure: lid,
              pupilScale: 1 + approach * 0.55,
              nowSec: delayed * 0.45,
            });
            ctx.restore();
          }
          ctx.fillStyle = 'rgba(0,0,0,.28)';
          for (let y = 0; y < 256; y += 4) ctx.fillRect(0, y, 512, 1);
        }
        const alpha = delayed < 16 ? 1 : title;
        if (alpha > 0) {
          ctx.fillStyle = 'rgba(12,0,0,' + alpha * 0.76 + ')';
          ctx.fillRect(0, 88, 512, 80);
          ctx.fillStyle = 'rgba(255,245,231,' + alpha + ')';
          ctx.textAlign = 'center';
          ctx.font = 'bold 64px Arial';
          ctx.fillText(
            delayed < 16 ? ['BẾN THÀNH', 'SÀI GÒN', 'ĐÊM'][i] : ['ĐANG', 'AI', 'NHÌN?'][i],
            256,
            151,
            490,
          );
        }
        if (blink) {
          ctx.fillStyle = 'rgba(0,0,0,' + blink + ')';
          ctx.fillRect(0, 0, 512, 256);
        }
        map.needsUpdate = true;
      }
    },
    dispose() {
      group.removeFromParent();
      plane.dispose();
      source.dispose();
      portal.material.dispose();
      signs.forEach((s) => {
        s.map.dispose();
        s.mesh.material.dispose();
        s.gyroid.material.dispose();
      });
    },
  };
}
