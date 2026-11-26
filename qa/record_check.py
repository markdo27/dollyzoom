"""Clicks the record button at 240 BPM / 8 beats and checks a WebM download arrives."""
import json, sys, pathlib
from playwright.sync_api import sync_playwright

url = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:4317/"
out = pathlib.Path(__file__).parent / "out" / "record.webm"
settings = {"bpm": 240, "recordBeats": 8, "aspect": "16:9"}
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome", headless=False, args=["--use-angle=d3d11"])
    page = b.new_page(accept_downloads=True)
    errors = []
    page.on("console", lambda m: m.type == "error" and errors.append(m.text))
    page.goto(url)
    page.evaluate("s => localStorage.setItem('dollyzoom.settings.v1', s)", json.dumps(settings))
    page.reload()
    page.wait_for_timeout(1000)
    with page.expect_download(timeout=20000) as d:
        page.click("#record")
    d.value.save_as(out)
    print("status:", page.inner_text("#status"))
    print("bytes:", out.stat().st_size, "errors:", errors or "none")
    b.close()
