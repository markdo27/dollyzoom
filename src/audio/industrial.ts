// Voices for the 80s-90s industrial tracks (EBM 1988, Berlin industrial techno 1992): a boxy
// drum-machine kick and a hard-clipped one, the gated-reverb snare of the late 80s, an anvil
// clank, a hammer of filtered noise, a driven pulse bass for the sequenced 16ths and a buzzing
// pulse stab. Drums are rendered once as mono one-shots; pitched voices write into a bus.
import { addStereo, createBus, midiHz, oneShot, panGains, rng, softClip, Svf, tailFadeSamples, type Bus, type Samples } from './dsp';
import type { KickShape } from './drums';
import { duckBus, reverbInto } from './fx';
import type { NoteOut } from './keys';

const TAU = 2 * Math.PI;

/** 1988 drum machine kick: short, boxy, a little driven. */
export const KICK_EBM: KickShape = { from: 170, to: 52, sweep: 0.028, decay: 0.12, click: 0.3, drive: 2, length: 0.34 };
/** 1992 warehouse kick: long sweep, clipped hard into a square-ish thud. */
export const KICK_CLIPPED: KickShape = { from: 280, to: 47, sweep: 0.022, decay: 0.2, click: 0.55, drive: 5.5, length: 0.46 };

/** How long the gate of the gated snare stays open, seconds. */
export const GATE_OPEN = 0.17;

/**
 * Late-80s gated snare: a tuned crack plus a dense noise "room" that holds flat and is cut dead
 * by a gate after GATE_OPEN seconds.
 */
export function gatedSnareShot(sr: number, seed: number, tone = 200): Samples {
  const rnd = rng(seed);
  const bp = new Svf(2600, 0.8, sr);
  const room = new Svf(1500, 0.6, sr);
  let ph = 0;
  const close = 0.008;
  return oneShot(sr, GATE_OPEN + close + 0.01, (t) => {
    ph += (tone * (1 + 0.5 * Math.exp(-t / 0.01))) / sr;
    const body = Math.sin(TAU * ph) * Math.exp(-t / 0.05) * 0.7;
    const n = rnd() * 2 - 1;
    bp.run(n);
    const crack = bp.band * Math.exp(-t / 0.03) * 1.6;
    room.run(n);
    const gate = t < GATE_OPEN ? 1 : Math.max(0, 1 - (t - GATE_OPEN) / close);
    const hold = Math.min(1, t / 0.006) * (0.55 + 0.45 * Math.exp(-t / 0.06));
    return softClip((body + crack + room.band * hold * 1.3) * 1.2) * gate * 0.85;
  });
}

/** Struck steel: inharmonic partials (pipe/anvil ratios) with a hard attack. */
export function anvilShot(sr: number, hz: number, decay = 0.25): Samples {
  const ratios = [1, 2.76, 5.4, 8.93];
  const amps = [1, 0.6, 0.35, 0.2];
  return oneShot(sr, decay * 4, (t) => {
    let s = 0;
    for (let k = 0; k < ratios.length; k++) s += amps[k] * Math.sin(TAU * hz * ratios[k] * t) * Math.exp(-t / (decay / (1 + k)));
    return softClip(s * Math.min(1, t / 0.0004) * 1.4) * 0.6;
  });
}

/** A hammer on sheet metal: a band of noise with a fast fall, driven. */
export function hammerShot(sr: number, seed: number, hz: number, seconds = 0.16): Samples {
  const rnd = rng(seed);
  const bp = new Svf(hz, 3.5, sr);
  return oneShot(sr, seconds, (t) => {
    bp.run(rnd() * 2 - 1);
    return softClip(bp.band * 4 * Math.exp(-t / (seconds * 0.25))) * 0.7;
  });
}

/**
 * Sequencer bass: a narrow pulse plus a sub octave through a resonant low-pass with a snappy
 * envelope, then driven. `bright` 0..1 opens the filter.
 */
export function pulseBass(
  out: Bus,
  start: number,
  sr: number,
  midi: number,
  seconds: number,
  gain: number,
  bright: number,
  drive = 2.2,
): void {
  const f = midiHz(midi);
  const lp = new Svf(400, 2.4, sr);
  let ph = 0;
  let i = 0;
  addStereo(out, start, sr, seconds, 0, (t) => {
    ph = (ph + f / sr) % 1;
    const pulse = ph < 0.32 ? 1 : -0.47;
    const sub = Math.sin(TAU * ph * 0.5);
    if ((i++ & 7) === 0) lp.set(110 + 2400 * bright * Math.exp(-t / 0.07), 2.4, sr);
    const v = lp.run(pulse) + sub * 0.35;
    const env = Math.min(1, t / 0.002) * (t > seconds - 0.012 ? Math.max(0, (seconds - t) / 0.012) : 1);
    return softClip(v * drive) * gain * env;
  });
}

/** Buzzing detuned pulse stab (one or more notes) for riffs and alarm lines, with its own send. */
export function pulseStab(
  o: NoteOut,
  start: number,
  sr: number,
  notes: readonly number[],
  seconds: number,
  gain: number,
  cutoff: number,
  pan: number,
): void {
  const len = o.bus.l.length;
  const n = Math.min(len, Math.floor(seconds * sr));
  const incs = notes.flatMap((m) => [(midiHz(m) * 0.995) / sr, (midiHz(m) * 1.006) / sr]);
  const ph = new Float64Array(incs.length);
  const lp = new Svf(cutoff, 3, sr);
  const [gl, gr] = panGains(pan);
  const fade = tailFadeSamples(n, sr);
  const decay = Math.max(0.05, seconds * 0.6);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    let s = 0;
    for (let k = 0; k < incs.length; k++) {
      ph[k] += incs[k];
      if (ph[k] >= 1) ph[k] -= 1;
      s += ph[k] < 0.5 ? 1 : -1;
    }
    if ((i & 15) === 0) lp.set(cutoff * (0.3 + Math.exp(-t / 0.08)), 3, sr);
    const env = Math.min(1, t / 0.002) * Math.exp(-t / decay) * (i < n - fade ? 1 : (n - i) / fade);
    const v = softClip(lp.run(s / incs.length) * 2.5) * gain * env;
    const at = (start + i) % len;
    o.bus.l[at] += v * gl;
    o.bus.r[at] += v * gr;
    if (o.send) o.send[at] += v * o.sendAmt;
  }
}

/**
 * Warehouse low end: the kick send through a dark room, driven, low-passed and ducked under
 * the next kick, added in mono to `into`.
 */
export function rumbleInto(
  into: Bus,
  send: Samples,
  sr: number,
  beatSec: number,
  level: number,
  active: (beat: number) => boolean,
  cutoff = 110,
): void {
  const room = createBus(into.l.length);
  reverbInto(send, room, sr, { size: 0.85, damp: 0.75, wet: 1, tail: 1 });
  const lp = new Svf(cutoff, 0.9, sr);
  const lp2 = new Svf(cutoff, 0.7, sr);
  const mono = room.l;
  for (let i = 0; i < mono.length; i++) mono[i] = lp2.run(lp.run(softClip((room.l[i] + room.r[i]) * 2.2)));
  duckBus({ l: mono, r: room.r.fill(0) }, sr, beatSec, 0.92, beatSec * 0.7, active);
  for (let i = 0; i < mono.length; i++) {
    into.l[i] += mono[i] * level;
    into.r[i] += mono[i] * level;
  }
}
