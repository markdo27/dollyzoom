"""Real-GPU QA for the street's raised camera and the stop-motion miniature.

Usage: python qa/high.py <app url> [tag]
Writes PNGs plus a contact sheet into qa/out/<tag>/.
"""
import asyncio, sys
from pathlib import Path
sys.stdout.reconfigure(encoding='utf-8')
from playwright.async_api import async_playwright
from scenes import ARGS, set_mix, set_range, sheet

URL = sys.argv[1]
TAG = sys.argv[2] if len(sys.argv) > 2 else 'high'
OUT = Path(__file__).parent / 'out' / TAG
OUT.mkdir(parents=True, exist_ok=True)
CORNERS = [('0', '0'), ('0.7', '0'), ('-0.7', '0')]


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
        await pg.select_option('#paletteEvery', '0')
        await pg.select_option('#scene', 'street')
        await pg.click('#angleHigh')
        shots = []
        for aspect in ['16:9', '9:16', '1:1']:
            await pg.select_option('#aspect', aspect)
            for mix in ['0', '0.5', '1']:
                await set_mix(pg, mix)
                f = OUT / f"high-{aspect.replace(':', 'x')}-m{mix}.png"
                await pg.locator('#canvas').screenshot(path=str(f))
                shots.append(f)
        sheet(shots, OUT / 'sheet-high.png')
        await pg.select_option('#aspect', '16:9')
        side = []
        for vx, vy in CORNERS:
            await set_range(pg, '#camVx', vx)
            await set_range(pg, '#camVy', vy)
            await set_mix(pg, '1')
            f = OUT / f'high-vx{vx}.png'
            await pg.locator('#canvas').screenshot(path=str(f))
            side.append(f)
        sheet(side, OUT / 'sheet-high-side.png')
        await pg.click('#camReset')
        # Other scenes have no raised camera: the switch must hide.
        await pg.select_option('#scene', 'corridor')
        hidden = await pg.evaluate("document.getElementById('angleWrap').classList.contains('hidden')")
        print('angle switch hidden on corridor:', hidden)
        await pg.select_option('#scene', 'street')
        # Playing: the bus steps while the camera swings.
        await pg.click('#play')
        run = []
        for i in range(6):
            await pg.wait_for_timeout(700)
            f = OUT / f'high-play-{i}.png'
            await pg.locator('#canvas').screenshot(path=str(f))
            run.append(f)
        sheet(run, OUT / 'sheet-high-play.png')
        print('errors:', errs or 'none')
        await b.close()


asyncio.run(main())
