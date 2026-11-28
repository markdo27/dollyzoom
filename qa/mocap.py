"""Real-GPU frames of the mocap medleys (qa/mocap_preview.html): a contact sheet per dancer and a
short PNG sequence for timing checks.

Usage: python qa/mocap.py [dev server url, default http://localhost:5173] [bpm, default 100]
Start `npm run dev` first. Writes PNGs into qa/out/mocap/.
"""
import asyncio, sys
from pathlib import Path
sys.stdout.reconfigure(encoding='utf-8')
from playwright.async_api import async_playwright

BASE = (sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:5173').rstrip('/')
BPM = sys.argv[2] if len(sys.argv) > 2 else '100'
OUT = Path(__file__).parent / 'out' / 'mocap'
OUT.mkdir(parents=True, exist_ok=True)
ARGS = ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu',
        '--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding']
DANCERS = ['classic', 'diva', 'street', 'rat']
# One beat inside each 8-beat segment, a crossfade, and a later routine.
BEATS = [2.5, 7.6, 10.25, 18.5, 26.75, 33.5, 45.25]


async def main():
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch(channel='chrome', headless=False, args=ARGS)
        for dancer in DANCERS:
            pg = await b.new_page(viewport={'width': 1600, 'height': 900})
            pg.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
            pg.on('console', lambda m: errs.append(f'console.{m.type}: {m.text}') if m.type in ('error', 'warning') else None)
            await pg.goto(f'{BASE}/qa/mocap_preview.html?only={dancer}&bpm={BPM}')
            await pg.wait_for_function('window.previewReady === true', timeout=30000)
            for beat in BEATS:
                await pg.evaluate(f'window.setBeat({beat})')
                path = OUT / f'{dancer}_b{beat:05.2f}.png'
                await pg.screenshot(path=str(path))
                print('wrote', path)
            await pg.close()
        await b.close()
    for e in errs:
        print(e)
    if errs:
        sys.exit(1)


asyncio.run(main())
