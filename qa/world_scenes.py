"""Real-GPU QA for London Underground, Ben Thanh Market and Santa's Workshop, with the Santa dancer.

Usage: python qa/world_scenes.py <app url> [tag]
Each scene in Metro colour and Noir Red, flat and wide, plus the high angle where offered and a
mid-trip mover frame. Writes PNGs plus one contact sheet per scene into qa/out/<tag>/.
"""
import asyncio, sys
from pathlib import Path
sys.stdout.reconfigure(encoding='utf-8')
import cv2
import numpy as np
from playwright.async_api import async_playwright
from scenes import ARGS, sheet

URL = sys.argv[1]
TAG = sys.argv[2] if len(sys.argv) > 2 else 'world-scenes'
OUT = Path(__file__).parent / 'out' / TAG
OUT.mkdir(parents=True, exist_ok=True)
# Third argument picks scenes, e.g. "station,market+" (a trailing + also shoots the high angle).
SCENES = (
    [(n.rstrip('+'), n.endswith('+')) for n in sys.argv[3].split(',')]
    if len(sys.argv) > 3
    else [('tube', False), ('benthanh', True), ('workshop', False)]
)


def void_rows(f: Path) -> int:
    """Rows that are a single flat colour edge to edge: the tell of geometry missing behind the frame."""
    img = cv2.imread(str(f))
    flat = (img.max(axis=1) - img.min(axis=1)).max(axis=1) < 3
    return int(flat.sum())


async def pick(pg, sel: str, value: str) -> None:
    """Set a select even when its tab is hidden, firing the same change event a click would."""
    await pg.evaluate("([s, v]) => { const e = document.querySelector(s); e.value = v; e.dispatchEvent(new Event('change', {bubbles: true})); e.dispatchEvent(new Event('input', {bubbles: true})); }", [sel, value])
    await pg.wait_for_timeout(120)


async def set_mix(pg, mix: str) -> None:
    await pick(pg, '#manual', mix)


async def press(pg, sel: str) -> None:
    await pg.evaluate("s => document.querySelector(s).click()", sel)
    await pg.wait_for_timeout(120)


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(channel='chrome', headless=False, args=ARGS)
        pg = await b.new_page(viewport={'width': 1600, 'height': 900})
        errs = []
        pg.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
        pg.on('console', lambda m: errs.append(f'console.{m.type}: {m.text}') if m.type in ('error', 'warning') else None)
        await pg.goto(URL)
        await pg.evaluate("localStorage.clear(); localStorage.setItem('dollyzoom.settings.v2', JSON.stringify({paletteEvery: 0, dancer: 'santa'}))")
        await pg.reload()
        await pg.wait_for_timeout(800)
        noir_red = await pg.evaluate("[...document.querySelectorAll('#palette option')].find(o => o.text.startsWith('Noir Red')).value")
        await press(pg, '#play')  # pause
        for scene, high in SCENES:
            await pick(pg, '#scene', scene)
            await pg.wait_for_timeout(500)
            shots = []
            for label, pal in [('colour', '0'), ('noir-red', noir_red)]:
                await pick(pg, '#palette', pal)
                for mix in ['0', '1']:
                    await set_mix(pg, mix)
                    await pg.wait_for_timeout(250)
                    f = OUT / f'{scene}-{label}-m{mix}.png'
                    await pg.locator('#canvas').screenshot(path=str(f))
                    shots.append(f)
            if high:
                await press(pg, '#angleHigh')
                await set_mix(pg, '1')
                await pg.wait_for_timeout(250)
                f = OUT / f'{scene}-high-noir-red.png'
                await pg.locator('#canvas').screenshot(path=str(f))
                shots.append(f)
                await press(pg, '#angleEye')
            # Play a few beats in colour so the mover rolls in and the dancer moves.
            await pick(pg, '#palette', '0')
            await set_mix(pg, '0.5')
            await press(pg, '#play')
            await pg.wait_for_timeout(3500)
            await press(pg, '#play')
            f = OUT / f'{scene}-playing.png'
            await pg.locator('#canvas').screenshot(path=str(f))
            shots.append(f)
            sheet(shots, OUT / f'sheet-{scene}.png', cols=3)
            print(scene, 'void rows:', {s.name: void_rows(s) for s in shots})
        print('errors:', errs or 'none')
        await b.close()


asyncio.run(main())
