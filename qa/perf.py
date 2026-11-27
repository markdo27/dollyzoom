"""Frame pacing audit on the real GPU: rAF interval stats per scene and look, plus the beat clock step evenness.

Usage: python qa/perf.py <app url> [seconds]
Prints p50/p95/max frame interval, long frames (>25 ms) and, when the app exposes window.__dzBeat,
the coefficient of variation of the beat advance per frame (judder of the animation clock).
"""
import asyncio, sys, json
sys.stdout.reconfigure(encoding='utf-8')
from playwright.async_api import async_playwright
from scenes import ARGS

URL = sys.argv[1]
SECS = float(sys.argv[2]) if len(sys.argv) > 2 else 4
SCENES = ['street', 'corridor', 'station', 'rooftop', 'alley', 'cybercity']

PROBE = """(secs) => new Promise((done) => {
  const t = [], bt = [];
  const start = performance.now();
  function f(now) {
    t.push(now); bt.push(window.__dzBeat ?? null);
    if (now - start < secs * 1000) requestAnimationFrame(f); else done({t, bt});
  }
  requestAnimationFrame(f);
})"""


def stats(t, bt):
    d = sorted(b - a for a, b in zip(t, t[1:]))
    n = len(d)
    out = {'frames': n, 'p50': round(d[n // 2], 2), 'p95': round(d[int(n * 0.95)], 2), 'max': round(d[-1], 2),
           'long': sum(1 for x in d if x > 25)}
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


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(channel='chrome', headless=False, args=ARGS)
        pg = await b.new_page(viewport={'width': 1600, 'height': 900})
        await pg.goto(URL)
        await pg.evaluate('localStorage.clear()')
        await pg.reload()
        await pg.wait_for_timeout(1000)
        noir = await pg.evaluate("[...document.querySelectorAll('#palette option')].find(o => o.text.startsWith('Noir')).value")
        music = sys.argv[3] if len(sys.argv) > 3 else None
        if music:
            await pg.select_option('#music', music)
            await pg.wait_for_timeout(2500)
        for scene in SCENES:
            await pg.select_option('#scene', scene)
            for label, pal in [('colour', '0'), ('noir', noir)]:
                await pg.select_option('#palette', pal)
                await pg.wait_for_timeout(400)
                r = await pg.evaluate(PROBE, SECS)
                print(scene, label, json.dumps(stats(r['t'], r['bt'])))
        await b.close()

asyncio.run(main())
