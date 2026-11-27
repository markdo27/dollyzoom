"""Level mode in a real browser: opens the Chơi tab, plays level 1 by pressing Space on the notes
(read from the window.__dzGame debug hook), skips a few on purpose, checks the results, the unlock of
level 2, that Esc / Thoát put back the scene and palette from before, and a phone-size run.
Serve with: npx vite --port 5182 --strictPort --config qa/vite.game.config.mjs (no HMR: a reload mid-level breaks the run)
Usage: python qa/game.py http://localhost:5182
"""
import asyncio, json, sys
from pathlib import Path
from playwright.async_api import async_playwright

sys.stdout.reconfigure(encoding='utf-8')
URL = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:5182'
OUT = Path(__file__).parent / 'out'
OUT.mkdir(parents=True, exist_ok=True)
ARGS = ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu', '--autoplay-policy=no-user-gesture-required',
        '--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding']
BEFORE = {'scene': 'station', 'palette': 0, 'track': 'noir', 'bpm': 100, 'punch': 0}
INIT = "if (!sessionStorage.getItem('qaInit')) { sessionStorage.setItem('qaInit', '1'); localStorage.setItem('dollyzoom.settings.v2', %s); }" \
       % json.dumps(json.dumps(BEFORE))
SKIP = {10, 11, 40}          # notes left unplayed on purpose: late misses
SHOT_AFTER = 9               # mid-play screenshot right after this note (the next two are skipped)
NUDGE = {20: 0.08, 21: -0.075, 50: 0.085}   # notes pressed this many seconds late (+) or early (-): Tốt
LEAD = 0.006                 # seconds the key press takes to reach the page


async def state(pg):
    return await pg.evaluate('window.__dzGame.state()')


async def wait_phase(pg, phase, timeout=200):
    for _ in range(timeout * 10):
        s = await state(pg)
        if s['phase'] == phase:
            return s
        await pg.wait_for_timeout(100)
    raise RuntimeError(f'phase {phase} never came, last {s["phase"]}')


async def press_at(pg, beat, spb, nudge=0.0):
    """Sleeps until the picture clock reaches `beat` (+ `nudge` seconds), then presses Space. Returns the clock it pressed at."""
    while True:
        b = await pg.evaluate('window.__dzGame.clock()')
        rem = (beat - b) * spb + nudge
        if rem <= LEAD:
            break
        if rem > 0.03:
            await asyncio.sleep(rem - 0.025)
    await pg.keyboard.down('Space')
    await pg.keyboard.up('Space')
    return b


async def picked(pg):
    return {'scene': await pg.input_value('#scene'), 'palette': await pg.input_value('#palette'),
            'track': await pg.input_value('#track'), 'bpm': await pg.input_value('#bpm'),
            'saved': await pg.evaluate("JSON.parse(localStorage.getItem('dollyzoom.settings.v2') || '{}')")}


def same_as_before(p):
    saved = p['saved']
    return (p['scene'] == BEFORE['scene'] and p['palette'] == str(BEFORE['palette']) and p['track'] == BEFORE['track']
            and p['bpm'] == str(BEFORE['bpm']) and saved.get('scene') == BEFORE['scene'] and saved.get('palette') == BEFORE['palette']
            and saved.get('punch') == BEFORE['punch'])


async def play_level_one(pg):
    await pg.click('.tabs [data-tab="play"]')
    await pg.wait_for_timeout(300)
    print('menu:', (await pg.inner_text('#gameMenu')).replace('\n', ' | '))
    await pg.click('[data-start="pho-dem"]')
    s = await wait_phase(pg, 'playing', 30)
    print(f"level {s['level']}: {len(s['notes'])} notes, {s['bpm']} BPM, first note beat {s['notes'][0]}")
    print('during level:', {k: v for k, v in (await picked(pg)).items() if k != 'saved'},
          'panel inert:', await pg.evaluate("document.querySelector('.panel').inert"))
    spb = 60 / s['bpm']
    offsets = []
    for i, beat in enumerate(s['notes']):
        if i in SKIP:
            continue
        at = await press_at(pg, beat, spb, NUDGE.get(i, 0.0))
        if i not in NUDGE:
            offsets.append((at - beat) * spb * 1000)
        if i == SHOT_AFTER:
            await pg.wait_for_timeout(60)
            await pg.locator('#stage').screenshot(path=str(OUT / 'game-play.png'))
    s = await wait_phase(pg, 'results', 30)
    marks = s['marks']
    hits = [m for i, m in enumerate(marks) if i not in SKIP and i not in NUDGE]
    print('counts:', s['counts'], 'score', s['score'], 'max combo', s['maxCombo'], 'stray', s['stray'])
    print('skipped notes judged:', [marks[i] for i in sorted(SKIP)], '| nudged notes judged:', [marks[i] for i in sorted(NUDGE)])
    print(f'played notes: {hits.count("perfect")} perfect, {hits.count("good")} good, {hits.count("miss")} miss;'
          f' press offset mean {sum(offsets) / len(offsets):+.1f} ms, worst {max(offsets, key=abs):+.1f} ms')
    print('result:', s['result'])
    await pg.wait_for_timeout(400)
    await pg.screenshot(path=str(OUT / 'game-result.png'))
    print('results card:', (await pg.inner_text('.dz-res-card')).replace('\n', ' | '))
    return s


