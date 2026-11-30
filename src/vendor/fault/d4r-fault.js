// GENERATED from dead4rat-v3/ui-kit/fault/d4r-fault.js (a3d534be) - DO NOT EDIT BY HAND
/* DEAD4RAT FAULT layer: runs the FAULT engine (fault-engine.js, MIT, JAS.BLACK) over an app's render canvas.
 * Shared by 001 Terminal Decay, 002 The Eye and 003 Dollyzoom. Plain script: works as a <script> tag and as a
 * Vite side-effect import. Needs window.FaultEngine (load fault-engine.js first).
 *
 *   const fault = D4RFault.mount({ source: canvas, actions: '.d4r-actions', auto: false });
 *   // after the app draws a frame (needed when the app canvas has preserveDrawingBuffer: false):
 *   fault.capture();
 *
 * Off by default. Only the render canvas is processed, never the UI. Output is capped at 1920x1080 (960 on the long
 * side for small screens) and about 30 fps, and steps its resolution down if the host app starts dropping frames.
 */
(function () {
  'use strict';
  if (typeof window === 'undefined' || window.D4RFault) return;

  const STORE_KEY = 'd4r-fault';
  const FRAME_MS = 1000 / 30 - 2;          // render at most ~30 fps
  const MAX_W = 1920, MAX_H = 1080;        // output cap
  const SMALL_LONG_SIDE = 960;             // cap for phones and small windows
  const SMALL_SCREEN = 700;                // min(innerWidth, innerHeight) under this counts as small
  const SCALE_STEPS = [1, 0.75, 0.5];      // adaptive resolution steps
  const SLOW_FPS = 40;                     // host fps under this (or 80% of its own baseline) is "slow"
  const SLOW_WINDOW_MS = 2000;             // sustained slowness before stepping down
  const BARS_W = 256, BARS_H = 144;        // small greyscale interferer for the "mixB" looks
  const NARROW_QUERY = '(max-width: 767.98px)';

  // Every FAULT parameter at its default (from the FAULT app's control definitions).
  const DEFAULTS = Object.freeze({
    frequency: 1.02, resonance: 0.66, drive: 2.8, secondary: 0.25, fold: 0.3, relief: 0, flatten: 0.65, reliefGain: 3,
    droop: 0.45, streak: 0, threshold: -0.1, windowWidth: 1.5, feedback: 0.15, delay: 7, mixB: 0, mixDrift: 0.6,
    safety: 1, lock: 1, drift: 0.3, tear: 0, roll: 0, sharpness: 0.65, detail: 0.8, scanDisp: 0, scanCount: 110,
    colorize: 0, colorBands: 6, colorShift: 0.55, frameFeedback: 0, zoom: 0.3, rotation: 0.2, sourceGain: 1, tint: 0,
    saturation: 1.2, comb: 0, contrast: 1, scanlines: 0.06, wet: 1, leak: 0, weave: 0, disorder: 0.8, carrierScale: 1,
    smear: 0, crt: 0, mask: 1, pixelSize: 6, phosphor: 0.25, beam: 0.7, lines: 288, picture: 1.2, black: 0.07,
    focus: 0.6, vivid: 0.6, cool: 0, mono: 0, monoTint: 0, persist: 0, converge: 0, shape: 0, curve: 0, cylinder: 0,
    bloom: 0, halation: 0.4, glass: 0.4, vignette: 0, grille: 0, keyMode: 0, keyLow: 0.5, keyHigh: 1, keyTol: 0.18,
    keySoft: 0.06, cloak: 0, cloakMode: 0, cloakX: 0, cloakY: 0, wandTol: 0.14, maskFeather: 3, maskInvert: 0,
    trackFollow: 1, trackReach: 0.35, partSpread: 0.2, keyR: 1, keyG: 0, keyB: 0,
  });

  // A plain black-and-white tube under every look, so looks that do not pick a tube still come out mono.
  const MONO_TUBE = Object.freeze({
    crt: 1, picture: 1.25, black: 0.08, beam: 0.85, lines: 288, focus: 0.75, bloom: 0.3, halation: 0.4, glass: 0.2,
    vignette: 0.3,
  });
  // Forced last: neutral white phosphor (monoTint 3 is the DEAD4RAT patch in fault-engine.js), no RGB mask.
  const MONO_FORCE = Object.freeze({ crt: 1, mono: 1, monoTint: 3, cool: 0, vivid: 0, mask: 0, phosphor: 0 });

  // Seven looks taken from FAULT's own presets, all rendered through the mono tube.
  const LOOKS = Object.freeze([
    { id: 'chrome', name: 'Chrome', values: { comb: 1, relief: 1, flatten: 0.55, reliefGain: 7.5, droop: 0.5, streak: 0.2, frequency: 0.5, resonance: 0.5, drive: 0.2, secondary: 0, fold: 0, feedback: 0, tear: 0, leak: 0, smear: 0, saturation: 0, contrast: 1.5, detail: 0, sharpness: 1.2, scanlines: 0, picture: 1.6, black: 0.16, beam: 0.8, focus: 0.8, bloom: 0.5, halation: 0.5, glass: 0.2, vignette: 0.35 } },
    { id: 'emboss', name: 'Emboss', values: { comb: 1, relief: 1, flatten: 0.9, reliefGain: 6.5, droop: 0.5, streak: 0.25, frequency: 0.5, resonance: 0.5, drive: 0.2, secondary: 0, fold: 0, feedback: 0, leak: 0, weave: 0, smear: 0.15, saturation: 1.6, contrast: 1.45, detail: 0, sharpness: 1.1, scanlines: 0, picture: 1.4, black: 0.14, beam: 0.75, focus: 0.8, cylinder: 1, bloom: 0.35, halation: 0.2, glass: 0.15, vignette: 0.3 } },
    { id: 'silver', name: 'Silver', values: { relief: 1, flatten: 0.85, reliefGain: 8, droop: 0.55, streak: 0.5, frequency: 0.5, resonance: 0.7, drive: 0.5, secondary: 0.3, fold: 0, feedback: 0, leak: 0.5, weave: 0.6, carrierScale: 2.6, smear: 0.5, saturation: 2.3, contrast: 1.5, detail: 0, sharpness: 1.2, scanlines: 0, picture: 1.15, black: 0.06, beam: 0.85, focus: 0.85, cylinder: 1, bloom: 0.25, halation: 0.25, glass: 0.3, vignette: 0.25 } },
    { id: 'scan', name: 'Scan', values: { scanDisp: 1, scanCount: 300, colorize: 0, colorShift: 1, comb: 1, frequency: 0.6, resonance: 0.4, drive: 0.2, secondary: 0, fold: 0, feedback: 0, tear: 0, saturation: 0.9, contrast: 1.2, detail: 0.5, sharpness: 0.6, scanlines: 0, picture: 1.45, black: 0.1, beam: 0, focus: 0.7, bloom: 0.7, halation: 0.7, glass: 0.3, vignette: 0.3 } },
    { id: 'lostlock', name: 'Lost lock', values: { frequency: 0.75, drive: 2.7, resonance: 0.8, fold: 0.3, safety: 0, lock: 0, drift: 2.1, tear: 0.7, mixB: 0.35, mixDrift: 1.1, feedback: 0.3 } },
    { id: 'afterimage', name: 'Afterimage', values: { drive: 1.2, fold: 0.12, feedback: 0.1, frameFeedback: 0.86, zoom: 0.75, rotation: 0.55, saturation: 1.6 } },
    { id: 'ghost', name: 'Ghost', values: { comb: 0, frequency: 0.45, resonance: 0.75, drive: 1.1, secondary: 0.2, fold: 0, feedback: 0.42, delay: 22, tear: 0, streak: 0.6, smear: 0.85, leak: 0.25, weave: 0.5, carrierScale: 2, saturation: 1.9, tint: 0.25, contrast: 1.15, detail: 0, sharpness: 0.25, scanlines: 0, picture: 1.3, black: 0.1, beam: 0.6, focus: 0.35, bloom: 0.6, halation: 0.7, glass: 0.5, vignette: 0.45 } },
  ]);

  const lookIndex = (id) => Math.max(0, LOOKS.findIndex((l) => l.id === id));
  const LOOK_VALUES = Object.freeze(LOOKS.map((l) =>
    Object.freeze({ ...DEFAULTS, ...MONO_TUBE, ...l.values, ...MONO_FORCE, bypass: 0, maskView: 0 })));

  function readStore() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
      return { on: raw.on === true, look: LOOKS[lookIndex(raw.look)].id };
    } catch {
      return { on: false, look: LOOKS[0].id };
    }
  }
  function writeStore(state) {
    try { localStorage.setItem(STORE_KEY, JSON.stringify({ on: state.on, look: state.look })); } catch { /* storage off */ }
  }

  // Greyscale take on FAULT's colour bars: the second signal that "Lost lock" bleeds in.
  function drawBars(canvas, t) {
    const ctx = canvas.getContext('2d');
    const w = canvas.width, h = canvas.height;
    const greys = [223, 200, 170, 140, 110, 80, 50];
    greys.forEach((g, i) => { ctx.fillStyle = `rgb(${g},${g},${g})`; ctx.fillRect(i * w / 7, 0, w / 7 + 1, h * 0.76); });
    ctx.fillStyle = '#111';
    ctx.fillRect(0, h * 0.76, w, h * 0.24);
    ctx.fillStyle = '#fff';
    ctx.fillRect((t * 80) % w, 0, 2, h);
  }

  function outputSize(cssW, cssH, scale) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const small = Math.min(window.innerWidth, window.innerHeight) < SMALL_SCREEN;
    const capW = small ? SMALL_LONG_SIDE : MAX_W, capH = small ? SMALL_LONG_SIDE : MAX_H;
    const w = cssW * dpr, h = cssH * dpr;
    const fit = Math.min(1, capW / w, capH / h) * scale;
    const even = (n) => Math.max(2, Math.round(n * fit / 2) * 2);
    return [even(w), even(h)];
  }

  const resolveEl = (ref) =>
    (typeof ref === 'function' ? ref() : typeof ref === 'string' ? document.querySelector(ref) : ref) || null;
  const isNarrow = () => !!(window.matchMedia && window.matchMedia(NARROW_QUERY).matches);
  // Active mounted instances, so shared Capture/Snap can read the live FAULT canvas automatically.
  const INSTANCES = new Set();

  function activeCanvas(source) {
    for (const inst of INSTANCES) {
      const c = inst.canvasFor(source);
      if (c) return c;
    }
    return null;
  }

  function mount(opts) {
    const options = { auto: false, before: null, ...(opts || {}) };
    let state = readStore();
    let engine = null, broken = typeof window.WebGL2RenderingContext !== 'function', destroyed = false;
    let overlay = null, bars = null, button = null, select = null, observer = null, rafId = 0;
    let simTime = 0, lastRender = 0, lastHost = 0, hostEma = 0, baseline = 0, slowSince = 0, scaleStep = 0;
    let layoutKey = '';

    function ensureOverlay(src) {
      if (overlay && overlay.isConnected && overlay.previousElementSibling === src) return overlay;
      if (!overlay) {
        overlay = document.createElement('canvas');
        overlay.className = 'd4r-fault-canvas';
        overlay.setAttribute('aria-hidden', 'true');
        // A lost GPU context would freeze the last frame over the live picture; turn FAULT off instead.
        overlay.addEventListener('webglcontextlost', () => { if (!destroyed) fail(new Error('WebGL context lost')); });
      }
      src.after(overlay);
      layoutKey = '';
      return overlay;
    }

    // Keep the overlay exactly on top of the source canvas. Returns false while the source has no size.
    function layout(src) {
      const cs = getComputedStyle(src);
      const fixed = cs.position === 'fixed';
      const r = fixed ? src.getBoundingClientRect() : null;
      const box = fixed
        ? [r.left, r.top, r.width, r.height]
        : [src.offsetLeft, src.offsetTop, src.offsetWidth, src.offsetHeight];
      const z = cs.zIndex === 'auto' ? '' : cs.zIndex;
      const key = `${fixed}|${box.join(',')}|${z}|${scaleStep}|${window.innerWidth}x${window.innerHeight}`;
      if (key === layoutKey) return box[2] > 0 && box[3] > 0;
      layoutKey = key;
      const s = overlay.style;
      s.position = fixed ? 'fixed' : 'absolute';
      s.left = `${box[0]}px`; s.top = `${box[1]}px`;
      s.width = `${box[2]}px`; s.height = `${box[3]}px`;
      s.zIndex = z;
      if (!(box[2] > 0 && box[3] > 0)) return false;
      const [w, h] = outputSize(box[2], box[3], SCALE_STEPS[scaleStep]);
      if (engine) engine.resize(w, h); else { overlay.width = w; overlay.height = h; }
      return true;
    }

    function fail(err) {
      broken = true;
      console.warn('[D4RFault] turned off:', err && err.message ? err.message : err);
      setOn(false, { persist: false });
    }

    function ensureEngine() {
      if (engine || broken) return engine;
      if (typeof window.FaultEngine !== 'function') { fail(new Error('fault-engine.js is not loaded')); return null; }
      try {
        engine = new window.FaultEngine(overlay);
        engine.quality = 1;
        bars = document.createElement('canvas');
        bars.width = BARS_W; bars.height = BARS_H;
        drawBars(bars, 0);
        layoutKey = '';
      } catch (e) { engine = null; fail(e); }
      return engine;
    }

    // Watch the host's own frame rate; step FAULT's resolution down (never up) if FAULT makes it drop.
    function trackHostFps(now) {
      if (lastHost) {
        const dt = Math.min(now - lastHost, 250);
        hostEma = hostEma ? hostEma * 0.9 + dt * 0.1 : dt;
        if (!state.on) baseline = 1000 / hostEma;
      }
      lastHost = now;
      if (!state.on || scaleStep >= SCALE_STEPS.length - 1 || !hostEma) return;
      // Auto mode has no baseline (no loop runs while off), so it falls back to SLOW_FPS. The step resets on each turn-on.
      const limit = baseline ? Math.min(SLOW_FPS, baseline * 0.8) : SLOW_FPS;
      if (1000 / hostEma >= limit) { slowSince = 0; return; }
      if (!slowSince) slowSince = now;
      else if (now - slowSince > SLOW_WINDOW_MS) { scaleStep += 1; slowSince = 0; layoutKey = ''; }
    }

    // Call right after the host app draws its frame. Cheap no-op while FAULT is off.
    function capture() {
      if (destroyed) return;
      const now = performance.now();
      trackHostFps(now);
      if (!state.on || broken || document.hidden) return;
      if (now - lastRender < FRAME_MS) return;
      const src = resolveEl(options.source);
      if (!src || !src.width || !src.height) return;
      ensureOverlay(src);
      if (!ensureEngine() || !layout(src)) return;
      const dt = lastRender ? Math.min((now - lastRender) / 1000, 0.1) : 0;
      lastRender = now;
      simTime += dt;
      const values = LOOK_VALUES[lookIndex(state.look)];
      if (values.mixB > 0) drawBars(bars, simTime * 0.7);
      try {
        engine.render(src, bars, values, simTime, dt);
        overlay.style.display = 'block';
      } catch (e) { fail(e); }
    }

    function loop() { rafId = requestAnimationFrame(loop); capture(); }
    function syncLoop() {
      const want = options.auto && state.on && !destroyed;
      if (want && !rafId) rafId = requestAnimationFrame(loop);
      if (!want && rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    }

    function renderControls() {
      if (!button) return;
      const look = LOOKS[lookIndex(state.look)];
      button.disabled = broken;
      button.setAttribute('aria-pressed', state.on ? 'true' : 'false');
      button.textContent = state.on && isNarrow() ? look.name : 'Fault';
      button.title = broken ? 'FAULT needs WebGL 2 with float render targets'
        : state.on ? `FAULT: ${look.name}. Click to turn off` : 'FAULT: signal effects on the picture';
      if (select) { select.hidden = !state.on; select.value = look.id; }
    }

    function setOn(on, { persist = true } = {}) {
      state = { ...state, on: !!on && !broken };
      if (persist) writeStore(state);
      if (!state.on && overlay) { overlay.style.display = 'none'; lastRender = 0; }
      // Each turn-on starts again at full resolution, so one slow spell does not stick until reload.
      if (state.on) { slowSince = 0; scaleStep = 0; layoutKey = ''; if (engine) engine.clear(); }
      syncLoop();
      renderControls();
    }

    function setLook(id) {
      state = { ...state, look: LOOKS[lookIndex(id)].id };
      writeStore(state);
      if (engine) engine.clear();
      renderControls();
    }

    // Desktop: the button toggles and the menu picks the look. Phones have no room for the menu,
    // so a tap there steps through the looks and the step after the last one turns FAULT off.
    function onButton() {
      if (!state.on) { setOn(true); return; }
      if (!isNarrow()) { setOn(false); return; }
      const next = lookIndex(state.look) + 1;
      if (next >= LOOKS.length) { setLook(LOOKS[0].id); setOn(false); } else setLook(LOOKS[next].id);
    }

    function buildControls() {
      button = document.createElement('button');
      button.type = 'button';
      button.className = 'd4r-top-btn d4r-fault-btn';
      button.addEventListener('click', onButton);
      select = document.createElement('select');
      select.className = 'd4r-top-btn d4r-top-opt d4r-fault-look';
      select.setAttribute('aria-label', 'FAULT look');
      LOOKS.forEach((l) => {
        const o = document.createElement('option');
        o.value = l.id; o.textContent = l.name;
        select.appendChild(o);
      });
      select.addEventListener('change', () => setLook(select.value));
      renderControls();
    }

    // Frameworks re-render the top bar; put the controls back whenever they fall out of it.
    function placeControls() {
      if (!button || destroyed) return;
      const host = resolveEl(options.actions);
      if (!host || (button.parentNode === host && select.parentNode === host)) return;
      const anchor = options.before ? host.querySelector(options.before) : null;
      host.insertBefore(button, anchor && anchor.parentNode === host ? anchor : host.firstChild);
      button.after(select);
    }

    if (options.actions != null) {
      buildControls();
      placeControls();
      let queued = false;
      observer = new MutationObserver(() => {
        if (queued) return;
        queued = true;
        requestAnimationFrame(() => { queued = false; placeControls(); });
      });
      observer.observe(document.body, { childList: true, subtree: true });
      window.addEventListener('resize', renderControls);
    }
    syncLoop();

    function activeOverlay() {
      return state.on && !broken && !destroyed && overlay && overlay.width > 0 && overlay.height > 0 ? overlay : null;
    }

    const entry = {
      canvasFor: (src) => {
        const cur = activeOverlay();
        if (!cur) return null;
        if (!src) return cur;
        return resolveEl(options.source) === src ? cur : null;
      },
    };
    INSTANCES.add(entry);

    function destroy() {
      destroyed = true;
      INSTANCES.delete(entry);
      syncLoop();
      if (observer) observer.disconnect();
      window.removeEventListener('resize', renderControls);
      [button, select, overlay].forEach((el) => el && el.remove());
      const lose = engine && engine.gl && engine.gl.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();
      engine = null;
    }

    return Object.freeze({
      capture,
      setEnabled: (on) => setOn(on),
      setLook,
      destroy,
      get canvas() { return activeOverlay(); },
      get state() { return { ...state, broken, scale: SCALE_STEPS[scaleStep] }; },
    });
  }

  window.D4RFault = Object.freeze({
    mount,
    activeCanvas,
    looks: Object.freeze(LOOKS.map((l) => Object.freeze({ id: l.id, name: l.name }))),
    version: '1.1.0',
  });
})();
