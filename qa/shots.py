"""Real-GPU screenshots: pause, then set the manual mix for each aspect and palette.

Usage: python qa/shots.py <app url> [tag]
"""
import asyncio, sys
from pathlib import Path
sys.stdout.reconfigure(encoding='utf-8')
from playwright.async_api import async_playwright

URL = sys.argv[1]
TAG = sys.argv[2] if len(sys.argv) > 2 else 'run'
OUT = Path(__file__).parent / 'out' / TAG
OUT.mkdir(parents=True, exist_ok=True)
ARGS = ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu',
        '--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding']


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
        await pg.screenshot(path=str(OUT / 'ui.png'))
        await pg.click('#play')
        for aspect in ['16:9', '9:16', '1:1']:
            await pg.select_option('#aspect', aspect)
            for pal in ['0', '1', '2']:
                if aspect != '16:9' and pal != '0':
                    continue
                await pg.select_option('#paletteEvery', '0')
                await pg.select_option('#palette', pal)
                for mix in ['0', '0.5', '0.8', '1']:
                    await pg.fill('#manual', mix)
                    await pg.dispatch_event('#manual', 'input')
                    await pg.wait_for_timeout(150)
                    name = f"{aspect.replace(':', 'x')}-p{pal}-m{mix}.png"
                    await pg.locator('#canvas').screenshot(path=str(OUT / name))
        print('errors:', errs or 'none')
        await b.close()

asyncio.run(main())
