// GENERATED from dead4rat-v3/ui-kit/d4r-audio.js (90463ec5) - DO NOT EDIT BY HAND
/* DEAD4RAT Shared Audio Ear (ui-kit/d4r-audio.js)
 * Ported from 001 engine/audio.js so 002 and 003 react to the room the same way.
 *
 * source (mic | file) -> bus (GainNode) -> analyser
 *   the bus also feeds the speakers (file only) and an optional record tap.
 *
 * Per band (BASS <250 Hz, MID <4 kHz, HIGH): a smoothed display level (after gain/EQ)
 * and an onset detector on the raw energy: it fires when energy RISES well above its own
 * running average and re-arms only after it falls back, so a held note never re-triggers.
 * Call update(nowMs) once per frame from the app's own loop.
 */
(function (root) {
  'use strict';
  if (!root || root.D4RAudio) return;

  const BAND_NAMES = Object.freeze(['BASS', 'MID', 'HIGH']);
  const MIN_ONSET_GAP_MS = 100;
  const TEMPO_WINDOW_MS = 8000;

  const bands = (v) => ({ BASS: v, MID: v, HIGH: v });

  function createEar() {
    const ear = {
      ctx: null,
      analyser: null,
      bus: null,
      data: null,
      source: null,
      stream: null,
      fileEl: null,
      recordTap: null,
      fileName: '',
      kind: 'off',
      error: '',
      gain: 1,
      bandGain: bands(1),
      smoothing: 0.7,
      sensitivity: 0.5,
      level: bands(0),
      env: bands(0),
      onset: bands(false),
      lastOnset: bands(-1e9),
      beat: 0,
      transient: false,
      bpm: 0,
    };
    let token = 0;
    let micPending = null;
    let lastT = 0;
    let avg = bands(-1);
    let armed = bands(true);
    const raw = bands(0);
    let onsetTimes = [];

    function ensureContext() {
      if (!ear.ctx || ear.ctx.state === 'closed') {
        const AC = root.AudioContext || root.webkitAudioContext;
        if (!AC) throw new Error('Web Audio is not supported here');
        ear.ctx = new AC();
        ear.bus = ear.ctx.createGain();
        ear.analyser = ear.ctx.createAnalyser();
        ear.analyser.fftSize = 2048;
        // Smoothing is applied per read; doing it ourselves keeps beats frame-rate independent.
        ear.analyser.smoothingTimeConstant = 0;
        ear.analyser.minDecibels = -85;
        ear.analyser.maxDecibels = -20;
        ear.bus.connect(ear.analyser);
        ear.data = new Uint8Array(ear.analyser.frequencyBinCount);
      }
      if (ear.ctx.state === 'suspended') ear.ctx.resume().catch(() => {});
      return ear.ctx;
    }

    function dropSource() {
      if (ear.source) { try { ear.source.disconnect(); } catch (_) { /* already gone */ } ear.source = null; }
      if (ear.stream) { ear.stream.getTracks().forEach((t) => t.stop()); ear.stream = null; }
      if (ear.fileEl) {
        ear.fileEl.pause();
        if (ear.fileEl.src.startsWith('blob:')) URL.revokeObjectURL(ear.fileEl.src);
        ear.fileEl.removeAttribute('src');
        ear.fileEl = null;
      }
      if (ear.bus && ear.ctx) { try { ear.bus.disconnect(ear.ctx.destination); } catch (_) { /* not connected */ } }
      ear.fileName = '';
    }

    function resetAnalysis() {
      ear.level = bands(0);
      ear.env = bands(0);
      ear.onset = bands(false);
      avg = bands(-1);
      armed = bands(true);
      ear.beat = 0;
      ear.transient = false;
      ear.bpm = 0;
      onsetTimes = [];
    }

    async function startMicNow() {
      const mine = ++token;
      ear.error = '';
      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
          video: false,
        });
      } catch (e) {
        if (mine === token) ear.error = e && e.name === 'NotAllowedError' ? 'Microphone permission denied' : 'Microphone unavailable';
        return false;
      }
      if (mine !== token) { stream.getTracks().forEach((t) => t.stop()); return false; }
      const ctx = ensureContext();
      dropSource();
      ear.stream = stream;
      ear.source = ctx.createMediaStreamSource(stream);
      ear.source.connect(ear.bus);
      ear.kind = 'mic';
      resetAnalysis();
      return true;
    }

    /** A second click while the permission prompt is open reuses that request. */
    ear.startMic = function startMic() {
      if (micPending) return micPending;
      micPending = startMicNow().finally(() => { micPending = null; });
      return micPending;
    };

    ear.startFile = async function startFile(file) {
      const mine = ++token;
      ear.error = '';
      const ctx = ensureContext();
      const el = new Audio();
      const url = URL.createObjectURL(file);
      el.src = url;
      el.loop = true;
      let src = null;
      try {
        src = ctx.createMediaElementSource(el);
        await el.play();
      } catch (e) {
        try { if (src) src.disconnect(); } catch (_) { /* never connected */ }
        el.pause(); el.removeAttribute('src'); URL.revokeObjectURL(url);
        if (mine === token) ear.error = 'Could not play "' + file.name + '"';
        return false;
      }
      if (mine !== token) { el.pause(); src.disconnect(); URL.revokeObjectURL(url); return false; }
      dropSource();
      ear.fileEl = el;
      ear.fileName = file.name;
      ear.source = src;
      src.connect(ear.bus);
      ear.bus.connect(ctx.destination);
      ear.kind = 'file';
      resetAnalysis();
      return true;
    };

    ear.stop = function stop() {
      token++;
      dropSource();
      ear.kind = 'off';
      resetAnalysis();
      // Keep the context (browsers cap how many exist); just let it sleep.
      if (ear.ctx && ear.ctx.state === 'running' && !ear.recordTap) ear.ctx.suspend().catch(() => {});
    };

    /** A MediaStream of everything on the bus, for recording. */
    ear.openRecordTap = function openRecordTap() {
      const ctx = ensureContext();
      if (!ear.recordTap) {
        ear.recordTap = ctx.createMediaStreamDestination();
        ear.bus.connect(ear.recordTap);
      }
      return ear.recordTap.stream;
    };

    ear.closeRecordTap = function closeRecordTap() {
      if (!ear.recordTap) return;
      try { ear.bus.disconnect(ear.recordTap); } catch (_) { /* already gone */ }
      ear.recordTap = null;
      if (ear.kind === 'off' && ear.ctx && ear.ctx.state === 'running') ear.ctx.suspend().catch(() => {});
    };

    ear.spectrum = function spectrum() {
      return ear.kind === 'off' || !ear.analyser ? null : ear.data;
    };

    function trackTempo(now) {
      onsetTimes.push(now);
      while (onsetTimes.length && now - onsetTimes[0] > TEMPO_WINDOW_MS) onsetTimes.shift();
      if (onsetTimes.length < 5) { ear.bpm = 0; return; }
      const iois = [];
      for (let i = 1; i < onsetTimes.length; i++) {
        let d = onsetTimes[i] - onsetTimes[i - 1];
        if (d < 150) continue;          // double trigger
        while (d < 330) d *= 2;         // fold into 60-180 BPM
        while (d > 1000) d /= 2;
        iois.push(d);
      }
      if (iois.length < 3) { ear.bpm = 0; return; }
      // Mean of the middle half: low frame rates alternate long/short gaps around the true beat.
      iois.sort((a, b) => a - b);
      const q = Math.floor(iois.length / 4);
      const mid = iois.slice(q, iois.length - q);
      ear.bpm = Math.round(60000 / (mid.reduce((s, x) => s + x, 0) / mid.length));
    }

    ear.update = function update(now) {
      const dt = Math.min(0.1, Math.max(0.001, (now - (lastT || now)) / 1000 || 0.016));
      lastT = now;
      ear.transient = false;
      if (ear.kind === 'off' || !ear.analyser) {
        if (ear.onset.BASS || ear.onset.MID || ear.onset.HIGH) ear.onset = bands(false);
        return;
      }
      ear.analyser.getByteFrequencyData(ear.data);
      const data = ear.data;
      const bins = data.length;
      const hzPerBin = ear.ctx.sampleRate / 2 / bins;
      const bassEnd = Math.max(2, Math.floor(250 / hzPerBin));
      const midEnd = Math.floor(4000 / hzPerBin);
      // Each band = 60% mean + 40% peak: the mean follows broadband energy, the peak lets one loud tone register.
      let bs = 0, ms = 0, hs = 0, bp = 0, mp = 0, hp = 0;
      for (let i = 1; i < bins; i++) {
        const a = data[i];
        if (i < bassEnd) { bs += a; if (a > bp) bp = a; }
        else if (i < midEnd) { ms += a; if (a > mp) mp = a; }
        else { hs += a; if (a > hp) hp = a; }
      }
      raw.BASS = (0.6 * bs / (bassEnd - 1) + 0.4 * bp) / 255;
      raw.MID = (0.6 * ms / (midEnd - bassEnd) + 0.4 * mp) / 255;
      raw.HIGH = (0.6 * hs / (bins - midEnd) + 0.4 * hp) / 255;

      const k = Math.pow(ear.smoothing, dt * 60);
      const envDecay = Math.pow(0.001, dt / 0.35);
      const avgK = Math.pow(0.5, dt / 0.5);
      const rise = 1.6 - ear.sensitivity * 0.4;
      const floor = 0.05 - ear.sensitivity * 0.035;
      let beat = 0;
      for (const b of BAND_NAMES) {
        const r = raw[b];
        ear.level[b] = Math.min(1, ear.level[b] * k + Math.min(1, r * ear.bandGain[b] * ear.gain) * (1 - k));
        if (avg[b] < 0) avg[b] = r;
        const a = avg[b];
        let isOnset = false;
        if (armed[b] && ear.bandGain[b] > 0 && r > a * rise + floor && now - ear.lastOnset[b] > MIN_ONSET_GAP_MS) {
          isOnset = true;
          armed[b] = false;
          ear.lastOnset[b] = now;
          ear.env[b] = 1;
          ear.transient = true;
          if (b === 'BASS') trackTempo(now);
        } else if (!armed[b] && r < a * (1 + (rise - 1) * 0.5) + floor * 0.5) {
          armed[b] = true;
        }
        if (!isOnset) ear.env[b] *= envDecay;
        ear.onset[b] = isOnset;
        avg[b] = a * avgK + r * (1 - avgK);
        beat = Math.max(beat, ear.env[b]);
      }
      ear.beat = beat;
    };

    Object.defineProperty(ear, 'running', { get: () => ear.kind !== 'off' });
    return ear;
  }

  root.D4RAudio = Object.freeze({ createEar, BAND_NAMES, version: '1.0.0' });
})(typeof window !== 'undefined' ? window : undefined);
