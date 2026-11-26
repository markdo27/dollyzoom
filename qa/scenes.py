"""Real-GPU QA for scenes, camera drag, music beat detection and the phone layout.

Usage: python qa/scenes.py <app url> [tag]
Writes PNGs plus contact sheets per scene into qa/out/<tag>/.
"""
import asyncio, sys, wave
from pathlib import Path
sys.stdout.reconfigure(encoding='utf-8')
import cv2
import numpy as np
from playwright.async_api import async_playwright

URL = sys.argv[1]
TAG = sys.argv[2] if len(sys.argv) > 2 else 'scenes'
OUT = Path(__file__).parent / 'out' / TAG
OUT.mkdir(parents=True, exist_ok=True)
ARGS = ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu', '--autoplay-policy=no-user-gesture-required',
        '--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding']
SCENES = ['street', 'corridor', 'station']


def click_track(path: Path, bpm: float, seconds: float, lead: float) -> None:
    sr = 22050
    n = int(seconds * sr)
    data = np.zeros(n, dtype=np.float32)
    period = 60 / bpm
    t = lead
    while t < seconds:
        i = int(t * sr)
        k = np.arange(min(2000, n - i))
        data[i:i + len(k)] += 0.8 * np.sin(2 * np.pi * 70 * k / sr) * np.exp(-k / 600)
        t += period
    with wave.open(str(path), 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes((np.clip(data, -1, 1) * 32000).astype('<i2').tobytes())


def sheet(files: list[Path], out: Path, cols: int = 3) -> None:
    imgs = [cv2.imread(str(f)) for f in files]
    h = 300
    imgs = [cv2.resize(i, (int(i.shape[1] * h / i.shape[0]), h)) for i in imgs]
    w = max(i.shape[1] for i in imgs)
    rows = []
    for r in range(0, len(imgs), cols):
        row = [cv2.copyMakeBorder(i, 4, 4, 4, 4 + w - i.shape[1], cv2.BORDER_CONSTANT, value=(30, 30, 30)) for i in imgs[r:r + cols]]
        while len(row) < cols:
            row.append(np.full_like(row[0], 30))
        rows.append(np.hstack(row))
    cv2.imwrite(str(out), np.vstack(rows))


async def set_mix(pg, mix: str) -> None:
    await pg.fill('#manual', mix)
    await pg.dispatch_event('#manual', 'input')
    await pg.wait_for_timeout(150)


async def set_range(pg, sel: str, value: str) -> None:
    await pg.fill(sel, value)
    await pg.dispatch_event(sel, 'input')
    await pg.wait_for_timeout(120)


CORNERS = [('0.8', '-0.82'), ('0.72', '0.76'), ('-0.72', '0.1')]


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
        await pg.screenshot(path=str(OUT / 'ui.png'))
        await pg.click('#play')  # pause -> manual mix
        await pg.select_option('#paletteEvery', '0')
        for scene in SCENES:
            await pg.select_option('#scene', scene)
            shots = []
            for aspect in ['16:9', '9:16', '1:1']:
                await pg.select_option('#aspect', aspect)
                for mix in ['0', '0.5', '1']:
                    await set_mix(pg, mix)
                    f = OUT / f"{scene}-{aspect.replace(':', 'x')}-m{mix}.png"
                    await pg.locator('#canvas').screenshot(path=str(f))
                    shots.append(f)
            sheet(shots, OUT / f'sheet-{scene}.png')
            # The reference's other wide views: same front cut, vanishing point moved.
            await pg.select_option('#aspect', '16:9')
            corner_shots = []
            for vx, vy in CORNERS:
                await set_range(pg, '#camVx', vx)
                await set_range(pg, '#camVy', vy)
                for mix in ['0.5', '1']:
                    await set_mix(pg, mix)
                    f = OUT / f"{scene}-vp{vx}_{vy}-m{mix}.png"
                    await pg.locator('#canvas').screenshot(path=str(f))
                    corner_shots.append(f)
            sheet(corner_shots, OUT / f'sheet-{scene}-vp.png', cols=2)
            await pg.click('#camReset')
            # Vertigo: push in on the person while the lens widens.
            await pg.click('#modeVertigo')
            v_shots = []
            for aspect in ['16:9', '9:16']:
                await pg.select_option('#aspect', aspect)
                for mix in ['0', '0.5', '1']:
                    await set_mix(pg, mix)
                    f = OUT / f"{scene}-vertigo-{aspect.replace(':', 'x')}-m{mix}.png"
                    await pg.locator('#canvas').screenshot(path=str(f))
                    v_shots.append(f)
            sheet(v_shots, OUT / f'sheet-{scene}-vertigo.png')
            await pg.click('#modeSwing')
            await pg.select_option('#aspect', '16:9')
        # Camera drag: pan on the street, then turn, then wheel zoom.
        await pg.select_option('#scene', 'street')
        await pg.select_option('#aspect', '16:9')
        await set_mix(pg, '0.6')
        box = await pg.locator('#canvas').bounding_box()
        cx, cy = box['x'] + box['width'] / 2, box['y'] + box['height'] / 2
        await pg.mouse.move(cx, cy)
        await pg.mouse.down()
        await pg.mouse.move(cx + 120, cy + 60, steps=8)
        await pg.mouse.up()
        await pg.click('#modeTurn')
        await pg.mouse.move(cx, cy)
        await pg.mouse.down()
        await pg.mouse.move(cx - 80, cy, steps=8)
        await pg.mouse.up()
        await pg.mouse.wheel(0, -300)
        await pg.wait_for_timeout(200)
        cam = {k: await pg.text_content(f'#{k}Out') for k in ['camX', 'camY', 'camVx', 'camVy', 'camFrame']}
        print('camera after drag:', cam)
        await pg.locator('#canvas').screenshot(path=str(OUT / 'camera-dragged.png'))
        await pg.click('#camReset')
        # Music: built-in loop, then a click track with a known tempo.
        await pg.click('#play')
        await pg.select_option('#music', 'synth')
        await pg.wait_for_timeout(1500)
        print('status synth:', await pg.text_content('#status'))
        track = OUT / 'click-104.wav'
        click_track(track, 104, 25, 0.6)
        await pg.select_option('#music', 'none')
        await pg.set_input_files('#musicFile', str(track))
        await pg.wait_for_timeout(3000)
        print('status file:', await pg.text_content('#status'), '| bpm:', await pg.text_content('#bpmOut'), '|', await pg.text_content('#songInfo'))
        # Phone layout.
        phone = await b.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
        phone.on('pageerror', lambda e: errs.append('phone pageerror: ' + str(e)))
        await phone.goto(URL)
        await phone.wait_for_timeout(1000)
        await phone.screenshot(path=str(OUT / 'phone.png'))
        await phone.select_option('#aspect', '9:16')
        await phone.wait_for_timeout(500)
        await phone.screenshot(path=str(OUT / 'phone-916.png'))
        print('errors:', errs or 'none')
        await b.close()

if __name__ == '__main__':
    asyncio.run(main())
