"""Frame pacing audit on the real GPU: rAF interval stats per scene and look, plus the beat clock step evenness.

Usage: python qa/perf.py <app url> [seconds] [music] [quality]
  seconds  probe length per scene and look (default 4)
  music    'none' (default) or 'synth' to run with the built-in song
  quality  'auto' (default, the app's adaptive render scale), 'high' or 'low'
fps tops out at the display rate (vsync). Running without vsync was tried and is not useful here:
rAF then outruns the GPU queue and the browser stalls or dies under the noir passes.

The scene and palette pickers live inside tabs, so each run writes the settings to localStorage
('dollyzoom.settings.v2', like qa/one.py) and reloads instead of touching the selects.
Prints p50/p95/max frame interval, long frames (>25 ms), mean fps and, when the app exposes
window.__dzBeat, the coefficient of variation of the beat advance per frame (judder of the
animation clock); then a fps table, one row per scene.
"""
import asyncio, sys, json
sys.stdout.reconfigure(encoding='utf-8')
from playwright.async_api import async_playwright

URL = sys.argv[1]
SECS = float(sys.argv[2]) if len(sys.argv) > 2 else 4
MUSIC = sys.argv[3] if len(sys.argv) > 3 else 'none'
QUALITY = sys.argv[4] if len(sys.argv) > 4 else 'auto'
SCENES = ['station', 'corridor', 'street', 'rooftop', 'alley', 'cybercity', 'market']
KEY = 'dollyzoom.settings.v2'
# Headed Chrome on the real D3D11 GPU, same flags as the other qa scripts.
ARGS = ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu', '--autoplay-policy=no-user-gesture-required',
        '--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding']
SETTLE_MS = 1500

PROBE = """(secs) => new Promise((done) => {
  const t = [], bt = [];
  const start = performance.now();
  function f(now) {
    t.push(now); bt.push(window.__dzBeat ?? null);
    if (now - start < secs * 1000) requestAnimationFrame(f); else done({t, bt});
  }
  requestAnimationFrame(f);
})"""

# Palette option text -> label; indices are read from the (hidden) select so a reorder cannot break it.
LOOKS = [('colour', lambda name: not name.startswith('Noir')), ('noir', lambda name: name.startswith('Noir (')),
         ('noir-red', lambda name: name.startswith('Noir Red'))]


def stats(t, bt):
    d = sorted(b - a for a, b in zip(t, t[1:]))
    n = len(d)
    if n < 2:
        return {'frames': n}
    out = {'frames': n, 'fps': round(1000 * n / (t[-1] - t[0]), 1), 'p50': round(d[n // 2], 2),
           'p95': round(d[int(n * 0.95)], 2), 'max': round(d[-1], 2), 'long': sum(1 for x in d if x > 25)}
    if bt and bt[0] is not None:
        # Beat advance per ms of frame time: should be constant if the clock is smooth.
        r = []
        for i in range(1, len(t)):
            dt = t[i] - t[i - 1]
            if dt > 0 and bt[i] is not None and bt[i - 1] is not None:
                r.append((bt[i] - bt[i - 1]) / dt)
        r = [x for x in r if x >= -1]
        if r:
            m = sum(r) / len(r)
            var = sum((x - m) ** 2 for x in r) / len(r)
            out['clockCV'] = round((var ** 0.5) / m, 3) if m else None
            out['backwards'] = sum(1 for x in r if x < 0)
    return out


async def palette_indices(pg) -> dict:
    names = await pg.evaluate("[...document.querySelectorAll('#palette option')].map(o => [o.value, o.text])")
    found = {}
    for label, match in LOOKS:
        hit = next((int(v) for v, name in names if match(name)), None)
        if hit is None:
            raise SystemExit(f'palette for {label!r} not found in {names}')
        found[label] = hit
    return found


async def start_music(pg) -> None:
    if MUSIC == 'none':
        return
    await pg.click('button[data-tab="music"]')
    await pg.select_option('#music', MUSIC)
    await pg.wait_for_timeout(2500)


async def main():
    table = {}
    async with async_playwright() as p:
        b = await p.chromium.launch(channel='chrome', headless=False, args=ARGS)
        pg = await b.new_page(viewport={'width': 1600, 'height': 900})
        errors = []
        pg.on('pageerror', lambda e: errors.append(str(e)))
        await pg.goto(URL)
        await pg.evaluate('localStorage.clear()')
        await pg.reload()
        await pg.wait_for_timeout(1000)
        looks = await palette_indices(pg)
        for scene in SCENES:
            for label, pal in looks.items():
                settings = {'scene': scene, 'palette': pal, 'quality': QUALITY}
                await pg.evaluate('([k, v]) => localStorage.setItem(k, v)', [KEY, json.dumps(settings)])
                await pg.reload()
                await pg.wait_for_timeout(SETTLE_MS)
                await start_music(pg)
                r = await pg.evaluate(PROBE, SECS)
                s = stats(r['t'], r['bt'])
                table.setdefault(scene, {})[label] = s.get('fps')
                print(scene, label, json.dumps(s), flush=True)
        await b.close()
    labels = [label for label, _ in LOOKS]
    print(f'\nfps (quality {QUALITY}, music {MUSIC}, {SECS:g} s each, vsync)')
    print('scene'.ljust(11) + ''.join(label.rjust(10) for label in labels))
    for scene in SCENES:
        print(scene.ljust(11) + ''.join(str(table[scene].get(label)).rjust(10) for label in labels))
    if errors:
        print('page errors:', errors)


if __name__ == '__main__':
    asyncio.run(main())
