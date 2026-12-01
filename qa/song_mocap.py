"""Real-GPU check of the song dance with captured moves: pins the clock across the song and grabs
frames plus the move label, so travel, crossfades and clip variety can be eyeballed.

Usage: python qa/song_mocap.py <dev server url> [tag] [scene] [mode: swing|vertigo|story]
"""
import asyncio, sys
from pathlib import Path
sys.stdout.reconfigure(encoding='utf-8')
from playwright.async_api import async_playwright
sys.path.insert(0, str(Path(__file__).parent))
from scenes import ARGS, sheet  # noqa: E402

URL = sys.argv[1]
TAG = sys.argv[2] if len(sys.argv) > 2 else 'song-mocap'
SCENE = sys.argv[3] if len(sys.argv) > 3 else 'station'
MODE = sys.argv[4] if len(sys.argv) > 4 else 'swing'
OUT = Path(__file__).parent / 'out' / TAG
OUT.mkdir(parents=True, exist_ok=True)
# Every 6 beats across the first 192, then a tight run through one crossfade window.
BEATS = [b * 6.0 + 2 for b in range(32)] + [64 + i * 0.25 for i in range(12)]


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(channel='chrome', headless=False, args=ARGS)
        pg = await b.new_page(viewport={'width': 1600, 'height': 900})
        errs = []
        pg.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
        pg.on('console', lambda m: errs.append(f'console.{m.type}: {m.text}') if m.type in ('error', 'warning') else None)
        moves = []
        pg.on('response', lambda r: moves.append(r.status) if r.url.endswith('song-moves.json') else None)
        await pg.goto(URL)
        await pg.evaluate('localStorage.clear()')
        await pg.reload()
        await pg.wait_for_timeout(800)
        # Panels may be folded away, so drive the controls through the DOM.
        for sel, val in (('#scene', SCENE), ('#paletteEvery', '0')):
            await pg.evaluate('([s, v]) => { const e = document.querySelector(s); e.value = v; e.dispatchEvent(new Event("change", {bubbles: true})); }', [sel, val])
        await pg.evaluate('(id) => document.getElementById(id).click()', 'mode' + MODE.capitalize())
        await pg.wait_for_timeout(1500)
        shots, labels = [], []
        for beat in BEATS:
            await pg.evaluate(f'window.__dzPin = {beat}')
            await pg.wait_for_timeout(120)
            f = OUT / f'{SCENE}-{MODE}-b{beat:06.2f}.png'
            await pg.locator('#canvas').screenshot(path=str(f))
            shots.append(f)
            labels.append((beat, await pg.locator('#danceInfo').text_content()))
        sheet(shots[:32], OUT / f'sheet-{SCENE}-{MODE}.png', cols=8)
        sheet(shots[32:], OUT / f'sheet-{SCENE}-{MODE}-blend.png', cols=6)
        for beat, text in labels:
            print(f'{beat:7.2f}  {text}')
        print('song-moves.json:', moves or 'not fetched')
        print('errors:', errs or 'none')
        await b.close()

asyncio.run(main())
