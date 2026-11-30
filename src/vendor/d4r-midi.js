// GENERATED from dead4rat-v3/ui-kit/d4r-midi.js (36e10b1e) - DO NOT EDIT BY HAND
/* DEAD4RAT Shared Web MIDI (ui-kit/d4r-midi.js)
 * Ported from 001 engine/scenes.js (class Midi) so a controller drives 002 and 003 too.
 *
 * Pads: note-on 36-43 (drum pads) or 60-67 (keys) fire pad 0-7.
 * Knobs: a control change goes to the target it is mapped to. Unmapped knobs auto-assign,
 * in turn, to the next free target, so a fresh controller works without any setup; LEARN
 * mode lets the user point a specific knob at a specific target instead. The map is kept
 * per app in localStorage.
 */
(function (root) {
  'use strict';
  if (!root || root.D4RMidi) return;

  const PAD_BANKS = Object.freeze([36, 60]);
  const PAD_COUNT = 8;

  /** Reads one raw MIDI message. Returns a pad hit, a knob move, or null. */
  function parse(data) {
    if (!data || data.length < 3) return null;
    const cmd = data[0] & 0xf0;
    const a = data[1];
    const b = data[2];
    if (cmd === 0x90 && b > 0) {
      for (const base of PAD_BANKS) {
        if (a >= base && a < base + PAD_COUNT) return { type: 'pad', pad: a - base, velocity: b / 127 };
      }
      return null;
    }
    if (cmd === 0xb0) return { type: 'cc', cc: a, value: b / 127 };
    return null;
  }

  function loadMap(key) {
    try {
      const raw = root.localStorage && root.localStorage.getItem(key);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function createMidi(opts) {
    const o = opts || {};
    const key = o.storageKey || 'd4r_midi_map_v1';
    const targets = Array.isArray(o.targets) ? o.targets.slice() : [];
    const onPad = typeof o.onPad === 'function' ? o.onPad : () => {};
    const onCC = typeof o.onCC === 'function' ? o.onCC : () => {};
    const onChange = typeof o.onChange === 'function' ? o.onChange : () => {};
    let access = null;
    let bound = [];

    const midi = {
      state: 'off',
      inputs: 0,
      learn: false,
      armed: null,
      map: loadMap(key),
      last: '',
    };
    // Drop mappings to targets this app no longer has.
    for (const cc of Object.keys(midi.map)) if (!targets.includes(midi.map[cc])) delete midi.map[cc];

    const store = () => {
      try { if (root.localStorage) root.localStorage.setItem(key, JSON.stringify(midi.map)); } catch (_) { /* private mode */ }
    };
    const changed = () => onChange(midi);

    function nextFreeTarget() {
      const used = new Set(Object.values(midi.map));
      return targets.find((t) => !used.has(t)) || null;
    }

    midi.handle = function handle(data) {
      const msg = parse(data);
      if (!msg) return;
      if (msg.type === 'pad') {
        midi.last = 'PAD ' + (msg.pad + 1);
        onPad(msg.pad, msg.velocity);
        changed();
        return;
      }
      const cc = String(msg.cc);
      if (midi.learn && midi.armed) {
        for (const k of Object.keys(midi.map)) if (midi.map[k] === midi.armed) delete midi.map[k];
        midi.map[cc] = midi.armed;
        midi.armed = null;
        store();
      } else if (!midi.map[cc]) {
        const free = nextFreeTarget();
        if (free) { midi.map[cc] = free; store(); }
      }
      const target = midi.map[cc];
      midi.last = 'CC ' + cc + (target ? ' > ' + target : '');
      if (target) onCC(target, msg.value);
      changed();
    };

    function bind() {
      for (const input of bound) input.onmidimessage = null;
      bound = [];
      if (!access) return;
      access.inputs.forEach((input) => {
        input.onmidimessage = (e) => midi.handle(e.data);
        bound.push(input);
      });
      midi.inputs = bound.length;
      changed();
    }

    midi.enable = async function enable() {
      if (access) return midi.state;
      if (!root.navigator || typeof root.navigator.requestMIDIAccess !== 'function') {
        midi.state = 'unsupported';
        changed();
        return midi.state;
      }
      try {
        access = await root.navigator.requestMIDIAccess();
        midi.state = 'on';
        access.onstatechange = bind;
        bind();
      } catch (_) {
        midi.state = 'denied';
        changed();
      }
      return midi.state;
    };

    midi.setLearn = function setLearn(on) {
      midi.learn = !!on;
      if (!midi.learn) midi.armed = null;
      changed();
    };

    midi.arm = function arm(target) {
      if (!midi.learn || !targets.includes(target)) return;
      midi.armed = target;
      changed();
    };

    midi.forget = function forget() {
      midi.map = {};
      midi.armed = null;
      store();
      changed();
    };

    midi.destroy = function destroy() {
      for (const input of bound) input.onmidimessage = null;
      bound = [];
      if (access) access.onstatechange = null;
      access = null;
      midi.state = 'off';
      midi.inputs = 0;
    };

    return midi;
  }

  root.D4RMidi = Object.freeze({ createMidi, parse, PAD_COUNT, version: '1.0.0' });
})(typeof window !== 'undefined' ? window : undefined);
