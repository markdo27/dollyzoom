"""Real-GPU QA for the look pass: signage per scene, post presets, dancers, tabs UI, render scale.

Usage: python qa/look.py <app url> [tag]   (build first; preview serves dist)
Writes PNGs and contact sheets into qa/out/<tag>/.
"""
import asyncio, json, sys
from pathlib import Path
sys.stdout.reconfigure(encoding='utf-8')
import cv2
import numpy as np
from playwright.async_api import async_playwright

URL = sys.argv[1]
TAG = sys.argv[2] if len(sys.argv) > 2 else 'look'
OUT = Path(__file__).parent / 'out' / TAG
OUT.mkdir(parents=True, exist_ok=True)
ARGS = ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu', '--autoplay-policy=no-user-gesture-required',
        '--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding']
SCENES = ['station', 'corridor', 'street', 'rooftop', 'alley', 'cybercity']
NOIR, METRO = 3, 0
PRESETS = ['default', 'silver', 'old-reel', 'ink', 'cyan-dream', 'neon-haze']
DANCERS = ['classic', 'diva', 'street', 'android', 'suit']
KEY = 'dollyzoom.settings.v2'


def sheet(files, out, cols=3):
    imgs = [cv2.imread(str(f)) for f in files]
    h = 300
    imgs = [cv2.resize(i, (int(i.shape[1] * h / i.shape[0]), h)) for i in imgs]
    w = max(i.shape[1] for i in imgs)
    rows = []
    for r in range(0, len(imgs), cols):
        row = [cv2.copyMakeBorder(i, 4, 4, 4, 4 + w - i.shape[1], cv2.BORDER_CONSTANT, value=(30, 30, 30)) for i in imgs[r:r + cols]]
        while len(row) < cols:
            row.append(np.full_like(row[0], 30))
        rows.append(np.hstack(row))
    cv2.imwrite(str(out), np.vstack(rows))


async def shot(b, settings, name, wait=2200, size=(1400, 900), full=False, tab=None, preset=None):
    ctx = await b.new_context(viewport={'width': size[0], 'height': size[1]})
    await ctx.add_init_script(f"localStorage.setItem({json.dumps(KEY)}, {json.dumps(json.dumps(settings))});"
                              + (f"localStorage.setItem('dollyzoom.tab', {json.dumps(tab)});" if tab else ''))
    pg = await ctx.new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    await pg.goto(URL)
    if preset:
        await pg.select_option('.post-presets select', preset)
    await pg.wait_for_timeout(wait)
    f = OUT / f'{name}.png'
    if full:
        await pg.screenshot(path=str(f))
    else:
        await pg.locator('#canvas').screenshot(path=str(f))
    info = await pg.evaluate("() => ({beat: window.__dzBeat, q: document.getElementById('qualityInfo')?.textContent})")
    await ctx.close()
    if errs:
        print(name, 'ERRORS', errs[:3])
    return f, info


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(channel='chrome', headless=False, args=ARGS)
        files = []
        for sc in SCENES:
            f, info = await shot(b, {'scene': sc, 'palette': METRO, 'motion': 'swing'}, f'sign-{sc}')
            files.append(f)
            print(sc, info)
        sheet(files, OUT / 'sheet-signs.png')
        files = []
        for sc in SCENES:
            f, _ = await shot(b, {'scene': sc, 'palette': NOIR, 'motion': 'story'}, f'noir-{sc}', wait=3500)
            files.append(f)
        sheet(files, OUT / 'sheet-noir.png')
        from_presets = []
        for pid in PRESETS:
            f, _ = await shot(b, {'scene': 'street', 'palette': NOIR}, f'post-{pid}', tab='post', preset=pid)
            from_presets.append(f)
        sheet(from_presets, OUT / 'sheet-post.png')
        files = []
        for d in DANCERS:
            f, _ = await shot(b, {'scene': 'alley', 'palette': METRO, 'motion': 'vertigo', 'dancer': d}, f'dancer-{d}', wait=3000)
            files.append(f)
        sheet(files, OUT / 'sheet-dancers.png')
        fogs = []
        for name, post in [('fog0-bloom0', {'fog': 0, 'bloom': 0}), ('fog2-bloom2', {'fog': 2, 'bloom': 2})]:
            f, _ = await shot(b, {'scene': 'cybercity', 'palette': NOIR, 'post': post}, name)
            fogs.append(f)
        f, _ = await shot(b, {'scene': 'street', 'palette': METRO, 'signs': ['BÁNH MÌ', 'KARAOKE', '', 'VINAFONT']}, 'signs-custom')
        fogs.append(f)
        sheet(fogs, OUT / 'sheet-fog-signs.png')
        await shot(b, {'scene': 'street'}, 'ui-desktop-post', full=True, tab='post')
        await shot(b, {'scene': 'street'}, 'ui-desktop-scene', full=True, tab='scene')
        await shot(b, {'scene': 'street'}, 'ui-mobile', full=True, size=(390, 844), tab='scene')
        _, info = await shot(b, {'scene': 'cybercity', 'quality': 'low'}, 'quality-low', wait=2500)
        print('low', info)
        await b.close()


asyncio.run(main())
