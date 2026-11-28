"""Real-GPU QA for Story's 360 orbit in the duet act.

    python qa/orbit.py <app url> [tag] [scene ...]

Plays the story at 120 BPM and grabs the viewport once a beat from beat 29 to 50 (the tuck in, the
full turn and the way back out) into a contact sheet per scene. Logs the beat of each grab and how
far the frame jumps between grabs, so a pop or a cut shows as a spike. Writes into qa/out/<tag>/.
"""
import asyncio, sys
from pathlib import Path
sys.stdout.reconfigure(encoding='utf-8')
import cv2
import numpy as np
from playwright.async_api import async_playwright
from scenes import ARGS, sheet

URL = sys.argv[1]
TAG = sys.argv[2] if len(sys.argv) > 2 else 'orbit'
SCENES = sys.argv[3:] or ['street']
OUT = Path(__file__).parent / 'out' / TAG
OUT.mkdir(parents=True, exist_ok=True)
BPM = 120
FIRST, LAST = 29, 50


def jump(a: Path, b: Path) -> float:
    x = cv2.resize(cv2.imread(str(a), cv2.IMREAD_GRAYSCALE), (160, 90)).astype(np.float32)
    y = cv2.resize(cv2.imread(str(b), cv2.IMREAD_GRAYSCALE), (160, 90)).astype(np.float32)
    return float(np.mean(np.abs(x - y)))


async def run_scene(pg, scene: str) -> None:
    await pg.evaluate(f"const s=document.getElementById('scene'); s.value='{scene}'; s.dispatchEvent(new Event('change'))")
    await pg.evaluate(f"const b=document.getElementById('bpm'); b.value='{BPM}'; b.dispatchEvent(new Event('input')); b.dispatchEvent(new Event('change'));")
    await pg.evaluate("document.getElementById('modeStory').click()")
    await pg.evaluate("document.getElementById('restart').click()")
    beat_ms = 60000 / BPM
    t0 = await pg.evaluate('performance.now()')
    files, beats = [], []
    for i, b in enumerate(range(FIRST, LAST + 1)):
        target = t0 + b * beat_ms
        now = await pg.evaluate('performance.now()')
        if target > now:
            await pg.wait_for_timeout(target - now)
        f = OUT / f'{scene}-{i:02d}.png'
        await pg.locator('#canvas').screenshot(path=str(f))
        beats.append(await pg.evaluate('window.__dzBeat ?? -1'))
        files.append(f)
    sheet(files, OUT / f'sheet-{scene}.png', cols=6)
    jumps = [round(jump(a, b), 1) for a, b in zip(files, files[1:])]
    print(scene, 'beats:', [round(x % 64, 1) for x in beats])
    print(scene, 'jumps:', jumps, 'max', max(jumps))


async def main():
    async with async_playwright() as p:
        br = await p.chromium.launch(channel='chrome', headless=False, args=ARGS)
        ctx = await br.new_context(viewport={'width': 1280, 'height': 800})
        pg = await ctx.new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
        pg.on('console', lambda m: m.type == 'error' and errs.append('console: ' + m.text))
        await pg.goto(URL)
        await pg.evaluate('localStorage.clear()')
        await pg.reload()
        await pg.wait_for_timeout(1500)
        for scene in SCENES:
            await run_scene(pg, scene)
        print('errors:', errs or 'none')
        await br.close()


asyncio.run(main())
