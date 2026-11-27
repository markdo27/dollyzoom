"""One canvas screenshot with given settings. Usage: python qa/one.py <url> <name> '<settings json>' [wait_ms] [tab]"""
import asyncio, json, sys
from pathlib import Path
sys.stdout.reconfigure(encoding='utf-8')
from playwright.async_api import async_playwright

URL, NAME, SETTINGS = sys.argv[1], sys.argv[2], sys.argv[3]
WAIT = int(sys.argv[4]) if len(sys.argv) > 4 else 2500
OUT = Path(__file__).parent / 'out' / 'one'
OUT.mkdir(parents=True, exist_ok=True)
ARGS = ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu', '--autoplay-policy=no-user-gesture-required',
        '--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding']


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(channel='chrome', headless=False, args=ARGS)
        ctx = await b.new_context(viewport={'width': 1400, 'height': 900})
        await ctx.add_init_script(f"localStorage.setItem('dollyzoom.settings.v2', {json.dumps(SETTINGS)});")
        pg = await ctx.new_page()
        pg.on('pageerror', lambda e: print('ERR', e))
        await pg.goto(URL)
        await pg.wait_for_timeout(WAIT)
        await pg.locator('#canvas').screenshot(path=str(OUT / f'{NAME}.png'))
        await b.close()


asyncio.run(main())
