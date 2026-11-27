// Voices for the rolling, hypnotic peak-time techno track: a kick with real weight and a bright
// beater click, tuned toms and congas for the hard-groove percussion loop, a short rolling bass
// (sine sub plus a plucked saw edge) and a two-operator FM bleep through a resonant low-pass.
// Drums are rendered once as mono one-shots; pitched voices write straight into a bus.
import { addStereo, midiHz, oneShot, panGains, rng, sinCycle, softClip, Svf, tailFadeSamples, type Bus, type Samples } from './dsp';
import { kickShot, type KickShape } from './drums';
import type { NoteOut } from './keys';

const TAU = 2 * Math.PI;

/** Long sweep and a slow body decay: the weight. A hot beater click on top: the attack. */
export const KICK_ROLLING: KickShape = { from: 240, to: 49, sweep: 0.024, decay: 0.21, click: 0.55, drive: 2.5, length: 0.5 };

/** Beater transient layered on the kick, Hz and time constant (seconds). */
const KICK_TOP_HZ = 1900;
const KICK_TOP_DECAY = 0.0035;
const KICK_TOP_GAIN = 0.9;

/** The rolling kick: the swept sine body plus a short high click so it cuts through the bass. */
export function rollingKickShot(sr: number, seed: number): Samples {
  const body = kickShot(sr, KICK_ROLLING, seed);
  const top = new Svf(KICK_TOP_HZ, 1.5, sr);
  const rnd = rng(seed + 1);
  const out = new Float32Array(body.length);
  for (let i = 0; i < body.length; i++) {
    const t = i / sr;
    top.run(rnd());
    out[i] = softClip(body[i] + top.band * Math.exp(-t / KICK_TOP_DECAY) * KICK_TOP_GAIN);
  }
  return out;
}

/** Tuned tom: a sine that drops onto its pitch plus a short burst of band-passed skin noise. */
export function tomShot(sr: number, hz: number, decay: number, seed: number): Samples {
  const rnd = rng(seed);
  const skin = new Svf(hz * 4, 1.2, sr);
  let ph = 0;
  return oneShot(sr, decay * 6, (t) => {
    ph += (hz * (1 + 0.55 * Math.exp(-t / 0.014))) / sr;
    const body = Math.sin(TAU * ph) * Math.exp(-t / decay);
    skin.run(rnd());
    const stick = skin.band * Math.exp(-t / 0.008) * 0.5;
    return softClip((body + stick) * 1.3) * 0.7;
  });
}

/** Conga slap: two partials with a fast fall and a little noise on the hit. */
export function congaShot(sr: number, hz: number, seed: number): Samples {
  const rnd = rng(seed);
  const slap = new Svf(hz * 6, 1.8, sr);
  return oneShot(sr, 0.18, (t) => {
    const tone = Math.sin(TAU * hz * t) + 0.45 * Math.sin(TAU * hz * 1.52 * t) * Math.exp(-t / 0.02);
    slap.run(rnd());
    return (tone * Math.exp(-t / 0.045) + slap.band * Math.exp(-t / 0.005) * 0.6) * 0.6;
  });
}

/** Rolling bass level of the plucked saw edge against the sine sub. */
const BASS_EDGE = 0.55;
const BASS_DRIVE = 1.6;

/**
 * Rolling bass note: a sine sub with a saw through a low-pass that snaps shut, then soft-driven.
 * `bright` 0..1 opens the pluck.
 */
export function rollBass(out: Bus, start: number, sr: number, midi: number, seconds: number, gain: number, bright: number): void {
  const f = midiHz(midi);
  const lp = new Svf(200, 1.3, sr);
  let ph = 0;
  let i = 0;
  addStereo(out, start, sr, seconds, 0, (t) => {
    ph = (ph + f / sr) % 1;
    if ((i++ & 7) === 0) lp.set(90 + 1500 * bright * Math.exp(-t / 0.035), 1.3, sr);
    const edge = lp.run(2 * ph - 1) * BASS_EDGE;
    const env = Math.min(1, t / 0.003) * Math.exp(-t / Math.max(0.05, seconds * 0.9));
    return softClip((sinCycle(ph) + edge) * BASS_DRIVE) * gain * env;
  });
}

/** FM bleep shape: modulation index fall, filter envelope fall and amp decay share, seconds. */
const BLEEP_FM_DECAY = 0.05;
const BLEEP_FILTER_DECAY = 0.03;
const BLEEP_RESONANCE = 2.8;

/**
 * Two-operator FM bleep (modulator an octave up) plus a thin pulse, through a resonant low-pass
 * with its own short envelope. `fm` is the starting modulation index; `cutoff` the base cutoff.
 */
export function bleepNote(
  o: NoteOut,
  start: number,
  sr: number,
  midi: number,
  seconds: number,
  gain: number,
  cutoff: number,
  fm: number,
  pan: number,
): void {
  const len = o.bus.l.length;
  const f = midiHz(midi);
  const n = Math.min(len, Math.floor(seconds * sr));
  const lp = new Svf(cutoff, BLEEP_RESONANCE, sr);
  const [gl, gr] = panGains(pan);
  const fade = tailFadeSamples(n, sr);
  const decay = Math.max(0.04, seconds * 0.45);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const ph = t * f;
    const index = fm * Math.exp(-t / BLEEP_FM_DECAY);
    const car = sinCycle(ph + (index * sinCycle(ph * 2)) / TAU);
    const pulse = ph - Math.floor(ph) < 0.3 ? 0.25 : -0.11;
    if ((i & 15) === 0) lp.set(cutoff * (0.6 + 1.6 * Math.exp(-t / BLEEP_FILTER_DECAY)), BLEEP_RESONANCE, sr);
    const env = Math.min(1, t / 0.0015) * Math.exp(-t / decay) * (i < n - fade ? 1 : (n - i) / fade);
    const v = lp.run(car + pulse) * gain * env;
    const at = (start + i) % len;
    o.bus.l[at] += v * gl;
    o.bus.r[at] += v * gr;
    if (o.send) o.send[at] += v * o.sendAmt;
  }
}
