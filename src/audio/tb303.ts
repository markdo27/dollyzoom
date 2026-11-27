// TB-303 style acid monosynth: one continuous oscillator through a resonant 4-pole ladder with
// per-step accent and slide, rendered over the whole song in a single pass so slides glide
// naturally across bar lines.
import { midiHz, panGains, softClip, type Bus, type Samples } from './dsp';

export interface AcidStep {
  readonly note: number | null;
  readonly accent: boolean;
  readonly slide: boolean;
}

export interface AcidKnobs {
  /** Base cutoff, Hz. */
  readonly cutoff: number;
  /** 0..1 resonance (0.95 is close to self-oscillation). */
  readonly reso: number;
  /** Filter envelope depth, octaves above the cutoff. */
  readonly envMod: number;
  /** Filter envelope decay time constant, seconds. */
  readonly decay: number;
  /** Square instead of saw. */
  readonly square: boolean;
  /** 0..1 amount sent to the delay. */
  readonly send: number;
}

export interface AcidOptions {
  readonly gain: number;
  readonly pan: number;
  readonly drive: number;
}

/** Parses compact pattern tokens: '7as' = +7 semitones, accent, slide; '-' = rest. */
export function parseAcid(tokens: readonly string[], root: number): AcidStep[] {
  return tokens.map((tok) => {
    if (tok.startsWith('-')) return { note: null, accent: false, slide: false };
    const m = /^(-?\d+)([as]*)$/.exec(tok);
    if (!m) throw new Error(`Bad acid step "${tok}"`);
    return { note: root + Number(m[1]), accent: m[2].includes('a'), slide: m[2].includes('s') };
  });
}

const CONTROL_RATE = 8; // filter coefficients update every 8 samples
const GLIDE_SECONDS = 0.05;
const ACCENT_DECAY = 0.16;
const MAX_CUTOFF_RATIO = 0.17; // of the sample rate, keeps the ladder stable

/** PolyBLEP correction for a naive saw at phase `t` with increment `dt`. */
function blep(t: number, dt: number): number {
  if (t < dt) {
    const x = t / dt;
    return x + x - x * x - 1;
  }
  if (t > 1 - dt) {
    const x = (t - 1) / dt;
    return x * x + x + x + 1;
  }
  return 0;
}

/**
 * Renders `steps` (one per 16th note from sample 0) into `out`, with an optional mono delay send.
 * `knobs(step)` gives the panel settings at each step so cutoff can sweep across sections.
 */
export function renderAcidLine(
  out: Bus,
  sr: number,
  stepSeconds: number,
  steps: readonly AcidStep[],
  knobs: (step: number) => AcidKnobs,
  o: AcidOptions,
  send: Samples | null,
): void {
  const len = out.l.length;
  const stepSamples = stepSeconds * sr;
  const [gl, gr] = panGains(o.pan);
  const glide = 1 - Math.exp(-1 / (GLIDE_SECONDS * sr));
  const ampUp = 1 - Math.exp(-1 / (0.003 * sr));
  const ampDown = 1 - Math.exp(-1 / (0.008 * sr));
  const accCharge = 1 - Math.exp(-1 / (0.03 * sr));
  let phase = 0;
  let freq = midiHz(45);
  let target = freq;
  let amp = 0;
  let fenv = 0;
  let accEnv = 0;
  let y1 = 0;
  let y2 = 0;
  let y3 = 0;
  let y4 = 0;
  let prevSlide = false;
  let prevNote: number | null = null;

  for (let s = 0; s < steps.length; s++) {
    const st = steps[s];
    const k = knobs(s);
    const s0 = Math.round(s * stepSamples);
    const s1 = Math.min(len, Math.round((s + 1) * stepSamples));
    if (s0 >= len) break;
    const legato = st.note !== null && prevSlide && prevNote !== null;
    if (st.note !== null) {
      target = midiHz(st.note);
      if (!legato) {
        freq = target;
        fenv = 1;
      }
    }
    const gateEnd = st.note === null ? s0 : st.slide ? s1 : s0 + Math.round(stepSamples * 0.55);
    const accent = st.accent && st.note !== null;
    const decay = Math.exp(-1 / ((accent ? Math.min(k.decay, ACCENT_DECAY) : k.decay) * sr));
    const resoK = k.reso * 3.95;
    const accentBoost = accent ? 1.4 : 1;
    let g = 0;
    let comp = 1;
    for (let i = s0; i < s1; i++) {
      if (((i - s0) & (CONTROL_RATE - 1)) === 0) {
        const fc = Math.min(sr * MAX_CUTOFF_RATIO, k.cutoff * 2 ** (k.envMod * fenv + (accent ? 1.3 * accEnv : 0)));
        g = 1 - Math.exp((-2 * Math.PI * fc) / sr);
        comp = 1 + resoK * 0.42;
      }
      freq += (target - freq) * glide;
      const dt = freq / sr;
      phase += dt;
      if (phase >= 1) phase -= 1;
      let osc = 2 * phase - 1 - blep(phase, dt);
      if (k.square) {
        const p2 = phase + 0.5 >= 1 ? phase - 0.5 : phase + 0.5;
        osc -= 2 * p2 - 1 - blep(p2, dt);
        osc *= 0.7;
      }
      const gate = i < gateEnd;
      amp += ((gate ? accentBoost : 0) - amp) * (gate ? ampUp : ampDown);
      fenv *= decay;
      accEnv += ((accent ? fenv : 0) - accEnv) * accCharge;
      const x = softClip(osc - resoK * y4);
      y1 += g * (x - y1);
      y2 += g * (y1 - y2);
      y3 += g * (y2 - y3);
      y4 += g * (y3 - y4);
      const v = softClip(y4 * comp * o.drive) * o.gain * amp;
      out.l[i] += v * gl;
      out.r[i] += v * gr;
      if (send) send[i] += v * k.send;
    }
    prevSlide = st.slide && st.note !== null;
    prevNote = st.note;
  }
}
