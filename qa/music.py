"""Plays every built-in song in a real browser and switches track and stems while it plays.

Taps whatever connects to the speakers with an AnalyserNode and prints the RMS level, the beat
clock and the status line per step, so silence, a stuck clock or a page error shows up.
Usage: python qa/music.py http://localhost:4173
"""
import asyncio, json, sys
from playwright.async_api import async_playwright

sys.stdout.reconfigure(encoding='utf-8')
URL = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:4173'
ARGS = ['--use-angle=d3d11', '--autoplay-policy=no-user-gesture-required',
        '--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding']
TAP = """
(() => {
  const orig = AudioNode.prototype.connect;
  window.__dzRms = 0;
  AudioNode.prototype.connect = function (dest, ...rest) {
    if (dest instanceof AudioDestinationNode && !this.__dzTapped) {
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


async def main():
    errors = []
    async with async_playwright() as p:
        b = await p.chromium.launch(channel='chrome', headless=False, args=ARGS)
        ctx = await b.new_context(viewport={'width': 1400, 'height': 900})
        await ctx.add_init_script(TAP)
        await ctx.add_init_script("localStorage.setItem('dollyzoom.settings.v2', %s); localStorage.setItem('dollyzoom.tab', 'music');"
                                  % json.dumps(json.dumps({'track': 'synthwave', 'stems': 'full', 'bpm': 90})))
        pg = await ctx.new_page()
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.on('console', lambda m: m.type in ('error', 'warning') and errors.append(m.text))
        await pg.goto(URL)
        await pg.wait_for_timeout(800)
        await pg.mouse.click(5, 5)  # the first gesture unlocks audio
        await pg.wait_for_timeout(2500)
        status = lambda: pg.inner_text('#status')
        section = lambda: pg.inner_text('#synthSection')
        print('synthwave full |', await level(pg), '|', await status(), '|', await section())
        for track in ['acid', 'noir', 'techno', 'synthwave']:
            await pg.select_option('#track', track)
            await pg.wait_for_timeout(2200)
            print(f'{track:9} full |', await level(pg), '|', await status(), '|', await section())
            await pg.select_option('#stems', 'beat')
            await pg.wait_for_timeout(300)
            print(f'{track:9} beat |', await level(pg, 1500), '|', await status())
            await pg.select_option('#stems', 'full')
        await pg.screenshot(path='qa/out/music-tab.png', full_page=True)
        await b.close()
    print('errors:', errors or 'none')


asyncio.run(main())
