"""Real-GPU before/after sheets for the lighting and the Comic Print look, every scene.

Usage: python qa/cine.py <app url> <tag> [post json] [looks]
  post json  merged into settings.post for every shot (e.g. '{"comic": 1}')
  looks      comma list of: colour, noir, vertigo, mini, red, ink, square  (default colour,noir,vertigo,mini)
Each shot pauses the clock at the same wall time and sets the same manual mix, so two runs line up.
Writes PNGs and one contact sheet per look into qa/out/<tag>/. QA_VIEWPORT=1920x1080 sets the window.
"""
import asyncio, json, os, sys, time
from pathlib import Path
sys.stdout.reconfigure(encoding='utf-8')
import cv2
import numpy as np
from playwright.async_api import async_playwright

URL, TAG = sys.argv[1], sys.argv[2]
POST = json.loads(sys.argv[3]) if len(sys.argv) > 3 and sys.argv[3] else {}
LOOKS = sys.argv[4].split(',') if len(sys.argv) > 4 else ['colour', 'noir', 'vertigo', 'mini']
OUT = Path(__file__).parent / 'out' / TAG
OUT.mkdir(parents=True, exist_ok=True)
ARGS = ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu', '--autoplay-policy=no-user-gesture-required',
        '--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding']
SCENES = ['station', 'corridor', 'street', 'rooftop', 'alley', 'cybercity', 'market']
KEY = 'dollyzoom.settings.v2'
METRO, INK, NOIR, NOIR_RED = 0, 2, 3, 4
MIX = '0.45'
VW, VH = (int(v) for v in os.environ.get('QA_VIEWPORT', '1500x900').split('x'))


def look_settings(look, scene):
    base = {'scene': scene, 'director': 'off', 'paletteEvery': 0, 'post': POST}
    if look == 'colour':
        return {**base, 'palette': METRO, 'motion': 'swing'}
    if look == 'ink':
        return {**base, 'palette': INK, 'motion': 'swing'}
    if look == 'noir':
        return {**base, 'palette': NOIR, 'motion': 'swing'}
    if look == 'red':
        return {**base, 'palette': NOIR_RED, 'motion': 'swing'}
    if look == 'vertigo':
        return {**base, 'palette': METRO, 'motion': 'vertigo'}
    if look == 'mini':
        return {**base, 'palette': METRO, 'motion': 'swing', 'tiltShift': {scene: 1}, 'highAngle': {scene: True}}
    if look == 'square':
        return {**base, 'palette': NOIR, 'motion': 'vertigo', 'aspect': '1:1'}
    raise SystemExit(f'unknown look {look}')


def sheet(files, out, cols=4):
    imgs = [cv2.imread(str(f)) for f in files]
    h = 330
    imgs = [cv2.resize(i, (int(i.shape[1] * h / i.shape[0]), h)) for i in imgs]
    w = max(i.shape[1] for i in imgs)
    rows = []
    for r in range(0, len(imgs), cols):
        row = [cv2.copyMakeBorder(i, 4, 4, 4, 4 + w - i.shape[1], cv2.BORDER_CONSTANT, value=(30, 30, 30)) for i in imgs[r:r + cols]]
        while len(row) < cols:
            row.append(np.full_like(row[0], 30))
        rows.append(np.hstack(row))
    cv2.imwrite(str(out), np.vstack(rows))


async def shot(b, settings, name):
    ctx = await b.new_context(viewport={'width': VW, 'height': VH})
    await ctx.add_init_script(f"localStorage.setItem({json.dumps(KEY)}, {json.dumps(json.dumps(settings))});")
    pg = await ctx.new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    await pg.goto(URL)
    await pg.wait_for_timeout(1600)
    await pg.locator('#canvas').click(position={'x': 5, 'y': 5})
    paused = False
    for _ in range(4):
        await pg.keyboard.press('Space')
        await pg.wait_for_timeout(150)
        paused = await pg.evaluate("""(mix) => {
          const m = document.getElementById('manual');
          m.value = mix; m.dispatchEvent(new Event('input', { bubbles: true }));
          return !document.getElementById('manualWrap').classList.contains('hidden');
        }""", MIX)
        if paused:
            break
    if not paused:
        errs.append('clock did not pause')
    await pg.wait_for_timeout(700)
    f = OUT / f'{name}.png'
    await pg.locator('#canvas').screenshot(path=str(f))
    t0 = time.perf_counter()
    fps = await pg.evaluate("""() => new Promise((res) => {
      let n = 0; const t = performance.now();
      const tick = () => { n++; if (n < 90) requestAnimationFrame(tick); else res(n * 1000 / (performance.now() - t)); };
      requestAnimationFrame(tick);
    })""")
    _ = time.perf_counter() - t0
    await ctx.close()
    if errs:
        print(name, 'ERRORS', errs[:3])
    return f, fps


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(channel='chrome', headless=False, args=ARGS)
        for look in LOOKS:
            files = []
            for sc in SCENES:
                f, fps = await shot(b, look_settings(look, sc), f'{look}-{sc}')
                files.append(f)
                print(look, sc, f'{fps:.0f} fps')
            sheet(files, OUT / f'sheet-{look}.png')
        await b.close()


asyncio.run(main())
