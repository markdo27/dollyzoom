"""Export the live app's scene to Blender: geometry, the dancers' motion and the camera, 1:1 with the web.

Usage: python qa/export_blender.py <app url> [scene] [dancer] [seconds] [palette-prefix] [ref frames, e.g. 1,97,193]
  defaults: street, diva, 16 s, 'Noir đỏ'
Writes qa/out/blender/<scene>-<dancer>.glb (meshes, lines, sign textures, dancer + mover animation
at 24 fps) and <scene>-<dancer>-camera.json (per frame: position, roll, off-axis frustum, near).

How: the page's own three.js module is imported again (ES modules are singletons, so it is the same
instance the app uses) and Scene.onBeforeRender is wrapped. Every frame the app renders its main
perspective pass, the wrapper records the camera and every joint of the dancers and the mover, so
the export is the exact motion the web plays, not a re-creation. The atmosphere (shader beams and
dust) is left out; Blender rebuilds haze with its own mist.
"""
import asyncio, base64, json, sys
from pathlib import Path
sys.stdout.reconfigure(encoding='utf-8')
from playwright.async_api import async_playwright

URL = sys.argv[1]
SCENE = sys.argv[2] if len(sys.argv) > 2 else 'street'
DANCER = sys.argv[3] if len(sys.argv) > 3 else 'diva'
SECS = float(sys.argv[4]) if len(sys.argv) > 4 else 16
PALETTE = sys.argv[5] if len(sys.argv) > 5 else 'Noir đỏ'
# Film frames (1-based, as in Blender) to also capture from the web for side-by-side checks.
REFS = [int(x) for x in sys.argv[6].split(',')] if len(sys.argv) > 6 else []
FPS = 24
KEY = 'dollyzoom.settings.v2'
OUT = Path(__file__).parent / 'out' / 'blender'
ARGS = ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu', '--autoplay-policy=no-user-gesture-required',
        '--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding']

# Virtual film clock: every real animation frame advances the page's rAF time by exactly one film
# frame, so the beat clock (driven by rAF time while music is off) moves 1/24 s per rendered frame
# however slow the machine is. Callbacks inside one real frame share the same time.
VCLOCK = """(() => {
  const step = 1000 / %d;
  const raf = window.requestAnimationFrame.bind(window);
  let v = 0, lastReal = -1;
  window.__vnow = 0;
  window.__vframe = 0;
  window.requestAnimationFrame = (cb) => raf((real) => {
    // __vhold freezes the clock (the app keeps redrawing the same instant) while a reference is shot.
    if (real !== lastReal && !window.__vhold) { lastReal = real; v += step; window.__vnow = v; window.__vframe++; }
    cb(v);
  });
})();"""

HOOK = r"""async () => {
  const url = performance.getEntriesByType('resource').map((e) => e.name).find((n) => /\/deps\/three\.js/.test(n));
  if (!url) throw new Error('three.js module not found among loaded resources');
  const THREE = await import(url);
  window.__THREE = THREE;
  // WebGLRenderer.render is an instance property, so hook the scene callback the renderer calls instead.
  const proto = THREE.Scene.prototype;
  if (proto.__dzWrapped) return url;
  const orig = proto.onBeforeRender;
  proto.__dzWrapped = true;
  proto.onBeforeRender = function (renderer, scene, camera, target) {
    if (camera && camera.isPerspectiveCamera && scene && scene.children.length > 3) {
      window.__cap = { scene, camera };
      if (window.__rec) window.__rec(scene, camera);
    }
    return orig.call(this, renderer, scene, camera, target);
  };
  return url;
}"""

