"""Real-GPU QA for New York Alley, Futuristic Cyber City, 4 dance styles, and 128-beat synth track.

Usage: python qa/new_scenes.py <app url> [tag]
Writes PNGs plus contact sheets into qa/out/<tag>/.
"""
import asyncio, sys
from pathlib import Path
sys.stdout.reconfigure(encoding='utf-8')
from playwright.async_api import async_playwright
from scenes import ARGS, set_mix, sheet

URL = sys.argv[1]
TAG = sys.argv[2] if len(sys.argv) > 2 else 'new-scenes'
OUT = Path(__file__).parent / 'out' / TAG
OUT.mkdir(parents=True, exist_ok=True)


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

        noir_red = await pg.evaluate("[...document.querySelectorAll('#palette option')].find(o => o.text.startsWith('Noir Red')).value")

        # 1. NY Alley: Metro colour (flat & wide), Noir Red (flat, wide & high angle).
        await pg.click('#play')  # pause
        await pg.select_option('#scene', 'alley')
        alley_shots = []
        for label, pal in [('colour', '0'), ('noir-red', noir_red)]:
            await pg.select_option('#palette', pal)
            for mix in ['0', '1']:
                await set_mix(pg, mix)
                f = OUT / f'alley-{label}-m{mix}.png'
                await pg.locator('#canvas').screenshot(path=str(f))
                alley_shots.append(f)
        await pg.click('#angleHigh')
        await set_mix(pg, '1')
        f_hi = OUT / 'alley-high-noir-red.png'
        await pg.locator('#canvas').screenshot(path=str(f_hi))
        alley_shots.append(f_hi)
        await pg.click('#angleEye')
        sheet(alley_shots, OUT / 'sheet-alley.png', cols=3)

        # 2. Futuristic Cyber City: Metro colour (flat & wide), Noir Red (flat, wide & high angle).
        await pg.select_option('#scene', 'cybercity')
        cyber_shots = []
        for label, pal in [('colour', '0'), ('noir-red', noir_red)]:
            await pg.select_option('#palette', pal)
            for mix in ['0', '1']:
                await set_mix(pg, mix)
                f = OUT / f'cyber-{label}-m{mix}.png'
                await pg.locator('#canvas').screenshot(path=str(f))
                cyber_shots.append(f)
        await pg.click('#angleHigh')
        await set_mix(pg, '1')
        f_chi = OUT / 'cyber-high-noir-red.png'
        await pg.locator('#canvas').screenshot(path=str(f_chi))
        cyber_shots.append(f_chi)
        await pg.click('#angleEye')
        sheet(cyber_shots, OUT / 'sheet-cybercity.png', cols=3)

        # 3. Verify all 4 dance styles in Vertigo mode on NY Alley in Noir Red + synth section display.
        await pg.select_option('#scene', 'alley')
        await pg.select_option('#palette', noir_red)
        await pg.click('#modeVertigo')
        await pg.click('#play')
        await pg.wait_for_timeout(1200)
        section_text = await pg.text_content('#synthSection')
        print('synthSection:', section_text)

        style_shots = []
        for style in ['cool', 'chill', 'street', 'upbeat']:
            await pg.select_option('#danceStyle', style)
            await pg.wait_for_timeout(900)
            f = OUT / f'style-{style}.png'
            await pg.locator('#canvas').screenshot(path=str(f))
            style_shots.append(f)
        sheet(style_shots, OUT / 'sheet-styles.png', cols=2)

        print('errors:', errs or 'none')
        await b.close()


asyncio.run(main())
