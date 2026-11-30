// GENERATED from dead4rat-v3/ui-kit/fault/d4r-fault.js (c8c722b7) - DO NOT EDIT BY HAND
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
 *
 * Top bar: FAULT toggles the effect, ADJ opens a panel with tabs LOOKS | TUBE | BEND | SYNC | OUTPUT | TAPE where
 * every parameter is a slider. Edits are kept per look; presets import and export as FAULT JSON, and ntsc-rs presets
 * (MIT, valadaptive) import into the TAPE pass. Deliberately one file: three apps load it as-is.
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
  const STORE_WRITE_MS = 250;              // slider drags save at most this often
  const PRESET_VERSIONS = [1, 2, 3];       // FAULT preset versions this layer reads
  const PRESET_VERSION = 3;
  const DEFAULT_LOOK = 'chrome', DEFAULT_TUBE = 'd4r';

  // Every FAULT parameter at its default (from the FAULT app's control definitions), plus the TAPE pass.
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
    tape: 0, tapeSpeed: 0, tapeHead: 0.35, tapeTrack: 0, tapeWave: 0.3, tapeChromaDelay: 0.2, tapeChromaNoise: 0.25,
    tapePhaseNoise: 0.15, tapePhase: 0, tapeSnow: 0.1, tapeLumaNoise: 0.15, tapeRinging: 0.3, tapeSmear: 0.35,
    tapeChromaLoss: 0.05,
  });

  // The panel. Each row: [key, label, min, max, step, labels?]. Sections and hints follow FAULT's own control groups.
  const S = (title, hint, rows) => ({ title, hint, rows });
  const GROUPS = Object.freeze([
    { id: 'tube', name: 'Tube', sections: [
      S('Carrier texture', 'Let the colour carrier show as a dot pattern, and let it wander.', [
        ['leak', 'Carrier texture', 0, 2, 0.01], ['weave', 'Weave', 0, 1, 0.001], ['disorder', 'Disorder', 0, 1, 0.001],
        ['carrierScale', 'Carrier size', 1, 5, 0.01], ['smear', 'Chroma smear', 0, 1, 0.001]]),
      S('Tube', 'The cathode-ray tube the picture lands on.', [
        ['crt', 'Cathode-ray tube', 0, 1, 1, ['off', 'on']], ['mask', 'Mask', 0, 3, 1, ['none', 'stripes', 'slots', 'dots']],
        ['pixelSize', 'Mask pitch', 3, 24, 0.25, 'px'], ['phosphor', 'Mask strength', 0, 1, 0.01],
        ['beam', 'Scanline beam', 0, 1, 0.001], ['lines', 'Visible lines', 180, 576, 1],
        ['picture', 'Picture (contrast)', 0.6, 2.5, 0.01], ['black', 'Black level cut', 0, 0.4, 0.001],
        ['focus', 'Focus', 0, 1, 0.001], ['vivid', 'Phosphor colour', 0, 1, 0.001],
        ['cool', 'White point 6500K to 9300K', 0, 1, 0.001], ['mono', 'Monochrome tube', 0, 1, 1, ['off', 'on']],
        ['monoTint', 'Mono phosphor', 0, 3, 1, ['white', 'green', 'amber', 'd4r']],
        ['persist', 'Phosphor persistence', 0, 0.95, 0.001], ['converge', 'Convergence error', 0, 1, 0.001]]),
      S('Glass', 'Shape, glow and reflections of the screen.', [
        ['shape', 'Screen shape 16:9 to 4:3', 0, 1, 1, ['16:9', '4:3']], ['curve', 'Screen curve', 0, 1, 0.001],
        ['cylinder', 'Cylindrical tube', 0, 1, 1, ['off', 'on']], ['bloom', 'Glow', 0, 1, 0.001],
        ['halation', 'Halation', 0, 1, 0.001], ['glass', 'Glass reflection', 0, 1, 0.001],
        ['vignette', 'Dark corners', 0, 1, 0.001], ['grille', 'Flat stripe mask (tube off)', 0, 1, 0.001]]),
    ] },
    { id: 'bend', name: 'Bend', sections: [
      S('Resonant bend', 'Tune into edges. Push the gain until the picture rings.', [
        ['frequency', 'Frequency', 0.25, 2, 0.001, 'x'], ['resonance', 'Resonance', 0, 1, 0.001],
        ['drive', 'Drive', 0, 12, 0.01], ['secondary', 'Second band', 0, 1, 0.001], ['fold', 'Signal fold', 0, 1, 0.001]]),
      S('Relief', 'Lose the slow brightness and keep the edges: flat areas go grey, outlines emboss.', [
        ['relief', 'Relief', 0, 1, 0.001], ['flatten', 'Flatten to grey', 0, 1, 0.001],
        ['reliefGain', 'Edge gain', 0.5, 8, 0.01], ['droop', 'Droop length', 0, 1, 0.001],
        ['streak', 'Line streaks', 0, 2, 0.01]]),
      S('Voltage window', 'Choose which signal levels enter the bend.', [
        ['threshold', 'Lower threshold', -0.5, 1.2, 0.01, 'V'], ['windowWidth', 'Window width', 0.1, 2, 0.01, 'V']]),
      S('Signal memory', 'A delayed waveform from the previous frame.', [
        ['feedback', 'Feedback', 0, 0.9, 0.001], ['delay', 'Sample offset', -80, 80, 0.1, 'px']]),
    ] },
    { id: 'sync', name: 'Sync', sections: [
      S('Dirty mixer', 'Sum two signals with independent timing.', [
        ['mixB', 'Interferer level', 0, 1, 0.001], ['mixDrift', 'Interferer drift', -3, 3, 0.01]]),
      S('Receiver lock', 'Release the lock and let damaged sync move the raster.', [
        ['safety', 'Protect sync', 0, 1, 0.001], ['lock', 'Hard lock', 0, 1, 0.001], ['drift', 'Receiver drift', 0, 3, 0.01]]),
      S('Time base', 'Bend individual lines or roll the whole field.', [
        ['tear', 'Line bending', 0, 2, 0.001], ['roll', 'Vertical roll', -1, 1, 0.001]]),
    ] },
    { id: 'output', name: 'Output', sections: [
      S('Crystal display', 'How hard the decoded edges come out.', [
        ['sharpness', 'Edge sharpness', 0, 2, 0.01], ['detail', 'Source detail', 0, 2, 0.01]]),
      S('Video synth', 'A scan processor and a colouriser, as on analogue video synthesisers.', [
        ['scanDisp', 'Scan displacement', 0, 1, 0.001], ['scanCount', 'Scan lines', 40, 300, 1],
        ['colorize', 'Colouriser', 0, 1, 0.001], ['colorBands', 'Colour bands', 2, 12, 1],
        ['colorShift', 'Colour shift', 0, 1, 0.001]]),
      S('Frame feedback', 'Recirculate the decoded picture through a transform.', [
        ['frameFeedback', 'Return', 0, 0.95, 0.001], ['zoom', 'Zoom', -1, 1, 0.001], ['rotation', 'Rotation', -1, 1, 0.001]]),
      S('Picture', 'Grade before encoding and after decoding.', [
        ['sourceGain', 'Input gain', 0.2, 2, 0.01], ['tint', 'Colour phase', -3.14, 3.14, 0.01, 'rad'],
        ['saturation', 'Chroma', 0, 3, 0.01], ['comb', 'Colour cleanup (comb filter)', 0, 1, 0.001],
        ['contrast', 'Contrast', 0.5, 2, 0.01]]),
      S('Final stage', 'Overlay lines and the mix with the clean picture.', [
        ['scanlines', 'Scanlines', 0, 1, 0.01], ['wet', 'Dry / wet', 0, 1, 0.001]]),
    ] },
    { id: 'tape', name: 'Tape', credit: 'After ntsc-rs (MIT, valadaptive).', sections: [
      S('Tape', 'A VHS deck between the source and the tube.', [
        ['tape', 'Tape pass', 0, 1, 0.001], ['tapeSpeed', 'Tape speed', 0, 2, 1, ['SP', 'LP', 'EP']],
        ['tapeHead', 'Head switching', 0, 1, 0.001], ['tapeTrack', 'Tracking error', 0, 1, 0.001],
        ['tapeWave', 'Edge wave', 0, 1, 0.001]]),
      S('Chroma', 'Colour delay, noise and loss on the tape.', [
        ['tapeChromaDelay', 'Chroma delay', -1, 1, 0.001], ['tapeChromaNoise', 'Chroma noise', 0, 1, 0.001],
        ['tapePhaseNoise', 'Phase noise', 0, 1, 0.001], ['tapePhase', 'Phase error', -1, 1, 0.001],
        ['tapeChromaLoss', 'Chroma loss', 0, 1, 0.001]]),
      S('Luma', 'Snow, grain, ringing and smear on the picture signal.', [
        ['tapeSnow', 'Snow', 0, 1, 0.001], ['tapeLumaNoise', 'Luma noise', 0, 1, 0.001],
        ['tapeRinging', 'Ringing', 0, 1, 0.001], ['tapeSmear', 'Luma smear', 0, 1, 0.001]]),
    ] },
  ].map((g) => Object.freeze({
    ...g,
    sections: Object.freeze(g.sections.map((s) => Object.freeze({
      ...s,
      rows: Object.freeze(s.rows.map(([key, label, min, max, step, extra]) => Object.freeze({
        key, label, min, max, step,
        labels: Array.isArray(extra) ? Object.freeze(extra) : null,
        unit: typeof extra === 'string' ? extra : '',
      }))),
    }))),
  })));
  const ROWS = Object.freeze(Object.fromEntries(
    GROUPS.flatMap((g) => g.sections.flatMap((s) => s.rows.map((r) => [r.key, r])))));
  const TUBE_KEYS = Object.freeze(GROUPS[0].sections.slice(1).flatMap((s) => s.rows.map((r) => r.key)));

  // A plain black-and-white tube under every look, so looks that do not pick a tube still come out mono.
  const MONO_TUBE = Object.freeze({
    crt: 1, picture: 1.25, black: 0.08, beam: 0.85, lines: 288, focus: 0.75, bloom: 0.3, halation: 0.4, glass: 0.2,
    vignette: 0.3,
  });
  // Forced last: neutral white phosphor (monoTint 3 is the DEAD4RAT patch in fault-engine.js), no RGB mask.
  const MONO_FORCE = Object.freeze({ crt: 1, mono: 1, monoTint: 3, cool: 0, vivid: 0, mask: 0, phosphor: 0 });
  const NO_TUBE = Object.freeze(Object.fromEntries(TUBE_KEYS.map((k) => [k, DEFAULTS[k]])));

  // FAULT's tube models, verbatim. 'd4r' (the house mono tube), 'own' (the look's own tube) and 'none' come first.
  const TUBES = Object.freeze([
    { id: 'd4r', name: 'D4R mono' },
    { id: 'own', name: "Look's own" },
    { id: 'none', name: 'No tube' },
    { id: 'pvm', name: 'Sony PVM', values: { crt: 1, picture: 1.15, black: 0.06, mask: 1, pixelSize: 3, phosphor: 0.6, beam: 0.85, lines: 288, focus: 0.85, vivid: 0.55, cool: 0.12, mono: 0, cylinder: 1, bloom: 0.25, halation: 0.25, glass: 0.3, vignette: 0.25 } },
    { id: 'trinitron', name: 'Trinitron TV', values: { crt: 1, picture: 1.25, black: 0.08, mask: 1, pixelSize: 5, phosphor: 0.65, beam: 0.7, lines: 288, focus: 0.6, vivid: 0.8, cool: 0.75, mono: 0, cylinder: 1, bloom: 0.45, halation: 0.5, glass: 0.5, vignette: 0.4 } },
    { id: 'slot', name: 'Slot-mask TV', values: { crt: 1, picture: 1.2, black: 0.08, mask: 2, pixelSize: 5.5, phosphor: 0.65, beam: 0.6, lines: 288, focus: 0.45, vivid: 0.6, cool: 0.6, mono: 0, cylinder: 0, bloom: 0.5, halation: 0.6, glass: 0.6, vignette: 0.55 } },
    { id: 'dot', name: 'Dot-mask set', values: { crt: 1, picture: 1.15, black: 0.06, mask: 3, pixelSize: 5, phosphor: 0.7, beam: 0.5, lines: 288, focus: 0.5, vivid: 0.5, cool: 0.4, mono: 0, cylinder: 0, bloom: 0.5, halation: 0.55, glass: 0.65, vignette: 0.6 } },
    { id: 'mono', name: 'Mono monitor', values: { crt: 1, picture: 1.25, black: 0.08, mask: 0, phosphor: 0, beam: 0.85, lines: 288, focus: 0.75, vivid: 0, cool: 0.3, mono: 1, cylinder: 0, bloom: 0.4, halation: 0.7, glass: 0.5, vignette: 0.5 } },
    { id: 'broadcast', name: 'Broadcast monitor', values: { crt: 1, picture: 1.15, black: 0.06, mask: 1, pixelSize: 3, phosphor: 0.45, beam: 0.9, lines: 288, focus: 0.95, vivid: 0.5, cool: 0, mono: 0, cylinder: 1, bloom: 0.15, halation: 0.15, glass: 0.2, vignette: 0.15, converge: 0, persist: 0 } },
    { id: 'arcade', name: 'Arcade monitor', values: { crt: 1, picture: 1.4, black: 0.1, mask: 3, pixelSize: 7, phosphor: 0.75, beam: 1, lines: 240, focus: 0.55, vivid: 0.9, cool: 0.3, mono: 0, cylinder: 0, bloom: 0.6, halation: 0.5, glass: 0.5, vignette: 0.45, converge: 0.15, persist: 0 } },
    { id: 'projection', name: 'Projection TV', values: { crt: 1, picture: 1.3, black: 0.1, mask: 0, phosphor: 0, beam: 0.45, lines: 288, focus: 0.35, vivid: 0.7, cool: 0.5, mono: 0, cylinder: 0, bloom: 0.85, halation: 0.8, glass: 0.2, vignette: 0.6, converge: 0.8, persist: 0 } },
    { id: 'portable', name: 'Portable B&W', values: { crt: 1, picture: 1.35, black: 0.12, mask: 0, phosphor: 0, beam: 0.75, lines: 240, focus: 0.4, vivid: 0, cool: 0.4, mono: 1, monoTint: 0, cylinder: 0, bloom: 0.5, halation: 0.6, glass: 0.7, vignette: 0.7, converge: 0, persist: 0.15 } },
    { id: 'green', name: 'Green terminal', values: { crt: 1, picture: 1.5, black: 0.12, mask: 0, phosphor: 0, beam: 0.85, lines: 288, focus: 0.8, vivid: 0, cool: 0, mono: 1, monoTint: 1, cylinder: 0, bloom: 0.6, halation: 0.5, glass: 0.3, vignette: 0.4, converge: 0, persist: 0.6 } },
    { id: 'amber', name: 'Amber terminal', values: { crt: 1, picture: 1.45, black: 0.12, mask: 0, phosphor: 0, beam: 0.85, lines: 288, focus: 0.8, vivid: 0, cool: 0, mono: 1, monoTint: 2, cylinder: 0, bloom: 0.5, halation: 0.45, glass: 0.3, vignette: 0.4, converge: 0, persist: 0.35 } },
  ].map((t) => Object.freeze({ ...t, values: t.values ? Object.freeze(t.values) : null })));

  // Base for the TAPE looks: FAULT's bend nearly idle, so the tape pass carries the picture.
  const CLEAN_BASE = Object.freeze({
    comb: 1, relief: 0, frequency: 0.6, resonance: 0.4, drive: 0.2, secondary: 0, fold: 0, feedback: 0, saturation: 1,
    contrast: 1, detail: 0.5, sharpness: 0.6, scanlines: 0,
  });
  const tapeLook = (v) => ({ ...CLEAN_BASE, tape: 1, ...v });

  // FAULT's patches with their full values (tubes included), then the TAPE looks.
  const LOOKS = Object.freeze([
    { id: 'chrome', name: 'Chrome', group: 'FAULT', values: { comb: 1, relief: 1, flatten: 0.55, reliefGain: 7.5, droop: 0.5, streak: 0.2, frequency: 0.5, resonance: 0.5, drive: 0.2, secondary: 0, fold: 0, feedback: 0, tear: 0, leak: 0, smear: 0, saturation: 0, contrast: 1.5, detail: 0, sharpness: 1.2, scanlines: 0, crt: 1, picture: 1.6, black: 0.16, mask: 0, phosphor: 0, beam: 0.8, lines: 288, focus: 0.8, vivid: 0, cool: 0.3, mono: 1, bloom: 0.5, halation: 0.5, glass: 0.2, vignette: 0.35 } },
    { id: 'emboss', name: 'Clean emboss', group: 'FAULT', values: { comb: 1, relief: 1, flatten: 0.9, reliefGain: 6.5, droop: 0.5, streak: 0.25, frequency: 0.5, resonance: 0.5, drive: 0.2, secondary: 0, fold: 0, feedback: 0, leak: 0, weave: 0, smear: 0.15, saturation: 1.6, contrast: 1.45, detail: 0, sharpness: 1.1, scanlines: 0, crt: 1, picture: 1.4, black: 0.14, mask: 1, pixelSize: 3, phosphor: 0.3, beam: 0.75, lines: 288, focus: 0.8, vivid: 0.7, cool: 0.35, cylinder: 1, bloom: 0.35, halation: 0.2, glass: 0.15, vignette: 0.3 } },
    { id: 'silver', name: 'Silver emboss', group: 'FAULT', values: { relief: 1, flatten: 0.85, reliefGain: 8, droop: 0.55, streak: 0.5, frequency: 0.5, resonance: 0.7, drive: 0.5, secondary: 0.3, fold: 0, feedback: 0, leak: 0.5, weave: 0.6, carrierScale: 2.6, smear: 0.5, saturation: 2.3, contrast: 1.5, detail: 0, sharpness: 1.2, scanlines: 0, crt: 1, picture: 1.15, black: 0.06, mask: 1, pixelSize: 3, phosphor: 0.6, beam: 0.85, lines: 288, focus: 0.85, vivid: 0.55, cool: 0.12, cylinder: 1, bloom: 0.25, halation: 0.25, glass: 0.3, vignette: 0.25 } },
    { id: 'relief', name: 'Relief tube', group: 'FAULT', values: { relief: 1, flatten: 1, reliefGain: 6, droop: 0.45, streak: 0.3, frequency: 0.42, resonance: 0.55, drive: 0.3, secondary: 0.2, fold: 0, feedback: 0, leak: 0.6, weave: 0.8, carrierScale: 3, smear: 0.35, saturation: 1.7, contrast: 1.25, detail: 0, sharpness: 1, scanlines: 0, crt: 1, picture: 1.25, black: 0.08, mask: 1, pixelSize: 5, phosphor: 0.65, beam: 0.7, lines: 288, focus: 0.6, vivid: 0.8, cool: 0.75, cylinder: 1, bloom: 0.45, halation: 0.5, glass: 0.5, vignette: 0.4 } },
    { id: 'cleantube', name: 'Clean tube', group: 'FAULT', values: { comb: 1, relief: 0, frequency: 0.6, resonance: 0.4, drive: 0.35, secondary: 0, fold: 0, feedback: 0, leak: 0, weave: 0, smear: 0, streak: 0, saturation: 1.45, contrast: 1.1, detail: 0.6, sharpness: 0.8, scanlines: 0, crt: 1, picture: 1.35, black: 0.12, mask: 1, pixelSize: 3, phosphor: 0.3, beam: 0.75, lines: 288, focus: 0.85, vivid: 0.75, cool: 0.2, cylinder: 1, bloom: 0.3, halation: 0.2, glass: 0.15, vignette: 0.25 } },
    { id: 'herringbone', name: 'Herringbone', group: 'FAULT', values: { relief: 0.8, flatten: 1, reliefGain: 3, droop: 0.35, streak: 0.2, frequency: 1, resonance: 0.8, drive: 0.4, secondary: 0.1, fold: 0, feedback: 0, leak: 1.8, weave: 1, carrierScale: 3.6, smear: 0.25, saturation: 1.4, contrast: 1.3, detail: 0, sharpness: 0.8, scanlines: 0, crt: 1, picture: 1.2, black: 0.08, mask: 2, pixelSize: 5.5, phosphor: 0.65, beam: 0.6, lines: 288, focus: 0.45, vivid: 0.6, cool: 0.6, cylinder: 0, bloom: 0.5, halation: 0.6, glass: 0.6, vignette: 0.55 } },
    { id: 'ghost', name: 'Tape ghost', group: 'FAULT', values: { comb: 0, frequency: 0.45, resonance: 0.75, drive: 1.1, secondary: 0.2, fold: 0, feedback: 0.42, delay: 22, tear: 0, streak: 0.6, smear: 0.85, leak: 0.25, weave: 0.5, carrierScale: 2, saturation: 1.9, tint: 0.25, contrast: 1.15, detail: 0, sharpness: 0.25, scanlines: 0, crt: 1, picture: 1.3, black: 0.1, mask: 2, pixelSize: 5.5, phosphor: 0.55, beam: 0.6, lines: 288, focus: 0.35, vivid: 0.7, cool: 0.55, bloom: 0.6, halation: 0.7, glass: 0.5, vignette: 0.45 } },
    { id: 'scan', name: 'Scan processor', group: 'FAULT', values: { scanDisp: 1, scanCount: 300, colorize: 0, colorBands: 6, colorShift: 1, comb: 1, frequency: 0.6, resonance: 0.4, drive: 0.2, secondary: 0, fold: 0, feedback: 0, tear: 0, saturation: 0.9, contrast: 1.2, detail: 0.5, sharpness: 0.6, scanlines: 0, crt: 1, picture: 1.45, black: 0.1, mask: 0, phosphor: 0, beam: 0, focus: 0.7, vivid: 0.4, cool: 0.35, mono: 1, bloom: 0.7, halation: 0.7, glass: 0.3, vignette: 0.3 } },
    { id: 'neon', name: 'Neon wire', group: 'FAULT', values: { scanDisp: 0.6, scanCount: 150, colorize: 0.85, colorBands: 9, colorShift: 0.62, comb: 1, frequency: 0.6, resonance: 0.4, drive: 0.2, secondary: 0, fold: 0, feedback: 0, tear: 0, saturation: 1.2, contrast: 1.25, detail: 0.5, sharpness: 0.6, scanlines: 0, crt: 1, picture: 1.5, black: 0.12, mask: 1, pixelSize: 3, phosphor: 0.35, beam: 0, focus: 0.75, vivid: 0.9, cool: 0.4, cylinder: 1, bloom: 0.8, halation: 0.7, glass: 0.2, vignette: 0.3 } },
    { id: 'colour', name: 'Colouriser', group: 'FAULT', values: { colorize: 1, colorBands: 6, colorShift: 0.55, frameFeedback: 0.5, zoom: 0.55, rotation: 0.18, comb: 1, frequency: 0.6, resonance: 0.5, drive: 0.4, secondary: 0.1, fold: 0, feedback: 0.1, delay: 4, tear: 0, saturation: 1.3, contrast: 1.15, detail: 0.4, sharpness: 0.8, scanlines: 0, crt: 1, picture: 1.25, black: 0.08, mask: 1, pixelSize: 5, phosphor: 0.5, beam: 0.7, lines: 288, focus: 0.6, vivid: 0.8, cool: 0.5, cylinder: 1, bloom: 0.5, halation: 0.5, glass: 0.4, vignette: 0.35 } },
    { id: 'hot', name: 'Hot circuit', group: 'FAULT', values: {} },
    { id: 'edgebloom', name: 'Edge bloom', group: 'FAULT', values: { frequency: 0.64, resonance: 0.9, drive: 5.4, fold: 0.12, secondary: 0.1, tint: 0.8, feedback: 0.25, delay: 14, saturation: 1.9 } },
    { id: 'lostlock', name: 'Lost lock', group: 'FAULT', values: { frequency: 0.75, drive: 2.7, resonance: 0.8, fold: 0.3, safety: 0, lock: 0, drift: 2.1, tear: 0.7, mixB: 0.35, mixDrift: 1.1, feedback: 0.3 } },
    { id: 'afterimage', name: 'Afterimage', group: 'FAULT', values: { drive: 1.2, fold: 0.12, feedback: 0.1, frameFeedback: 0.86, zoom: 0.75, rotation: 0.55, saturation: 1.6 } },
    { id: 'analog', name: 'Analog error', group: 'FAULT', values: { comb: 0, frequency: 1.1, resonance: 0.75, drive: 1.6, secondary: 0.4, fold: 0.15, feedback: 0.2, delay: 9, tear: 0.35, roll: 0, leak: 0.9, weave: 0.8, carrierScale: 1.6, smear: 0.5, saturation: 2.1, contrast: 1.1, detail: 0, sharpness: 0.8, scanlines: 0, crt: 0, cloak: 0 } },
    { id: 'vhs-sp', name: 'VHS SP', group: 'TAPE', values: tapeLook({ tapeSpeed: 0, tapeHead: 0.35, tapeTrack: 0, tapeWave: 0.3, tapeChromaDelay: 0.2, tapeChromaNoise: 0.25, tapePhaseNoise: 0.15, tapeSnow: 0.1, tapeLumaNoise: 0.15, tapeRinging: 0.3, tapeSmear: 0.35, tapeChromaLoss: 0.05 }) },
    { id: 'vhs-lp', name: 'VHS LP', group: 'TAPE', values: tapeLook({ tapeSpeed: 1, tapeHead: 0.5, tapeTrack: 0.1, tapeWave: 0.5, tapeChromaDelay: 0.35, tapeChromaNoise: 0.45, tapePhaseNoise: 0.3, tapeSnow: 0.2, tapeLumaNoise: 0.3, tapeRinging: 0.4, tapeSmear: 0.55, tapeChromaLoss: 0.2 }) },
    { id: 'broadcast', name: 'Broadcast', group: 'TAPE', values: tapeLook({ tapeSpeed: 0, tapeHead: 0, tapeTrack: 0, tapeWave: 0, tapeChromaDelay: 0.05, tapeChromaNoise: 0.1, tapePhaseNoise: 0.05, tapeSnow: 0, tapeLumaNoise: 0.08, tapeRinging: 0.5, tapeSmear: 0.1, tapeChromaLoss: 0 }) },
    { id: 'tracking', name: 'Tracking lost', group: 'TAPE', values: tapeLook({ tapeSpeed: 2, tapeHead: 0.8, tapeTrack: 0.85, tapeWave: 0.8, tapeChromaDelay: 0.5, tapeChromaNoise: 0.6, tapePhaseNoise: 0.5, tapeSnow: 0.5, tapeLumaNoise: 0.4, tapeRinging: 0.4, tapeSmear: 0.6, tapeChromaLoss: 0.4, tear: 0.2 }) },
  ].map((l) => Object.freeze({ ...l, values: Object.freeze(l.values) })));
  const CUSTOM_ID = 'custom', CUSTOM_NAME = 'Imported';

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const findLook = (id) => LOOKS.find((l) => l.id === id) || null;
  const findTube = (id) => TUBES.find((t) => t.id === id) || null;

  // Keeps known, finite parameters and snaps each into its slider range. Hidden params keep their raw value.
  function cleanParams(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object') return out;
    for (const key of Object.keys(raw)) {
      const v = Number(raw[key]);
      if (!(key in DEFAULTS) || !Number.isFinite(v)) continue;
      const row = ROWS[key];
      out[key] = row ? clamp(v, row.min, row.max) : v;
    }
    return out;
  }

  function readStore() {
    const fresh = { on: false, look: DEFAULT_LOOK, tube: DEFAULT_TUBE, edits: {}, custom: null };
    try {
      const raw = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
      const custom = raw.custom && typeof raw.custom === 'object' ? cleanParams(raw.custom) : null;
      const lookOk = (id) => !!findLook(id) || (id === CUSTOM_ID && !!custom);
      const edits = {};
      if (raw.edits && typeof raw.edits === 'object') {
        for (const id of Object.keys(raw.edits)) if (lookOk(id)) edits[id] = cleanParams(raw.edits[id]);
      }
      return {
        on: raw.on === true,
        look: lookOk(raw.look) ? raw.look : DEFAULT_LOOK,
        tube: findTube(raw.tube) ? raw.tube : DEFAULT_TUBE,
        edits,
        custom,
      };
    } catch {
      return fresh;
    }
  }

  // ntsc-rs presets are flat JSON keyed by setting id ("version": 1). Values map onto the TAPE pass; a disabled block
  // gives 0. Nested objects from other exporters are read as a fallback.
  const NTSC_KEYS = ['head_switching', 'tracking_noise', 'ringing', 'vhs_settings', 'chroma_noise', 'luma_noise',
    'snow_intensity', 'chroma_phase_noise_intensity', 'chroma_delay_horizontal', 'luma_smear', 'vhs_tape_speed',
    'composite_noise', 'chroma_phase_error'];
  function isNtscPreset(json) {
    return !!json && typeof json === 'object' && !('app' in json) && 'version' in json &&
      NTSC_KEYS.some((k) => k in json);
  }
  function ntscToTape(json) {
    const num = (...keys) => {
      for (const k of keys) {
        const path = k.split('.');
        let v = json;
        for (const p of path) v = v && typeof v === 'object' ? v[p] : undefined;
        const n = typeof v === 'boolean' ? NaN : Number(v);
        if (Number.isFinite(n)) return n;
      }
      return null;
    };
    const on = (key) => {
      const v = json[key];
      if (typeof v === 'boolean') return v;
      if (v && typeof v === 'object' && typeof v.enabled === 'boolean') return v.enabled;
      return true;
    };
    const or = (v, d) => (v === null ? d : v);
    const vhs = on('vhs_settings');
    const speedRaw = json.vhs_tape_speed ?? (json.vhs_settings && json.vhs_settings.tape_speed);
    const speedName = { SP: 1, LP: 2, EP: 3, NONE: 0 }[String(speedRaw).toUpperCase()];
    const speedIdx = speedName ?? (Number.isFinite(Number(speedRaw)) ? Number(speedRaw) : 1);
    const trackH = or(num('tracking_noise_height', 'tracking_noise.height'), 12);
    const trackSnow = or(num('tracking_noise_snow_intensity', 'tracking_noise.snow_intensity'), 0.025);
    const tape = {
      tape: 1,
      tapeHead: on('head_switching') ? or(num('head_switching_horizontal_shift', 'head_switching.horiz_shift'), 72) / 72 * 0.6 : 0,
      tapeTrack: on('tracking_noise') ? trackH / 48 + trackSnow * 4 : 0,
      tapeWave: vhs && on('vhs_edge_wave_enabled') ? or(num('vhs_edge_wave', 'vhs_settings.edge_wave.intensity'), 0.5) / 2 : 0,
      tapeChromaDelay: or(num('chroma_delay_horizontal'), 0) / 10,
      tapeChromaNoise: on('chroma_noise') ? or(num('chroma_noise_intensity', 'chroma_noise.intensity'), 0.1) * 2.5 : 0,
      tapePhaseNoise: or(num('chroma_phase_noise_intensity'), 0.001) * 50,
      tapePhase: or(num('chroma_phase_error'), 0),
      tapeSnow: Math.sqrt(Math.max(0, or(num('snow_intensity'), 0.00025)) / 0.01),
      tapeLumaNoise: on('luma_noise') ? or(num('luma_noise_intensity', 'luma_noise.intensity'), 0.01) * 10 : 0,
      tapeRinging: on('ringing') ? or(num('ringing_scale', 'ringing.intensity'), 2) / 8 : 0,
      tapeSmear: or(num('luma_smear'), 0.5),
      tapeSpeed: vhs && speedIdx >= 1 ? clamp(Math.round(speedIdx) - 1, 0, 2) : 0,
      tapeChromaLoss: vhs ? Math.sqrt(Math.max(0, or(num('vhs_chroma_loss', 'vhs_settings.chroma_loss'), 0)) / 0.001) : 0,
    };
    return cleanParams(tape);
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

  // Slider value text: whole steps as integers, otherwise one or two decimals, plus the unit or the step's label.
  function formatValue(row, v) {
    if (row.labels) return row.labels[clamp(Math.round(v), 0, row.labels.length - 1)];
    const digits = row.step >= 1 ? 0 : row.step >= 0.1 ? 1 : 2;
    return `${v.toFixed(digits)}${row.unit ? ` ${row.unit}` : ''}`;
  }

  const resolveEl = (ref) =>
    (typeof ref === 'function' ? ref() : typeof ref === 'string' ? document.querySelector(ref) : ref) || null;
  const isNarrow = () => !!(window.matchMedia && window.matchMedia(NARROW_QUERY).matches);
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  // Active mounted instances, so shared Capture/Snap can read the live FAULT canvas automatically.
  const INSTANCES = new Set();
  let panelSeq = 0;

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
    let overlay = null, bars = null, button = null, adj = null, observer = null, rafId = 0;
    let panel = null, panelBody = null, panelTitle = null, tabButtons = [], fileInput = null, panelTab = 'looks';
    let simTime = 0, lastRender = 0, lastHost = 0, hostEma = 0, baseline = 0, slowSince = 0, scaleStep = 0;
    let layoutKey = '', composed = null, storeTimer = 0;
    const panelId = `d4r-fault-panel-${++panelSeq}`;

    // ---- values ---------------------------------------------------------------------------------------------------
    function lookValues(id) {
      if (id === CUSTOM_ID) return state.custom || {};
      const look = findLook(id);
      return look ? look.values : {};
    }
    // What the current look renders before the user's own edits.
    function baseValues() {
      const look = lookValues(state.look);
      const tube = findTube(state.tube) || TUBES[0];
      if (tube.id === 'd4r') return { ...DEFAULTS, ...MONO_TUBE, ...look, ...MONO_FORCE };
      if (tube.id === 'own') return { ...DEFAULTS, ...look };
      if (tube.id === 'none') return { ...DEFAULTS, ...look, ...NO_TUBE };
      return { ...DEFAULTS, ...look, ...tube.values };
    }
    function currentValues() {
      if (!composed) {
        composed = Object.freeze({ ...baseValues(), ...(state.edits[state.look] || {}), bypass: 0, maskView: 0 });
      }
      return composed;
    }
    const editsFor = (id) => state.edits[id] || {};

    function writeStoreNow() {
      if (storeTimer) { clearTimeout(storeTimer); storeTimer = 0; }
      try {
        localStorage.setItem(STORE_KEY, JSON.stringify({
          on: state.on, look: state.look, tube: state.tube, edits: state.edits, custom: state.custom,
        }));
      } catch { /* storage off or full */ }
    }
    function writeStoreSoon() {
      if (!storeTimer) storeTimer = setTimeout(writeStoreNow, STORE_WRITE_MS);
    }
    // Every state change goes through here: new object, cache dropped.
    function commit(next, { persist = 'now' } = {}) {
      state = { ...state, ...next };
      composed = null;
      if (persist === 'now') writeStoreNow(); else if (persist === 'soon') writeStoreSoon();
    }

    // ---- overlay and rendering ------------------------------------------------------------------------------------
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
      const values = currentValues();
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

    // ---- state actions --------------------------------------------------------------------------------------------
    const lookName = (id) => (id === CUSTOM_ID ? CUSTOM_NAME : (findLook(id) || LOOKS[0]).name);
    const tubeName = (id) => (findTube(id) || TUBES[0]).name;

    function setOn(on, { persist = true } = {}) {
      commit({ on: !!on && !broken }, { persist: persist ? 'now' : 'none' });
      if (!state.on && overlay) { overlay.style.display = 'none'; lastRender = 0; }
      // Each turn-on starts again at full resolution, so one slow spell does not stick until reload.
      if (state.on) { slowSince = 0; scaleStep = 0; layoutKey = ''; if (engine) engine.clear(); }
      syncLoop();
      renderControls();
    }

    function setLook(id) {
      const look = findLook(id) ? id : id === CUSTOM_ID && state.custom ? CUSTOM_ID : DEFAULT_LOOK;
      commit({ look });
      if (engine) engine.clear();
      renderControls();
      renderPanel();
    }

    // A tube choice is global; it also drops the current look's own tube edits so the tube shows as picked.
    function setTube(id) {
      if (!findTube(id)) return;
      const kept = Object.fromEntries(Object.entries(editsFor(state.look)).filter(([k]) => !TUBE_KEYS.includes(k)));
      commit({ tube: id, edits: { ...state.edits, [state.look]: kept } });
      if (engine) engine.clear();
      renderControls();
      renderPanel();
    }

    // One slider. An edit equal to the base value is dropped, so "edited" always means "differs from the look".
    function setParam(key, value, { persist = 'now' } = {}) {
      const row = ROWS[key];
      const v = Number(value);
      if (!row || !Number.isFinite(v)) return;
      const next = clamp(v, row.min, row.max);
      const base = baseValues()[key];
      const { [key]: _drop, ...rest } = editsFor(state.look);
      const mine = Math.abs(next - base) < 1e-9 ? rest : { ...rest, [key]: next };
      commit({ edits: { ...state.edits, [state.look]: mine } }, { persist });
      if (!state.on && !broken) setOn(true);
    }

    function resetParams(key) {
      if (key) {
        const { [key]: _drop, ...rest } = editsFor(state.look);
        commit({ edits: { ...state.edits, [state.look]: rest } });
      } else {
        const { [state.look]: _drop, ...rest } = state.edits;
        commit({ edits: rest });
      }
      if (engine) engine.clear();
      renderPanel();
    }

    function exportPreset() {
      const values = currentValues();
      const parameters = Object.fromEntries(Object.keys(DEFAULTS).map((k) => [k, values[k]]));
      return { app: 'FAULT', version: PRESET_VERSION, name: lookName(state.look), parameters };
    }

    // Accepts a FAULT preset ({app:'FAULT', version, parameters}) or an ntsc-rs preset. Returns what was loaded.
    function importPreset(input) {
      let json = input;
      if (typeof json === 'string') {
        try { json = JSON.parse(json); } catch { throw new Error('This file is not JSON.'); }
      }
      if (!json || typeof json !== 'object') throw new Error('This file is not a preset.');
      let custom, kind;
      if (json.app === 'FAULT') {
        if (!PRESET_VERSIONS.includes(Number(json.version))) throw new Error(`FAULT preset version ${json.version} is not supported.`);
        const visible = Object.fromEntries(Object.entries(json.parameters || {}).filter(([k]) => ROWS[k]));
        custom = cleanParams(visible);
        if (!Object.keys(custom).length) throw new Error('The preset has no parameters this layer knows.');
        kind = 'fault';
      } else if (isNtscPreset(json)) {
        if ('_composite_preemphasis' in json) throw new Error('Old ntscQT presets are not supported. Save it again from ntsc-rs.');
        custom = { ...CLEAN_BASE, ...ntscToTape(json) };
        kind = 'ntsc-rs';
      } else {
        throw new Error('Not a FAULT or ntsc-rs preset.');
      }
      const { [CUSTOM_ID]: _drop, ...edits } = state.edits;
      commit({ custom, look: CUSTOM_ID, edits, ...(kind === 'fault' ? { tube: 'own' } : {}) });
      if (!state.on && !broken) setOn(true);
      if (engine) engine.clear();
      renderControls();
      renderPanel();
      return { kind, name: typeof json.name === 'string' ? json.name : CUSTOM_NAME };
    }

    // ---- top bar --------------------------------------------------------------------------------------------------
    function renderControls() {
      if (!button) return;
      button.disabled = broken;
      button.setAttribute('aria-pressed', state.on ? 'true' : 'false');
      button.textContent = 'Fault';
      button.title = broken ? 'FAULT needs WebGL 2 with float render targets'
        : state.on ? `FAULT: ${lookName(state.look)}. Click to turn off` : 'FAULT: signal effects on the picture';
      if (adj) {
        adj.disabled = broken;
        adj.setAttribute('aria-expanded', panel && !panel.hidden ? 'true' : 'false');
      }
    }

    function buildControls() {
      button = el('button', 'd4r-top-btn d4r-fault-btn');
      button.type = 'button';
      button.addEventListener('click', () => setOn(!state.on));
      adj = el('button', 'd4r-top-btn d4r-fault-adj', 'Adj');
      adj.type = 'button';
      adj.title = 'Adjust FAULT: looks, tube and every parameter';
      adj.setAttribute('aria-controls', panelId);
      adj.setAttribute('aria-haspopup', 'dialog');
      adj.addEventListener('click', () => togglePanel());
      renderControls();
    }

    // Frameworks re-render the top bar; put the controls back whenever they fall out of it.
    function placeControls() {
      if (!button || destroyed) return;
      const host = resolveEl(options.actions);
      if (!host || (button.parentNode === host && adj.parentNode === host)) return;
      const anchor = options.before ? host.querySelector(options.before) : null;
      host.insertBefore(button, anchor && anchor.parentNode === host ? anchor : host.firstChild);
      button.after(adj);
    }

    // ---- panel ----------------------------------------------------------------------------------------------------
    const TABS = Object.freeze([{ id: 'looks', name: 'Looks' }, ...GROUPS.map((g) => ({ id: g.id, name: g.name }))]);

    function buildPanel() {
      panel = el('aside', 'd4r-fault-panel');
      panel.id = panelId;
      panel.hidden = true;
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-label', 'FAULT controls');

      const head = el('div', 'd4r-fault-head');
      const titleWrap = el('div', 'd4r-fault-title');
      titleWrap.append(el('span', 'd4r-fault-brand', 'Fault'));
      panelTitle = el('span', 'd4r-fault-now');
      titleWrap.append(panelTitle);
      const close = el('button', 'd4r-fault-x', 'Close');
      close.type = 'button';
      close.addEventListener('click', () => closePanel(true));
      head.append(titleWrap, close);

      const tabs = el('div', 'd4r-fault-tabs');
      tabs.setAttribute('role', 'tablist');
      tabButtons = TABS.map((t, i) => {
        const b = el('button', 'd4r-fault-tab', t.name);
        b.type = 'button';
        b.id = `${panelId}-tab-${t.id}`;
        b.setAttribute('role', 'tab');
        b.setAttribute('aria-controls', `${panelId}-body`);
        b.dataset.tab = t.id;
        b.addEventListener('click', () => { panelTab = t.id; renderPanel(); });
        b.addEventListener('keydown', (e) => {
          const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
          if (!step && e.key !== 'Home' && e.key !== 'End') return;
          e.preventDefault();
          const n = e.key === 'Home' ? 0 : e.key === 'End' ? TABS.length - 1 : (i + step + TABS.length) % TABS.length;
          panelTab = TABS[n].id;
          renderPanel();
          tabButtons[n].focus();
        });
        tabs.append(b);
        return b;
      });

      panelBody = el('div', 'd4r-fault-body');
      panelBody.id = `${panelId}-body`;
      panelBody.setAttribute('role', 'tabpanel');

      const foot = el('div', 'd4r-fault-foot');
      const mk = (label, fn, title) => {
        const b = el('button', 'd4r-fault-act', label);
        b.type = 'button';
        b.title = title;
        b.addEventListener('click', fn);
        foot.append(b);
        return b;
      };
      mk('Reset', () => resetParams(), 'Put every parameter of this look back');
      mk('Import', () => fileInput.click(), 'Load a FAULT or ntsc-rs preset (.json)');
      mk('Export', downloadPreset, 'Save this look as a FAULT preset (.json)');
      fileInput = el('input');
      fileInput.type = 'file';
      fileInput.accept = '.json,application/json';
      fileInput.hidden = true;
      fileInput.addEventListener('change', onFile);
      const msg = el('p', 'd4r-fault-msg');
      msg.setAttribute('role', 'status');
      msg.setAttribute('aria-live', 'polite');
      foot.append(fileInput, msg);

      panel.append(head, tabs, panelBody, foot);
      panel.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); closePanel(true); } });
      panelBody.addEventListener('input', onSlider);
      panelBody.addEventListener('change', onSliderDone);
      panelBody.addEventListener('dblclick', onRowReset);
      panelBody.addEventListener('contextmenu', onRowReset);
      document.body.append(panel);
    }

    function say(text, isError) {
      const msg = panel && panel.querySelector('.d4r-fault-msg');
      if (!msg) return;
      msg.textContent = text;
      msg.classList.toggle('is-error', !!isError);
    }

    function downloadPreset() {
      const data = exportPreset();
      const slug = data.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'look';
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      const a = el('a');
      a.href = url;
      a.download = `fault-${slug}.json`;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 0);
      say(`Saved ${a.download}.`);
    }

    async function onFile() {
      const file = fileInput.files && fileInput.files[0];
      fileInput.value = '';
      if (!file) return;
      try {
        const res = importPreset(await file.text());
        say(res.kind === 'ntsc-rs' ? `Loaded ntsc-rs preset into the Tape pass.` : `Loaded FAULT preset "${res.name}".`);
      } catch (e) {
        say(e && e.message ? e.message : 'Could not load that file.', true);
      }
    }

    const rowOf = (target) => target && target.closest && target.closest('.d4r-fault-row');

    function syncRow(row, key) {
      const v = currentValues()[key];
      const def = ROWS[key];
      row.classList.toggle('is-edited', key in editsFor(state.look));
      const out = row.querySelector('output');
      if (out) out.textContent = formatValue(def, v);
      const input = row.querySelector('input');
      if (input && document.activeElement !== input) input.value = String(v);
    }

    function onSlider(e) {
      const input = e.target;
      if (!input || input.type !== 'range') return;
      const row = rowOf(input);
      setParam(input.dataset.key, input.value, { persist: 'soon' });
      if (row) syncRow(row, input.dataset.key);
      renderHead();
    }
    function onSliderDone(e) {
      if (e.target && e.target.type === 'range') writeStoreNow();
    }
    function onRowReset(e) {
      const row = rowOf(e.target);
      if (!row || !row.dataset.key) return;
      e.preventDefault();
      const { [row.dataset.key]: _drop, ...rest } = editsFor(state.look);
      commit({ edits: { ...state.edits, [state.look]: rest } });
      const input = row.querySelector('input');
      if (input) input.value = String(currentValues()[row.dataset.key]);
      syncRow(row, row.dataset.key);
      renderHead();
    }

    function renderHead() {
      if (!panelTitle) return;
      const n = Object.keys(editsFor(state.look)).length;
      panelTitle.textContent = `${lookName(state.look)} / ${tubeName(state.tube)}${n ? ` / ${n} edited` : ''}`;
    }

    function choiceButton(label, pressed, onClick, extraClass) {
      const b = el('button', `d4r-fault-chip${extraClass ? ` ${extraClass}` : ''}`, label);
      b.type = 'button';
      b.setAttribute('aria-pressed', pressed ? 'true' : 'false');
      b.addEventListener('click', onClick);
      return b;
    }

    function renderLooks(body) {
      const groups = [['FAULT', 'Patches from FAULT by JAS.BLACK.'], ['TAPE', 'VHS through the Tape pass, after ntsc-rs.']];
      if (state.custom) groups.push(['USER', 'Your imported preset.']);
      groups.forEach(([group, hint]) => {
        const sec = el('section', 'd4r-fault-sec');
        sec.append(el('h3', 'd4r-fault-sec-title', group), el('p', 'd4r-fault-hint', hint));
        const grid = el('div', 'd4r-fault-grid');
        const items = group === 'USER' ? [{ id: CUSTOM_ID, name: CUSTOM_NAME }] : LOOKS.filter((l) => l.group === group);
        items.forEach((l) => {
          const edited = Object.keys(editsFor(l.id)).length > 0;
          grid.append(choiceButton(`${l.name}${edited ? ' *' : ''}`, state.look === l.id, () => {
            setLook(l.id);
            if (!state.on && !broken) setOn(true);
          }));
        });
        sec.append(grid);
        body.append(sec);
      });
    }

    function renderTubePicker(body) {
      const sec = el('section', 'd4r-fault-sec');
      sec.append(el('h3', 'd4r-fault-sec-title', 'Tube model'),
        el('p', 'd4r-fault-hint', 'One tube for every look. Picking one clears this look\'s tube edits.'));
      const grid = el('div', 'd4r-fault-grid');
      TUBES.forEach((t) => grid.append(choiceButton(t.name, state.tube === t.id, () => setTube(t.id))));
      sec.append(grid);
      body.append(sec);
    }

    function renderRows(body, group) {
      const values = currentValues();
      const edits = editsFor(state.look);
      group.sections.forEach((s) => {
        const sec = el('section', 'd4r-fault-sec');
        sec.append(el('h3', 'd4r-fault-sec-title', s.title));
        if (s.hint) sec.append(el('p', 'd4r-fault-hint', s.hint));
        s.rows.forEach((r) => {
          const row = el('div', `d4r-fault-row${r.key in edits ? ' is-edited' : ''}`);
          row.dataset.key = r.key;
          row.title = 'Double-click to reset';
          const id = `${panelId}-${r.key}`;
          const label = el('label', 'd4r-fault-label', r.label);
          label.htmlFor = id;
          const input = el('input', 'd4r-fault-range');
          input.type = 'range';
          input.id = id;
          input.min = String(r.min); input.max = String(r.max); input.step = String(r.step);
          input.value = String(values[r.key]);
          input.dataset.key = r.key;
          const out = el('output', 'd4r-fault-val', formatValue(r, values[r.key]));
          out.htmlFor = id;
          row.append(label, out, input);
          sec.append(row);
        });
        body.append(sec);
      });
      if (group.credit) body.append(el('p', 'd4r-fault-credit', group.credit));
    }

    function renderPanel() {
      if (!panel || panel.hidden) return;
      renderHead();
      tabButtons.forEach((b) => {
        const on = b.dataset.tab === panelTab;
        b.setAttribute('aria-selected', on ? 'true' : 'false');
        b.tabIndex = on ? 0 : -1;
      });
      panelBody.setAttribute('aria-labelledby', `${panelId}-tab-${panelTab}`);
      const scroll = panelBody.scrollTop;
      const keep = panelBody.dataset.tab === panelTab;
      panelBody.replaceChildren();
      panelBody.dataset.tab = panelTab;
      if (panelTab === 'looks') renderLooks(panelBody);
      else {
        const group = GROUPS.find((g) => g.id === panelTab);
        if (group.id === 'tube') renderTubePicker(panelBody);
        renderRows(panelBody, group);
      }
      panelBody.scrollTop = keep ? scroll : 0;
    }

    function openPanel(tab) {
      if (broken || destroyed) return;
      if (!panel) buildPanel();
      if (tab && TABS.some((t) => t.id === tab)) panelTab = tab;
      panel.hidden = false;
      renderPanel();
      renderControls();
      const sel = tabButtons.find((b) => b.dataset.tab === panelTab);
      if (sel) sel.focus();
    }
    function closePanel(focusAdj) {
      if (!panel || panel.hidden) return;
      panel.hidden = true;
      renderControls();
      if (focusAdj && adj && adj.isConnected) adj.focus();
    }
    function togglePanel() { if (panel && !panel.hidden) closePanel(false); else openPanel(); }

    // ---- wiring ---------------------------------------------------------------------------------------------------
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
      if (storeTimer) writeStoreNow();
      destroyed = true;
      INSTANCES.delete(entry);
      syncLoop();
      if (observer) observer.disconnect();
      window.removeEventListener('resize', renderControls);
      [button, adj, panel, overlay].forEach((n) => n && n.remove());
      const lose = engine && engine.gl && engine.gl.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();
      engine = null;
    }

    return Object.freeze({
      capture,
      setEnabled: (on) => setOn(on),
      setLook,
      setTube,
      setParam: (key, value) => { setParam(key, value); renderPanel(); },
      getParams: () => ({ ...currentValues() }),
      resetParams: (key) => resetParams(key),
      importPreset,
      exportPreset,
      openPanel,
      closePanel: () => closePanel(false),
      destroy,
      get canvas() { return activeOverlay(); },
      get state() {
        return {
          on: state.on, look: state.look, tube: state.tube, broken, scale: SCALE_STEPS[scaleStep],
          edited: Object.keys(editsFor(state.look)).length, panel: !!panel && !panel.hidden,
        };
      },
    });
  }

  window.D4RFault = Object.freeze({
    mount,
    activeCanvas,
    looks: Object.freeze(LOOKS.map((l) => Object.freeze({ id: l.id, name: l.name, group: l.group }))),
    tubes: Object.freeze(TUBES.map((t) => Object.freeze({ id: t.id, name: t.name }))),
    version: '1.2.0',
  });
})();
