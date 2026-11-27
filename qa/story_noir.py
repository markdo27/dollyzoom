"""Real-GPU QA for the rooftop scene, travelling dancer, 4-act story mode, and upgraded noir looks.

Usage: python qa/story_noir.py <app url> [tag]
Writes PNGs plus contact sheets into qa/out/<tag>/.
"""
import asyncio, sys
from pathlib import Path
sys.stdout.reconfigure(encoding='utf-8')
import cv2
import numpy as np
from playwright.async_api import async_playwright
from scenes import ARGS, set_mix, sheet

URL = sys.argv[1]
TAG = sys.argv[2] if len(sys.argv) > 2 else 'story-noir'
OUT = Path(__file__).parent / 'out' / TAG
OUT.mkdir(parents=True, exist_ok=True)


def colourfulness(path: Path) -> float:
    """Mean spread between RGB channels; 0 for a true grey image."""
    img = cv2.imread(str(path)).astype(np.int16)
    return float(np.mean(img.max(axis=2) - img.min(axis=2)))


def red_pixels(path: Path) -> int:
    """Count of vividly red pixels (R - max(G,B) > 45) for Noir Red verification."""
    img = cv2.imread(str(path)).astype(np.int16)  # BGR
    b, g, r = img[:, :, 0], img[:, :, 1], img[:, :, 2]
    return int(np.sum((r - np.maximum(g, b)) > 45))


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(channel='chrome', headless=False, args=ARGS)
        pg = await b.new_page(viewport={'width': 1600, 'height': 900})
        errs = []
        pg.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
        pg.on('console', lambda m: errs.append(f'console.{m.type}: {m.text}') if m.type in ('error', 'warning') else None)
        await pg.goto(URL)
        await pg.evaluate('localStorage.clear()')
        await pg.reload()
        await pg.wait_for_timeout(800)

        noir_val = await pg.evaluate("[...document.querySelectorAll('#palette option')].find(o => o.text.startsWith('Noir (')).value")
        noir_red_val = await pg.evaluate("[...document.querySelectorAll('#palette option')].find(o => o.text.startsWith('Noir Red')).value")

        # 1. Rooftop showcase: Colour, classic Noir, Noir Red, High Angle (wide & flat).
        await pg.click('#play')  # pause -> manual mix
        await pg.select_option('#scene', 'rooftop')
        roof_shots = []
        for label, pal in [('colour', '0'), ('noir', noir_val), ('noir-red', noir_red_val)]:
            await pg.select_option('#palette', pal)
            for mix in ['0', '1']:
                await set_mix(pg, mix)
                f = OUT / f'roof-{label}-m{mix}.png'
                await pg.locator('#canvas').screenshot(path=str(f))
                roof_shots.append(f)
        sheet(roof_shots, OUT / 'sheet-rooftop.png', cols=2)
        print('rooftop noir colourfulness (expect 0):', round(colourfulness(OUT / 'roof-noir-m1.png'), 2))
        print('rooftop noir-red red pixels (expect >100):', red_pixels(OUT / 'roof-noir-red-m1.png'))

        # High angle on rooftop in Noir Red.
        await pg.click('#angleHigh')
        await set_mix(pg, '1')
        await pg.locator('#canvas').screenshot(path=str(OUT / 'roof-high-noir-red.png'))
        await pg.click('#angleEye')

        # 2. All 4 scenes in Noir Red (wide view) to audit visual cohesion.
        all_noir = []
        for sc in ['rooftop', 'street', 'corridor', 'station']:
            await pg.select_option('#scene', sc)
            await set_mix(pg, '1')
            f = OUT / f'all-noir-red-{sc}.png'
            await pg.locator('#canvas').screenshot(path=str(f))
            all_noir.append(f)
        sheet(all_noir, OUT / 'sheet-all-noir-red.png', cols=2)

        # 3. 4-Act Story Mode on Rooftop in Noir Red at high BPM (240 BPM = 4 beats/sec -> 16 sec full story).
        await pg.select_option('#scene', 'rooftop')
        await pg.select_option('#palette', noir_red_val)
        await pg.evaluate("document.getElementById('bpm').value = '240'; document.getElementById('bpm').dispatchEvent(new Event('input'));")
        await pg.click('#modeStory')
        await pg.click('#restart')
        await pg.click('#play')
        story_shots = []
        acts_seen = []
        # Sample inside Act 1 (1.5s), Act 2 (5.5s), Act 3 duet (9.5s), Act 3 duet roll (10.8s), Act 4 (13.8s).
        for idx, wait_ms in enumerate([1400, 4200, 4000, 1200, 3200]):
            await pg.wait_for_timeout(wait_ms)
            title = (await pg.text_content('#actNum') or '') + ' ' + (await pg.text_content('#actTitle') or '')
            acts_seen.append(title.strip())
            f = OUT / f'story-roof-{idx}.png'
            await pg.locator('#viewport').screenshot(path=str(f))
            story_shots.append(f)
        sheet(story_shots, OUT / 'sheet-story-rooftop.png', cols=3)
        print('story acts seen:', acts_seen)

        # 4. Travelling Vertigo on Street in Noir Red (verify dancer visibly moves & legs articulate).
        await pg.select_option('#scene', 'street')
        await pg.click('#modeVertigo')
        await pg.click('#restart')
        vert_shots = []
        for i in range(4):
            await pg.wait_for_timeout(1200)
            f = OUT / f'vertigo-street-{i}.png'
            await pg.locator('#canvas').screenshot(path=str(f))
            vert_shots.append(f)
        sheet(vert_shots, OUT / 'sheet-vertigo-street.png', cols=2)

        print('errors:', errs or 'none')
        await b.close()


asyncio.run(main())
