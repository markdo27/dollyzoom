"""Per-layer levels of a Strudel preset, to balance a mix by numbers.

    python qa/strudel_layers.py <app url> preset [preset ...]

Splits the preset's top-level stack(...) into its layers, renders the whole mix and then each
layer alone through the app (all at the same fixed postgain, so levels compare), and prints each
layer's loudness against the mix and its energy per band against the mix's loudest band.
"""
import asyncio, json, sys
import numpy as np
from playwright.async_api import async_playwright
from strudel_mix import ARGS, BANDS, BPM, GRAB, db, grab

sys.stdout.reconfigure(encoding='utf-8')
URL = sys.argv[1]
PRESETS = sys.argv[2:]
POST = '.postgain(.2)'


def split_stack(code: str) -> tuple[str, list[str]]:
    """Code before stack(, and the top-level arguments of that stack."""
    start = code.index('stack(')
    i, depth, quote, args, cur = start + len('stack('), 0, None, [], []
    while i < len(code):
        c = code[i]
        if quote:
            cur.append(c)
            if c == quote:
                quote = None
        elif code.startswith('//', i):
            j = code.index('\n', i)
            cur.append(code[i:j])
            i = j
            continue
        elif c in '"\'':
            quote = c
            cur.append(c)
        elif c in '([{':
            depth += 1
            cur.append(c)
        elif c in ')]}':
            if depth == 0:
                args.append(''.join(cur).strip())
                break
            depth -= 1
            cur.append(c)
        elif c == ',' and depth == 0:
            args.append(''.join(cur).strip())
            cur = []
        else:
            cur.append(c)
        i += 1
    return code[:start], [a for a in args if a]


def active_rms(mono: np.ndarray) -> float:
    """RMS over the bars the layer plays in (within 30 dB of its loudest bar)."""
    bars = np.array_split(mono, 32)
    levels = np.array([np.sqrt(np.mean(b ** 2)) for b in bars])
    on = [b for b, v in zip(bars, levels) if v > levels.max() * 10 ** (-30 / 20)]
    return float(np.sqrt(np.mean(np.concatenate(on) ** 2)))


def bands_of(mono: np.ndarray, rate: int) -> dict[str, float]:
    n = rate
    frames = [mono[i:i + n] * np.hanning(n) for i in range(0, len(mono) - n, n // 2)]
    spec = np.mean([np.abs(np.fft.rfft(f)) ** 2 for f in frames], axis=0)
    freqs = np.fft.rfftfreq(n, 1 / rate)
    return {name: float(np.sum(spec[(freqs >= lo) & (freqs < hi)])) for name, lo, hi in BANDS}


async def render(pg, code: str) -> tuple[np.ndarray, int]:
    await pg.evaluate('window.__dzLoop = null')
    await pg.evaluate("""c => { const b = document.getElementById('strudelCode'); b.value = c;
        b.dispatchEvent(new Event('input')); document.getElementById('strudelRender').click(); }""", code)
    await pg.wait_for_timeout(300)
    await pg.wait_for_function("!document.getElementById('strudelRender').disabled && window.__dzLoop && / notes, /.test(document.getElementById('strudelInfo').textContent)", timeout=180000)
    l, r, rate = await grab(pg)
    return (l.astype(np.float64) + r) / 2 / 32767, rate


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(channel='chrome', headless=False, args=ARGS)
        ctx = await b.new_context(viewport={'width': 1400, 'height': 900})
        await ctx.add_init_script(GRAB)
        await ctx.add_init_script("localStorage.setItem('dollyzoom.settings.v2', %s); localStorage.setItem('dollyzoom.tab', 'music'); localStorage.removeItem('dollyzoom.strudel');"
                                  % json.dumps(json.dumps({'bpm': BPM})))
        pg = await ctx.new_page()
        await pg.goto(URL)
        await pg.wait_for_timeout(800)
        await pg.mouse.click(5, 5)
        await pg.wait_for_timeout(1000)
        await pg.select_option('#music', 'strudel')
        await pg.wait_for_function("!document.getElementById('strudelRender').disabled", timeout=120000)
        for preset in PRESETS:
            await pg.select_option('#strudelPreset', preset)
            await pg.wait_for_timeout(300)
            await pg.wait_for_function("!document.getElementById('strudelRender').disabled && / notes, /.test(document.getElementById('strudelInfo').textContent)", timeout=180000)
            code = await pg.input_value('#strudelCode')
            head, layers = split_stack(code)
            joined = ',\n'.join(layers)
            mix, rate = await render(pg, f'{head}stack(\n{joined}\n){POST}')
            mix_rms = float(np.sqrt(np.mean(mix ** 2)))
            mix_b = bands_of(mix, rate)
            top = max(mix_b.values())
            print(f'== {preset}: mix rms {db(mix_rms):.1f} dB, peak {db(float(np.max(np.abs(mix)))):.1f} dB | ' + ' '.join(f'{k} {10*np.log10(v/top):+.0f}' for k, v in mix_b.items()))
            ref = None
            pref = None
            for k, layer in enumerate(layers):
                solo, _ = await render(pg, f'{head}stack(\n{layer}\n){POST}')
                rms = active_rms(solo)
                ref = ref or rms
                pk = float(np.max(np.abs(solo)))
                pref = pref or pk
                lb = bands_of(solo, rate)
                label = ' '.join(l for l in layer.replace('\n', ' ').split() if not l.startswith('//'))[:52]
                print(f'  {k} {db(rms) - db(ref):+6.1f} dB vs kick, peak {db(pk) - db(pref):+5.1f} | ' + ' '.join(f'{10*np.log10(max(v,1e-20)/top):+4.0f}' for v in lb.values()) + f' | {label}')
        await b.close()


asyncio.run(main())
