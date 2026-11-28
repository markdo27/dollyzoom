"""Builds public/og.png (1200x630), the link preview card, from the live opening frame.
Usage: python qa/og.py <url>   (a vite preview of the current build)"""
import asyncio, base64, sys
from pathlib import Path
from playwright.async_api import async_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:4318/'
ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'public' / 'og.png'
ARGS = ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu']

CARD = """<!doctype html><html><head><style>
@font-face { font-family: 'FATFK'; src: url('%(base)sfonts/FATFK-ExtendedBlack.woff2') format('woff2'); }
@font-face { font-family: 'GS'; src: url('%(base)sfonts/GoogleSans-latin.woff2') format('woff2'); }
html, body { margin: 0; width: 1200px; height: 630px; background: #000; overflow: hidden; }
.shot { position: absolute; inset: 0; background: url('%(shot)s') center 46%% / cover no-repeat; }
.fade { position: absolute; inset: 0; background: linear-gradient(160deg, rgb(0 0 0 / 0.82), rgb(0 0 0 / 0) 48%%); }
.txt { position: absolute; left: 60px; top: 56px; color: #fff; }
h1 { font: 44px/1 'FATFK'; letter-spacing: 0.02em; margin: 0 0 14px; }
p { font: 500 24px/1.3 'GS'; margin: 0; opacity: 0.85; }
</style></head><body><div class="shot"></div><div class="fade"></div>
<div class="txt"><h1>DOLLY SWING</h1><p>Flat to deep, on the beat.</p></div></body></html>"""


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(channel='chrome', headless=False, args=ARGS)
        ctx = await b.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=2)
        pg = await ctx.new_page()
        await pg.goto(URL)
        await pg.wait_for_timeout(3000)
        await pg.add_style_tag(content='#bigPlay, #beat { display: none !important; }')
        await pg.wait_for_timeout(300)
        png = await pg.locator('#viewport').screenshot()
        shot = 'data:image/png;base64,' + base64.b64encode(png).decode()
        card = await b.new_page(viewport={'width': 1200, 'height': 630})
        await card.goto(URL)  # same origin, so the card can load the site's fonts
        await card.set_content(CARD % {'base': URL, 'shot': shot})
        await card.evaluate('document.fonts.ready')
        await card.wait_for_timeout(500)
        await card.screenshot(path=str(OUT))
        await b.close()
    print('wrote', OUT)


asyncio.run(main())