async def desktop(b, errors):
    ctx = await b.new_context(viewport={'width': 1400, 'height': 900})
    await ctx.add_init_script(INIT)
    pg = await ctx.new_page()
    pg.on('pageerror', lambda e: errors.append(f'desktop: {e}'))
    pg.on('console', lambda m: m.type == 'error' and errors.append(f'desktop console: {m.text}'))
    await pg.goto(URL)
    await pg.wait_for_timeout(1500)
    print('before:', {k: v for k, v in (await picked(pg)).items() if k != 'saved'})
    s = await play_level_one(pg)
    print('progress saved:', await pg.evaluate("localStorage.getItem('dollyzoom.game.v1')"))
    await pg.click('.dz-res-actions button:has-text("Thoát")')
    await wait_phase(pg, 'idle', 10)
    await pg.wait_for_timeout(600)
    p = await picked(pg)
    print('after Thoát:', {k: v for k, v in p.items() if k != 'saved'}, '| restored:', same_as_before(p))
    lvl2 = pg.locator('[data-level="cho-dem"]')
    print('level 2 unlocked:', await lvl2.locator('[data-start]').count() == 1, '|', (await lvl2.inner_text()).replace('\n', ' | '))

    # Level 2 for a few seconds, then Esc in the middle of it.
    await pg.click('[data-start="cho-dem"]')
    s = await wait_phase(pg, 'playing', 30)
    print(f"level {s['level']}: {len(s['notes'])} notes ({s['kinds'].count('off')} off-beats), {s['bpm']} BPM")
    spb = 60 / s['bpm']
    for beat in s['notes'][:8]:
        await press_at(pg, beat, spb)
    s = await state(pg)
    print('level 2 first 8:', s['marks'][:8], 'combo', s['combo'])
    await pg.locator('#stage').screenshot(path=str(OUT / 'game-play-2.png'))
    await pg.keyboard.press('Escape')
    await wait_phase(pg, 'idle', 10)
    await pg.wait_for_timeout(600)
    p = await picked(pg)
    print('after Esc:', {k: v for k, v in p.items() if k != 'saved'}, '| restored:', same_as_before(p),
          '| panel inert:', await pg.evaluate("document.querySelector('.panel').inert"),
          '| status:', await pg.inner_text('#status'))
    await pg.screenshot(path=str(OUT / 'game-menu.png'))
    await ctx.close()


async def mobile(b, errors):
    ctx = await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
    await ctx.add_init_script(INIT)
    pg = await ctx.new_page()
    pg.on('pageerror', lambda e: errors.append(f'mobile: {e}'))
    pg.on('console', lambda m: m.type == 'error' and errors.append(f'mobile console: {m.text}'))
    await pg.goto(URL)
    await pg.wait_for_timeout(1500)
    await pg.tap('.tabs [data-tab="play"]')
    await pg.wait_for_timeout(300)
    await pg.screenshot(path=str(OUT / 'game-mobile-menu.png'))
    # On a phone the stage sticks to the top and the tabs to the bottom: scroll the button into the gap between.
    await pg.eval_on_selector('[data-start="pho-dem"]', """el => {
      const stage = document.getElementById('stage').getBoundingClientRect().bottom;
      const tabs = document.querySelector('.tabs').getBoundingClientRect().top;
      const r = el.getBoundingClientRect();
      window.scrollBy(0, r.top + r.height / 2 - (stage + tabs) / 2);
    }""")
    await pg.wait_for_timeout(200)
    await pg.tap('[data-start="pho-dem"]')
    s = await wait_phase(pg, 'playing', 30)
    spb = 60 / s['bpm']
    box = await pg.locator('#viewport').bounding_box()
    for beat in s['notes'][:6]:
        while (rem := (beat - await pg.evaluate('window.__dzGame.clock()')) * spb) > LEAD:
            if rem > 0.03:
                await asyncio.sleep(rem - 0.025)
        await pg.touchscreen.tap(box['x'] + box['width'] * 0.6, box['y'] + box['height'] * 0.4)
    await pg.wait_for_timeout(250)
    s = await state(pg)
    print('mobile taps, first 6:', s['marks'][:6], 'combo', s['combo'])
    await pg.screenshot(path=str(OUT / 'game-mobile.png'))
    await pg.tap('.dz-quit')
    await wait_phase(pg, 'idle', 10)
    print('mobile quit restored:', same_as_before(await picked(pg)))
    await ctx.close()


async def main():
    errors = []
    async with async_playwright() as p:
        b = await p.chromium.launch(channel='chrome', headless=False, args=ARGS)
        await desktop(b, errors)
        await mobile(b, errors)
        await b.close()
    print('errors:', errors or 'none')


asyncio.run(main())
