"""Mix check for the Strudel presets in a real browser.

    python qa/strudel_mix.py <app url> [preset ...]

Renders each preset through the app, grabs the song buffer it plays, writes it to
qa/out/strudel/<id>.wav to listen to, and prints the level and balance: RMS and crest factor,
loudness per section of the song form (the arrangement), energy per band relative to the loudest
band, and the sections the song bar shows.
"""
import asyncio, base64, json, re, sys, time, wave
from pathlib import Path
import numpy as np
from playwright.async_api import async_playwright

sys.stdout.reconfigure(encoding='utf-8')
URL = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:5190'
PRESETS = sys.argv[2:] or ['warehouse', 'acid', 'minimal', 'breakdown', 'peaktime', 'acid303', 'dub', 'hypnotic', 'detroit', 'industrial', 'minimalgroove', 'melodic']
BPM = 128
OUT = Path(__file__).parent / 'out' / 'strudel'
OUT.mkdir(parents=True, exist_ok=True)
ARGS = ['--autoplay-policy=no-user-gesture-required', '--disable-renderer-backgrounding']
FORM = re.compile(r'^[ \t]*const[ \t]+form[ \t]*=[ \t]*\{([^}\n]*)\}', re.M)
LOOP_BARS = 32
BANDS = [('sub', 20, 60), ('bass', 60, 150), ('lowmid', 150, 500), ('mid', 500, 2000), ('presence', 2000, 6000), ('air', 6000, 16000)]

# Keep the last long buffer the app builds: the finished loop out of renderStrudel.
GRAB = """
(() => {
  const Base = window.AudioBuffer;
  window.AudioBuffer = class extends Base {
    constructor(opts) {
      super(opts);
      if (opts && opts.length / opts.sampleRate > 10) window.__dzLoop = this;
    }
  };
})();
"""
DUMP = """
(ch) => {
  const b = window.__dzLoop;
  const d = b.getChannelData(Math.min(ch, b.numberOfChannels - 1));
  const out = new Int16Array(d.length);
  for (let i = 0; i < d.length; i++) out[i] = Math.max(-32767, Math.min(32767, Math.round(d[i] * 32767)));
  let s = '';
  const u8 = new Uint8Array(out.buffer);
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return { rate: b.sampleRate, data: btoa(s) };
}
"""


def db(x: float) -> float:
    return 20 * np.log10(max(x, 1e-9))


def form_of(code: str) -> list[tuple[str, int]]:
    """Sections and bars of the code's form line, or one 32-bar loop like the app."""
    m = FORM.search(code)
    if not m:
        return [('loop', LOOP_BARS)]
    parts = [e.split(':') for e in m.group(1).split(',') if e.strip()]
    return [(n.strip(), int(b)) for n, b in parts]


def analyse(left: np.ndarray, right: np.ndarray, rate: int, form: list[tuple[str, int]]) -> str:
    mono = (left + right) / 2
    rms = float(np.sqrt(np.mean(mono ** 2)))
    peak = float(np.max(np.abs(np.stack([left, right]))))
    bar = len(mono) / sum(b for _, b in form)
    sections, at = [], 0
    for name, bars in form:
        part = mono[int(at * bar):int((at + bars) * bar)]
        sections.append(f'{name} {db(float(np.sqrt(np.mean(part ** 2)))):5.1f}')
        at += bars
    # Average power spectrum over 1 s frames.
    n = rate
    frames = [mono[i:i + n] * np.hanning(n) for i in range(0, len(mono) - n, n // 2)]
    spec = np.mean([np.abs(np.fft.rfft(f)) ** 2 for f in frames], axis=0)
    freqs = np.fft.rfftfreq(n, 1 / rate)
    power = {name: float(np.sum(spec[(freqs >= lo) & (freqs < hi)])) for name, lo, hi in BANDS}
    top = max(power.values())
    bands = ' '.join(f'{k} {10 * np.log10(v / top):+5.1f}' for k, v in power.items())
    width = db(float(np.sqrt(np.mean((left - right) ** 2)))) - db(rms)
    return (f'rms {db(rms):5.1f} dB, crest {db(peak) - db(rms):4.1f} dB, side {width:+5.1f} dB\n'
            f'    per section: {" | ".join(sections)}\n'
            f'    bands: {bands}')


async def grab(pg) -> tuple[np.ndarray, np.ndarray, int]:
    chans = []
    rate = 0
    for ch in (0, 1):
        r = await pg.evaluate(DUMP, ch)
        rate = int(r['rate'])
        chans.append(np.frombuffer(base64.b64decode(r['data']), dtype=np.int16))
    return chans[0], chans[1], rate


def write_wav(path: Path, l: np.ndarray, r: np.ndarray, rate: int) -> None:
    with wave.open(str(path), 'wb') as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(np.stack([l, r], axis=1).astype('<i2').tobytes())


async def main():
    errors: list[str] = []
    async with async_playwright() as p:
        b = await p.chromium.launch(channel='chrome', headless=False, args=ARGS)
        ctx = await b.new_context(viewport={'width': 1400, 'height': 900})
        await ctx.add_init_script(GRAB)
        await ctx.add_init_script("localStorage.setItem('dollyzoom.settings.v2', %s); localStorage.setItem('dollyzoom.tab', 'music'); localStorage.removeItem('dollyzoom.strudel');"
                                  % json.dumps(json.dumps({'bpm': BPM})))
        pg = await ctx.new_page()
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.on('console', lambda m: m.type in ('error', 'warning') and errors.append(m.text))
        await pg.goto(URL)
        await pg.wait_for_timeout(800)
        await pg.mouse.click(5, 5)
        await pg.wait_for_timeout(1000)
        await pg.select_option('#music', 'strudel')
        await pg.wait_for_function("!document.getElementById('strudelRender').disabled", timeout=120000)
        for preset in PRESETS:
            await pg.evaluate('window.__dzLoop = null')
            t0 = time.time()
            await pg.select_option('#strudelPreset', preset)
            await pg.wait_for_timeout(300)
            await pg.wait_for_function("!document.getElementById('strudelRender').disabled && window.__dzLoop && / notes, /.test(document.getElementById('strudelInfo').textContent)", timeout=180000)
            secs = time.time() - t0
            info = await pg.inner_text('#strudelInfo')
            form = form_of(await pg.input_value('#strudelCode'))
            l, r, rate = await grab(pg)
            write_wav(OUT / f'{preset}.wav', l, r, rate)
            print(f'{preset:14} {secs:5.1f}s | {info}')
            print('   ', analyse(l / 32767, r / 32767, rate, form))
            await pg.wait_for_timeout(500)
            segs = await pg.locator('#song .songbar-seg').count()
            shown = not await pg.locator('#song').evaluate("e => e.classList.contains('hidden')")
            label = await pg.inner_text('#song .songbar-label') if shown else ''
            want = len(form) if len(form) > 1 else 0
            ok = (segs == want) and (shown == (want > 0))
            print(f'    song bar: {"shown" if shown else "hidden"}, {segs} sections, "{label}"', '' if ok else f'<- expected {want}')
            if not ok:
                errors.append(f'{preset}: song bar shows {segs} sections, expected {want}')
        await b.close()
    print('console:', errors or 'none')


if __name__ == '__main__':
    asyncio.run(main())
