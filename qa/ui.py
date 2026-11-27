"""UI screenshots of every panel tab, desktop and phone. Usage: python qa/ui.py <url> <label>
Saves qa/out/ui/<label>-<size>-<tab>.png (full page) so a redesign can be compared before/after."""
import asyncio, sys
from pathlib import Path
from playwright.async_api import async_playwright

sys.stdout.reconfigure(encoding='utf-8')
URL = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:5190'
LABEL = sys.argv[2] if len(sys.argv) > 2 else 'now'
OUT = Path(__file__).parent / 'out' / 'ui'
OUT.mkdir(parents=True, exist_ok=True)
ARGS = ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu', '--autoplay-policy=no-user-gesture-required',
        '--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding']
SIZES = {'desk': {'width': 1440, 'height': 900}, 'phone': {'width': 390, 'height': 844}}


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(channel='chrome', headless=False, args=ARGS)
        for size, vp in SIZES.items():
            ctx = await b.new_context(viewport=vp, device_scale_factor=1 if size == 'desk' else 2,
                                      is_mobile=size == 'phone', has_touch=size == 'phone')
            pg = await ctx.new_page()
            errs = []
            pg.on('pageerror', lambda e: errs.append(str(e)))
            pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
            await pg.goto(URL)
            await pg.wait_for_timeout(2500)
            tabs = await pg.eval_on_selector_all('[role=tab][data-tab]', 'els => els.map(e => e.dataset.tab)')
            for t in tabs:
                await pg.click(f'[role=tab][data-tab="{t}"]')
                await pg.wait_for_timeout(500)
                await pg.screenshot(path=str(OUT / f'{LABEL}-{size}-{t}.png'), full_page=size == 'phone')
                if size == 'desk':
                    panel = pg.locator('.panel, .dock').first
                    await panel.screenshot(path=str(OUT / f'{LABEL}-{size}-{t}-panel.png'))
            print(size, 'tabs', tabs, 'errors', errs[:5])
            await ctx.close()
        await b.close()


asyncio.run(main())