RECORD = r"""async ({ secs, fps, refs }) => {
  const THREE = window.__THREE;
  const { scene } = window.__cap;
  const hasShader = (o) => { let s = false; o.traverse((c) => { if (c.material && c.material.isShaderMaterial) s = true; }); return s; };
  const isDancer = (o) => !!o.getObjectByName('ponytail') || !!o.getObjectByName('pelvis') || !!o.getObjectByName('torso');
  const roots = scene.children.filter((o) => !hasShader(o));
  const dancers = roots.filter(isDancer);
  // The mover is the second built solid when the scene has one: the only non-dancer root that moves.
  const solids = roots.filter((o) => !isDancer(o));
  const tracked = [];
  for (const d of dancers) d.traverse((o) => { if (!o.isMesh && !o.isLineSegments && !o.isLine) tracked.push(o); });
  for (const s of solids) tracked.push(s);
  const visibleChain = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
  const samples = [];
  const cams = [];
  window.__recDone = new Promise((done) => {
    let t0 = null;
    let last = null;
    window.__rec = (sc, cam) => {
      const now = window.__vnow;
      if (now === last) return;
      last = now;
      if (t0 === null) t0 = now;
      const t = (now - t0) / 1000;
      const m = cam.projectionMatrix.elements;
      cams.push({ t, p: cam.position.toArray(), q: cam.quaternion.toArray(), m0: m[0], m5: m[5], m8: m[8], m9: m[9], near: cam.near, far: cam.far });
      samples.push({ t, v: tracked.map((o) => [...o.position.toArray(), ...o.quaternion.toArray(), ...o.scale.toArray(), visibleChain(o) ? 1 : 0]) });
      // Hold the clock on a reference frame (1-based film frame) until Python has shot the canvas.
      if (refs.includes(samples.length)) { window.__vhold = true; window.__heldAt = samples.length; }
      if (t >= secs) { window.__rec = null; done(); }
    };
  });
  window.__dzFinish = async () => {
  await window.__recDone;
  // Resample to the film rate, interpolating between the two recorded frames around each film frame
  // (quaternions by normalised lerp, sign-aligned) so a slow browser frame rate does not stutter.
  const n = Math.floor(secs * fps) + 1;
  const lerp = (a, b, u) => a + (b - a) * u;
  const mixQuat = (out, a, b, ai, bi, u) => {
    const d = a[ai] * b[bi] + a[ai + 1] * b[bi + 1] + a[ai + 2] * b[bi + 2] + a[ai + 3] * b[bi + 3];
    const sgn = d < 0 ? -1 : 1;
    const q = [0, 1, 2, 3].map((j) => lerp(a[ai + j], sgn * b[bi + j], u));
    const len = Math.hypot(...q) || 1;
    for (let j = 0; j < 4; j++) out[ai + j] = q[j] / len;
  };
  const bracket = (arr, t) => {
    let i = 0;
    while (i < arr.length - 2 && arr[i + 1].t < t) i++;
    const a = arr[i], b = arr[i + 1] || a;
    const u = b.t > a.t ? Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))) : 0;
    return [a, b, u];
  };
  const times = [];
  const frames = [];
  const camFrames = [];
  for (let i = 0; i < n; i++) {
    const t = i / fps;
    times.push(t);
    const [a, b, u] = bracket(samples, t);
    frames.push({ t, v: a.v.map((va, k) => {
      const vb = b.v[k];
      const out = va.map((x, j) => lerp(x, vb[j], u));
      mixQuat(out, va, vb, 3, 3, u);
      out[10] = u < 0.5 ? va[10] : vb[10];
      return out;
    }) });
    const [ca, cb, cu] = bracket(cams, t);
    const q = [...ca.q];
    mixQuat(q, ca.q, cb.q, 0, 0, cu);
    const cf = { t, q, p: ca.p.map((x, j) => lerp(x, cb.p[j], cu)) };
    for (const key of ['m0', 'm5', 'm8', 'm9', 'near', 'far']) cf[key] = lerp(ca[key], cb[key], cu);
    camFrames.push(cf);
  }
  // Unique names so Blender maps each track to one node.
  tracked.forEach((o, i) => { o.name = `dz${i}_${o.name || o.type}`; });
  const tracks = [];
  tracked.forEach((o, k) => {
    const pos = [], quat = [], scl = [];
    let moves = false;
    const first = frames[0].v[k];
    for (const f of frames) {
      const v = f.v[k];
      const vis = v[10] ? 1 : 1e-4;
      pos.push(v[0], v[1], v[2]); quat.push(v[3], v[4], v[5], v[6]); scl.push(v[7] * vis, v[8] * vis, v[9] * vis);
      for (let j = 0; j < 11; j++) if (Math.abs(v[j] - first[j]) > 1e-6) moves = true;
    }
    if (!moves) return;
    tracks.push(new THREE.VectorKeyframeTrack(`${o.name}.position`, times, pos));
    tracks.push(new THREE.QuaternionKeyframeTrack(`${o.name}.quaternion`, times, quat));
    tracks.push(new THREE.VectorKeyframeTrack(`${o.name}.scale`, times, scl));
  });
  const clip = new THREE.AnimationClip('dance', times[times.length - 1], tracks);
  // Pose the export at frame 0 and show everything; the scale track hides what was hidden.
  // Anything hidden for the whole take (the solo dancer's unused partner) stays hidden and is skipped.
  const everSeen = tracked.map((o, k) => frames.some((f) => f.v[k][10]));
  tracked.forEach((o, k) => { const v = frames[0].v[k]; o.position.fromArray(v, 0); o.quaternion.fromArray(v, 3); o.scale.fromArray(v, 7); o.visible = everSeen[k]; });
  // The exporter binds animation tracks inside its first input only, so hand it one wrapper that
  // lists every root without re-parenting them (the live scene stays intact).
  const wrap = new THREE.Group();
  wrap.name = 'DollySwing';
  wrap.children = roots;
  const { GLTFExporter } = await import('/node_modules/three/examples/jsm/exporters/GLTFExporter.js');
  const glb = await new Promise((ok, bad) => new GLTFExporter().parse(wrap, ok, bad, { binary: true, animations: [clip], onlyVisible: true }));
  const bytes = new Uint8Array(glb);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  const pal = [...document.querySelectorAll('#palette option')].find((o) => o.selected)?.text;
  return { glb: btoa(bin), cam: camFrames, fps, tracked: tracked.length, tracks: tracks.length, recorded: samples.length, dancers: dancers.length, roots: roots.length, palette: pal };
  };
}"""


