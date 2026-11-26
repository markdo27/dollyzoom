"""Real-GPU QA for the noir palette: black and white, grain, glow, trails and the beat ghost.

Usage: python qa/noir.py <app url> [tag]
Writes PNGs plus contact sheets into qa/out/<tag>/.
"""
import asyncio, sys
from pathlib import Path
sys.stdout.reconfigure(encoding='utf-8')
import cv2
import numpy as np
from playwright.async_api import async_playwright
from scenes import ARGS, SCENES, set_mix, sheet

URL = sys.argv[1]
TAG = sys.argv[2] if len(sys.argv) > 2 else 'noir'
OUT = Path(__file__).parent / 'out' / TAG
OUT.mkdir(parents=True, exist_ok=True)


def colourfulness(path: Path) -> float:
    """Mean spread between RGB channels; 0 for a true grey image."""
    img = cv2.imread(str(path)).astype(np.int16)
    return float(np.mean(img.max(axis=2) - img.min(axis=2)))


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
        await pg.click('#play')  # pause -> manual mix
        noir = await pg.evaluate("[...document.querySelectorAll('#palette option')].find(o => o.text.startsWith('Noir')).value")
        await pg.select_option('#palette', noir)
        print('cycle select disabled with noir:', await pg.is_disabled('#paletteEvery'))
        still = []
        for scene in SCENES:
            await pg.select_option('#scene', scene)
            for mix in ['0', '1']:
                await set_mix(pg, mix)
                f = OUT / f'noir-{scene}-m{mix}.png'
                await pg.locator('#canvas').screenshot(path=str(f))
                still.append(f)
        sheet(still, OUT / 'sheet-noir.png', cols=2)
        print('colourfulness (0 = grey):', {f.stem: round(colourfulness(f), 2) for f in still})
        await pg.select_option('#scene', 'street')
        await pg.click('#play')
        run = []
        for i in range(6):
            await pg.wait_for_timeout(450)
            f = OUT / f'noir-play-{i}.png'
            await pg.locator('#canvas').screenshot(path=str(f))
            run.append(f)
        sheet(run, OUT / 'sheet-noir-play.png')
        await pg.click('#modeVertigo')
        vert = []
        for i in range(3):
            await pg.wait_for_timeout(900)
            f = OUT / f'noir-vertigo-{i}.png'
            await pg.locator('#canvas').screenshot(path=str(f))
            vert.append(f)
        sheet(vert, OUT / 'sheet-noir-vertigo.png')
        # Back to a colour palette: the film look must switch off again.
        await pg.select_option('#palette', '0')
        await pg.click('#modeSwing')
        await pg.wait_for_timeout(400)
        f = OUT / 'colour-again.png'
        await pg.locator('#canvas').screenshot(path=str(f))
        print('colour back, colourfulness:', round(colourfulness(f), 2))
        print('errors:', errs or 'none')
        await b.close()


asyncio.run(main())
