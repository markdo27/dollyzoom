"""Plays every Strudel preset in a real browser: picks 'Strudel code', renders each pattern, and
prints render time, the info line, the RMS at the speakers and how the beat clock moves. Then
changes the tempo while playing and checks the loop is rendered again and the clock carries on.
Usage: python qa/strudel.py http://localhost:5190
"""
import asyncio, json, math, sys, time
from playwright.async_api import async_playwright

sys.stdout.reconfigure(encoding='utf-8')
URL = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:5190'
PRESETS = ['warehouse', 'acid', 'minimal', 'breakdown']

ARGS = ['--use-angle=d3d11', '--autoplay-policy=no-user-gesture-required',
        '--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding']
TAP = """
(() => {
  const orig = AudioNode.prototype.connect;
  window.__dzRms = 0;
  AudioNode.prototype.connect = function (dest, ...rest) {
    // Strudel renders on an OfflineAudioContext; only the speakers count.
    if (dest instanceof AudioDestinationNode && !(this.context instanceof OfflineAudioContext) && !this.__dzTapped) {
      this.__dzTapped = true;
      const an = this.context.createAnalyser();
      an.fftSize = 2048;
      orig.call(this, an);
      const buf = new Float32Array(2048);
      setInterval(() => {
        an.getFloatTimeDomainData(buf);
        let s = 0;
        for (const v of buf) s += v * v;
        window.__dzRms = Math.sqrt(s / buf.length);
      }, 40);
    }
    return orig.call(this, dest, ...rest);
  };
})();
"""


async def level(pg, ms=2500):
    """Mean RMS (dBFS) and how far the beat clock moved over `ms`, plus any backwards step."""
    vals, beats = [], []
    for _ in range(ms // 100):
        await pg.wait_for_timeout(100)
        vals.append(await pg.evaluate('window.__dzRms'))
        beats.append(await pg.evaluate('window.__dzBeat ?? 0'))
    import math
    mean = sum(vals) / len(vals)
    back = min((b - a for a, b in zip(beats, beats[1:])), default=0)
    db = 20 * math.log10(mean) if mean > 0 else -999
    return f'rms {db:6.1f} dB, beats +{beats[-1] - beats[0]:5.2f}, worst step {back:+.3f}'


async def wait_render(pg, timeout_s=90):
    t0 = time.time()
    await pg.wait_for_function("!document.getElementById('strudelRender').disabled", timeout=timeout_s * 1000)
    return time.time() - t0


async def main():
    errors = []
    async with async_playwright() as p:
        b = await p.chromium.launch(channel='chrome', headless=False, args=ARGS)
        ctx = await b.new_context(viewport={'width': 1400, 'height': 900})
        await ctx.add_init_script(TAP)
        await ctx.add_init_script("localStorage.setItem('dollyzoom.settings.v2', %s); localStorage.setItem('dollyzoom.tab', 'music'); localStorage.removeItem('dollyzoom.strudel');"
                                  % json.dumps(json.dumps({'bpm': 128})))
        pg = await ctx.new_page()
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.on('console', lambda m: m.type == 'error' and errors.append(m.text))
        await pg.goto(URL)
        await pg.wait_for_timeout(800)
        await pg.mouse.click(5, 5)
        await pg.wait_for_timeout(1500)
        info = lambda: pg.inner_text('#strudelInfo')
        await pg.select_option('#music', 'strudel')
        await pg.wait_for_timeout(200)
        secs = await wait_render(pg)
        await pg.wait_for_timeout(600)
        print(f'warehouse  {secs:5.1f}s |', await info(), '|', await level(pg))
        for preset in PRESETS[1:]:
            await pg.select_option('#strudelPreset', preset)
            await pg.wait_for_timeout(200)
            secs = await wait_render(pg)
            await pg.wait_for_timeout(600)
            print(f'{preset:10} {secs:5.1f}s |', await info(), '|', await level(pg))
        # Tempo change while playing: re-render, then carry on.
        await pg.evaluate("""() => { const r = document.getElementById('bpm'); r.value = '140'; r.dispatchEvent(new Event('input', {bubbles: true})); }""")
        await pg.wait_for_timeout(700)
        secs = await wait_render(pg)
        await pg.wait_for_timeout(600)
        print(f'bpm 140    {secs:5.1f}s |', await info(), '|', await level(pg))
        # A broken pattern reports an error and leaves the last loop playing.
        await pg.fill('#strudelCode', 's("sbd*4").nope(')
        await pg.click('#strudelRender')
        await wait_render(pg)
        print('broken     |', await info(), '|', await level(pg, 1500))
        await pg.screenshot(path='qa/out/strudel-tab.png')
        await b.close()
    print('errors:', errors or 'none')


asyncio.run(main())
