// GENERATED from dead4rat-v3/ui-kit/d4r-idle.js (1ebb921e) - DO NOT EDIT BY HAND
/* DEAD4RAT Shared Idle Watcher (ui-kit/d4r-idle.js)
 * Auto-fades UI chrome after a period of stillness so the visual holds the room.
 * Never idles while the pointer rests over, or keyboard focus sits inside, any kept control area.
 */
(function (root) {
  'use strict';
  if (!root || root.D4RIdle) return;

  const WAKE_EVENTS = Object.freeze(['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart']);

  function resolveElements(list) {
    const out = [];
    if (!list) return out;
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      if (!item) continue;
      if (typeof item === 'function') {
        const el = item();
        if (el) out.push(el);
      } else if (typeof item === 'string') {
        document.querySelectorAll(item).forEach((el) => out.push(el));
      } else if (item instanceof Element) {
        out.push(item);
      }
    }
    return out;
  }

  function createIdleWatcher(opts) {
    const o = opts || {};
    const delayMs = typeof o.delayMs === 'number' && o.delayMs > 0 ? o.delayMs : 4000;
    const keep = Array.isArray(o.keep) ? o.keep : (o.keep ? [o.keep] : []);
    const onChange = typeof o.onChange === 'function' ? o.onChange : () => {};
    let enabled = o.enabled !== false;
    let idle = false;
    let over = false;
    let timer = 0;
    let destroyed = false;

    const setIdle = (next) => {
      if (idle === next) return;
      idle = next;
      onChange(idle);
    };

    const containsNode = (node) => {
      if (!node) return false;
      const els = resolveElements(keep);
      for (let i = 0; i < els.length; i++) {
        if (els[i].contains(node)) return true;
      }
      return false;
    };

    const focused = () => {
      const el = document.activeElement;
      if (!(el instanceof HTMLElement)) return false;
      if (!containsNode(el)) return false;
      try { return el.matches(':focus-visible'); } catch { return false; }
    };

    const busy = () => over || focused();

    const arm = () => {
      window.clearTimeout(timer);
      if (!enabled || destroyed) return;
      timer = window.setTimeout(() => {
        if (!enabled || destroyed) return;
        if (busy()) arm();
        else setIdle(true);
      }, delayMs);
    };

    const wake = (e) => {
      if (!enabled || destroyed) return;
      const target = e && e.target instanceof Node ? e.target : null;
      over = containsNode(target);
      setIdle(false);
      arm();
    };

    const leave = (e) => {
      if (e && e.relatedTarget === null) over = false;
    };

    for (let i = 0; i < WAKE_EVENTS.length; i++) {
      window.addEventListener(WAKE_EVENTS[i], wake, { passive: true });
    }
    window.addEventListener('pointerout', leave);
    if (enabled) arm();

    return Object.freeze({
      setEnabled(next) {
        enabled = !!next;
        if (!enabled) {
          window.clearTimeout(timer);
          setIdle(false);
        } else {
          arm();
        }
      },
      wake() {
        setIdle(false);
        if (enabled && !destroyed) arm();
      },
      destroy() {
        destroyed = true;
        window.clearTimeout(timer);
        for (let i = 0; i < WAKE_EVENTS.length; i++) {
          window.removeEventListener(WAKE_EVENTS[i], wake);
        }
        window.removeEventListener('pointerout', leave);
        setIdle(false);
      },
      get idle() { return enabled && idle; },
    });
  }

  root.D4RIdle = Object.freeze({
    createIdleWatcher,
    version: '1.0.0',
  });
})(typeof globalThis !== 'undefined' ? globalThis : window);
