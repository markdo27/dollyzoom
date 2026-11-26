"""Real-GPU check of the vertigo dancer: plays one routine and grabs frames.

Usage: python qa/dance.py <app url> [tag] [scene]
"""
import asyncio, sys
from pathlib import Path
sys.stdout.reconfigure(encoding='utf-8')
from playwright.async_api import async_playwright
sys.path.insert(0, str(Path(__file__).parent))
from scenes import ARGS, sheet  # noqa: E402

URL = sys.argv[1]
TAG = sys.argv[2] if len(sys.argv) > 2 else 'dance'
SCENE = sys.argv[3] if len(sys.argv) > 3 else 'station'
OUT = Path(__file__).parent / 'out' / TAG
OUT.mkdir(parents=True, exist_ok=True)
SHOTS = 16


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
        await pg.select_option('#scene', SCENE)
        await pg.select_option('#paletteEvery', '0')
        await pg.click('#modeVertigo')
        bpm = 90
        routine_s = 32 * 60 / bpm
        shots = []
        for i in range(SHOTS):
            f = OUT / f'{SCENE}-dance-{i:02d}.png'
            await pg.locator('#canvas').screenshot(path=str(f))
            shots.append(f)
            await pg.wait_for_timeout(int(routine_s * 1000 / SHOTS))
        sheet(shots, OUT / f'sheet-{SCENE}-dance.png', cols=4)
        print('errors:', errs or 'none')
        await b.close()

asyncio.run(main())
