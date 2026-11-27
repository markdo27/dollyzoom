"""Real-GPU QA for the Story mode camera and on-screen sharpness.

    python qa/story_focus.py <app url> [tag] [scene]

Plays the 64-beat story at 120 BPM and grabs the viewport every half beat into a contact sheet, plus
logs how far the frame jumps between grabs (big jumps = cuts). Also saves one full-size still at
devicePixelRatio 1.5 to judge sharpness. Writes into qa/out/<tag>/.
"""
import asyncio, sys
from pathlib import Path
sys.stdout.reconfigure(encoding='utf-8')
import cv2
import numpy as np
from playwright.async_api import async_playwright
from scenes import ARGS, sheet

URL = sys.argv[1]
TAG = sys.argv[2] if len(sys.argv) > 2 else 'story-focus'
SCENE = sys.argv[3] if len(sys.argv) > 3 else None
OUT = Path(__file__).parent / 'out' / TAG
OUT.mkdir(parents=True, exist_ok=True)
BPM = 120
GRABS = 32


def jump(a: Path, b: Path) -> float:
    """Mean absolute difference of two small greyscale thumbnails, 0..255."""
    x = cv2.resize(cv2.imread(str(a), cv2.IMREAD_GRAYSCALE), (160, 90)).astype(np.float32)
    y = cv2.resize(cv2.imread(str(b), cv2.IMREAD_GRAYSCALE), (160, 90)).astype(np.float32)
    return float(np.mean(np.abs(x - y)))


def sharpness(path: Path) -> float:
    """Variance of the Laplacian: higher = more fine detail."""
    g = cv2.imread(str(path), cv2.IMREAD_GRAYSCALE)
    return float(cv2.Laplacian(g, cv2.CV_64F).var())


async def main():
    async with async_playwright() as p:
        br = await p.chromium.launch(channel='chrome', headless=False, args=ARGS)
        ctx = await br.new_context(viewport={'width': 1600, 'height': 900}, device_scale_factor=1.5)
        pg = await ctx.new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
        await pg.goto(URL)
        await pg.evaluate('localStorage.clear()')
        await pg.reload()
        await pg.wait_for_timeout(1000)
        if SCENE:
            await pg.evaluate(f"const s=document.getElementById('scene'); s.value='{SCENE}'; s.dispatchEvent(new Event('change'))")
        await pg.evaluate(f"document.getElementById('bpm').value = '{BPM}'; document.getElementById('bpm').dispatchEvent(new Event('input')); document.getElementById('bpm').dispatchEvent(new Event('change'));")
        await pg.evaluate("document.getElementById('modeStory').click()")
        await pg.evaluate("document.getElementById('restart').click()")
        files, beats = [], []
        step_ms = 60000 / BPM * 2  # one grab every two beats -> 32 grabs over the 64-beat story
        t0 = await pg.evaluate('performance.now()')
        for i in range(GRABS):
            target = t0 + 300 + i * step_ms
            now = await pg.evaluate('performance.now()')
            if target > now:
                await pg.wait_for_timeout(target - now)
            f = OUT / f'story-{i:02d}.png'
            await pg.locator('#canvas').screenshot(path=str(f))
            beats.append(await pg.evaluate('window.__dzBeat ?? -1'))
            files.append(f)
        sheet(files, OUT / 'sheet-story.png', cols=8)
        jumps = [round(jump(a, b), 1) for a, b in zip(files, files[1:])]
        print('beats:', [round(b, 1) for b in beats])
        print('jumps:', jumps, 'max', max(jumps), 'mean', round(sum(jumps) / len(jumps), 1))
        size = await pg.evaluate("[document.getElementById('canvas').width, document.getElementById('canvas').height, document.getElementById('canvas').getBoundingClientRect().width * devicePixelRatio]")
        print('canvas backing px vs on-screen device px:', size)
        await pg.evaluate("document.getElementById('play').click()")
        await pg.wait_for_timeout(500)
        still = OUT / 'still.png'
        await pg.locator('#canvas').screenshot(path=str(still))
        print('still sharpness (laplacian var):', round(sharpness(still), 1))
        print('errors:', errs or 'none')
        await br.close()


asyncio.run(main())
