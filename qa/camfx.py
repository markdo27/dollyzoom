"""Real-GPU QA for the eye-candy camera moves (src/cam-fx.ts).

    python qa/camfx.py <app url> [move ...]

Turns on one move at a time (one move every bar) at 60 BPM, pins the clock (dev-only __dzPin) and grabs
the viewport every quarter beat through the move's window. Writes a contact sheet per move into
qa/out/camfx/ and logs the picture beat of each grab and how far the frame jumps between grabs.
"""
import asyncio, json, sys
from pathlib import Path
sys.stdout.reconfigure(encoding='utf-8')
import cv2
import numpy as np
from playwright.async_api import async_playwright
from scenes import ARGS, sheet

URL = sys.argv[1]
MOVES = sys.argv[2:] or ['whip', 'crash', 'ramp', 'snorri', 'freeze']
OUT = Path(__file__).parent / 'out' / 'camfx'
OUT.mkdir(parents=True, exist_ok=True)
BPM = 60
# One move every bar: every move ends on beat 16; ramp and snorricam fill the whole bar.
WINDOWS = {'whip': (14.75, 16.0), 'crash': (14.75, 16.0), 'freeze': (13.75, 16.0), 'ramp': (11.75, 16.0), 'snorri': (11.75, 16.0)}
STEP = 0.25


def jump(a: Path, b: Path) -> float:
    x = cv2.resize(cv2.imread(str(a), cv2.IMREAD_GRAYSCALE), (160, 90)).astype(np.float32)
    y = cv2.resize(cv2.imread(str(b), cv2.IMREAD_GRAYSCALE), (160, 90)).astype(np.float32)
    return float(np.mean(np.abs(x - y)))


async def run_move(br, move: str) -> list[str]:
    errs: list[str] = []
    ctx = await br.new_context(viewport={'width': 1280, 'height': 800})
    settings = {'bpm': BPM, 'camFx': {move: True}, 'camFxEvery': 1, 'punch': 0}
    await ctx.add_init_script("localStorage.setItem('dollyzoom.settings.v2', %s);" % json.dumps(json.dumps(settings)))
    pg = await ctx.new_page()
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: m.type == 'error' and errs.append(m.text))
    await pg.goto(URL)
    await pg.wait_for_timeout(1500)
    first, last = WINDOWS[move]
    files, beats = [], []
    at = first
    i = 0
    while at <= last + 1e-9:
        # Pin the clock (dev build hook) so every grab shows exactly this beat.
        await pg.evaluate('b => { window.__dzPin = b; }', at)
        await pg.wait_for_timeout(120)
        f = OUT / f'{move}-{i:02d}.png'
        await pg.locator('#canvas').screenshot(path=str(f))
        beats.append(await pg.evaluate('window.__dzBeat ?? -1'))
        files.append(f)
        at += STEP
        i += 1
    sheet(files, OUT / f'sheet-{move}.png', cols=3)
    jumps = [round(jump(a, b), 1) for a, b in zip(files, files[1:])]
    print(move, 'clock:', [round(x, 2) for x in beats])
    print(move, 'jumps:', jumps)
    await ctx.close()
    return errs


async def main():
    async with async_playwright() as p:
        br = await p.chromium.launch(channel='chrome', headless=False, args=ARGS)
        errs: list[str] = []
        for move in MOVES:
            errs += await run_move(br, move)
        await br.close()
    print('errors:', errs or 'none')


asyncio.run(main())
