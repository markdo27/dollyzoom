"""Real-GPU screenshots of the dancer variants preview (qa/dancer_preview.html).

Usage: python qa/dancers.py [dev server url, default http://localhost:5173]
Start `npm run dev` first. Writes PNGs into qa/out/dancers/.
"""
import asyncio, sys
from pathlib import Path
sys.stdout.reconfigure(encoding='utf-8')
from playwright.async_api import async_playwright

BASE = (sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:5173').rstrip('/')
OUT = Path(__file__).parent / 'out' / 'dancers'
OUT.mkdir(parents=True, exist_ok=True)
ARGS = ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu', '--autoplay-policy=no-user-gesture-required',
        '--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding']
VARIANTS = ['classic', 'diva', 'street', 'android', 'suit', 'rat']

SHOTS = [
    ('grid_metro', 'palette=metro', (1600, 1500)),
    ('grid_noir', 'palette=noir', (1600, 1500)),
    ('grid_noir_red', 'palette=noir-red', (1600, 1500)),
    ('grid_ink', 'palette=ink', (1600, 1500)),
    ('grid_blueprint', 'palette=blueprint', (1600, 1500)),
    ('shadow_metro', 'palette=metro&role=shadow', (1600, 1500)),
    ('shadow_noir', 'palette=noir&role=shadow', (1600, 1500)),
    ('small_metro', 'palette=metro&dist=4', (1200, 900)),
    ('small_noir', 'palette=noir&dist=4', (1200, 900)),
    ('back_metro', 'palette=metro&yaw=3.4', (1600, 1500)),
]
SHOTS += [(f'close_{v}_metro', f'palette=metro&only={v}&dist=0.85', (1600, 700)) for v in VARIANTS]
SHOTS += [(f'close_{v}_noir', f'palette=noir&only={v}&dist=0.85', (1600, 700)) for v in VARIANTS]


async def main():
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch(channel='chrome', headless=False, args=ARGS)
        for name, query, (w, h) in SHOTS:
            pg = await b.new_page(viewport={'width': w, 'height': h})
            pg.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
            pg.on('console', lambda m: errs.append(f'console.{m.type}: {m.text}') if m.type in ('error', 'warning') else None)
            await pg.goto(f'{BASE}/qa/dancer_preview.html?{query}')
            await pg.wait_for_function('window.previewReady === true', timeout=20000)
            await pg.wait_for_timeout(300)
            path = OUT / f'{name}.png'
            await pg.screenshot(path=str(path))
            print('wrote', path)
            await pg.close()
        await b.close()
    for e in errs:
        print(e)
    if errs:
        sys.exit(1)


asyncio.run(main())