async def main():
    OUT.mkdir(parents=True, exist_ok=True)
    async with async_playwright() as p:
        b = await p.chromium.launch(channel='chrome', headless=False, args=ARGS)
        pg = await b.new_page(viewport={'width': 1600, 'height': 900})
        await pg.add_init_script(VCLOCK % FPS)
        errors = []
        pg.on('pageerror', lambda e: errors.append(str(e)))
        await pg.goto(URL)
        await pg.evaluate('localStorage.clear()')
        await pg.reload()
        await pg.wait_for_timeout(1000)
        names = await pg.evaluate("[...document.querySelectorAll('#palette option')].map(o => [o.value, o.text])")
        pal = next((int(v) for v, n in names if n.startswith(PALETTE)), None)
        if pal is None:
            raise SystemExit(f'palette {PALETTE!r} not in {names}')
        settings = {'scene': SCENE, 'dancer': DANCER, 'palette': pal, 'quality': 'high', 'shots': False,
                    'stopMotion': False, 'tiltShift': {SCENE: 0}, 'paletteEvery': 0}
        await pg.evaluate('([k, v]) => localStorage.setItem(k, v)', [KEY, json.dumps(settings)])
        await pg.reload()
        await pg.wait_for_timeout(1500)
        await pg.evaluate(HOOK)
        await pg.wait_for_function('!!window.__cap', timeout=10000)
        await pg.evaluate(RECORD, {'secs': SECS, 'fps': FPS, 'refs': REFS})
        for k in sorted(REFS):
            # The clock is frozen on film frame k; the app keeps redrawing that instant meanwhile.
            await pg.wait_for_function(f'window.__heldAt === {k}', timeout=300000)
            await pg.wait_for_timeout(400)
            await pg.locator('canvas').first.screenshot(path=str(OUT / f'{SCENE}-{DANCER}-web-f{k:03d}.png'))
            await pg.evaluate('window.__heldAt = null; window.__vhold = false')
        r = await pg.evaluate('window.__dzFinish()')
        await pg.screenshot(path=str(OUT / f'{SCENE}-{DANCER}-web.png'))
        await b.close()
    glb = OUT / f'{SCENE}-{DANCER}.glb'
    glb.write_bytes(base64.b64decode(r.pop('glb')))
    cam = {'fps': FPS, 'aspect': 16 / 9, 'frames': r.pop('cam')}
    (OUT / f'{SCENE}-{DANCER}-camera.json').write_text(json.dumps(cam), encoding='utf-8')
    print(json.dumps(r), glb, glb.stat().st_size)
    if errors:
        print('page errors:', errors)


if __name__ == '__main__':
    asyncio.run(main())
