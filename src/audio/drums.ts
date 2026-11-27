// Drum machine one-shots for the newer tracks (909-ish, boom-bap, warehouse techno). Each voice is
// synthesised once into a mono sample and then stamped onto the grid, which keeps renders fast.
import { oneShot, rng, softClip, Svf, type Bus, type Samples } from './dsp';

const TAU = 2 * Math.PI;

export interface KickShape {
  /** Start and end pitch of the sweep, Hz. */
  readonly from: number;
  readonly to: number;
  /** Pitch sweep time constant, seconds. */
  readonly sweep: number;
  /** Body decay time constant, seconds. */
  readonly decay: number;
  readonly click: number;
  readonly drive: number;
  readonly length: number;
}

export const KICK_909: KickShape = { from: 240, to: 52, sweep: 0.03, decay: 0.2, click: 0.35, drive: 1.6, length: 0.5 };
export const KICK_BOOM: KickShape = { from: 130, to: 48, sweep: 0.045, decay: 0.24, click: 0.12, drive: 1.25, length: 0.55 };
export const KICK_TECHNO: KickShape = { from: 190, to: 46, sweep: 0.026, decay: 0.16, click: 0.25, drive: 2.2, length: 0.42 };

/** Sine kick with a pitch sweep, short beater click and soft saturation. */
export function kickShot(sr: number, k: KickShape, seed = 11): Samples {
  const rnd = rng(seed);
  const click = new Svf(3200, 0.7, sr);
  let ph = 0;
  return oneShot(sr, k.length, (t) => {
    const f = k.to + (k.from - k.to) * Math.exp(-t / k.sweep);
    ph += f / sr;
    const hold = t < 0.012 ? 1 : Math.exp(-(t - 0.012) / k.decay);
    const body = Math.sin(TAU * ph) * hold;
    const beater = click.run(rnd()) * Math.exp(-t / 0.004) * k.click;
    const fadeOut = t > k.length - 0.02 ? Math.max(0, (k.length - t) / 0.02) : 1;
    return softClip((body + beater) * k.drive) * 0.8 * fadeOut;
  });
}

/** 909-style hand clap: four quick noise bursts then a short room tail, band-passed. */
export function clapShot(sr: number, seed: number): Samples {
  const rnd = rng(seed);
  const bp = new Svf(1150, 1.4, sr);
  const bursts = [0, 0.0095, 0.019, 0.0305];
  return oneShot(sr, 0.32, (t) => {
    let env = 0;
    for (const b of bursts) if (t >= b) env = Math.max(env, Math.exp(-(t - b) / 0.0045));
    const tail = t >= 0.0305 ? 0.55 * Math.exp(-(t - 0.0305) / 0.1) : 0;
    bp.run(rnd());
    return bp.band * Math.max(env, tail) * 1.9;
  });
}

/** Tuned snare: two body partials plus band-limited noise. */
export function snareShot(sr: number, seed: number, tone = 185, snappy = 0.18, dusty = false): Samples {
  const rnd = rng(seed);
  const hp = new Svf(1800, 0.6, sr);
  const lp = new Svf(dusty ? 5200 : 11000, 0.6, sr);
  let p1 = 0;
  let p2 = 0;
  return oneShot(sr, 0.4, (t) => {
    p1 += (tone * (1 + 0.5 * Math.exp(-t / 0.01))) / sr;
    p2 += (tone * 1.78) / sr;
    const body = (Math.sin(TAU * p1) + 0.5 * Math.sin(TAU * p2)) * Math.exp(-t / 0.05) * 0.55;
    hp.run(rnd());
    const noise = hp.high * Math.exp(-t / snappy) * 0.75;
    return lp.run(body + noise);
  });
}

// TR-808 metal oscillator bank, also the base of the 909-ish hats here.
const METAL = [205.3, 304.4, 369.6, 522.7, 540, 800] as const;

/** Metallic hi-hat or ride: six detuned squares + noise, high-passed. */
export function hatShot(sr: number, seed: number, decay: number, opts: { tone?: number; noise?: number; length?: number; bright?: number } = {}): Samples {
  const rnd = rng(seed);
  const tone = opts.tone ?? 1.6;
  const noiseAmt = opts.noise ?? 0.6;
  const hp = new Svf(opts.bright ?? 7600, 0.9, sr);
  const peak = new Svf(10500, 1.2, sr);
  const ph = new Float64Array(METAL.length);
  const inc = METAL.map((f) => (f * tone) / sr);
  const length = opts.length ?? Math.min(1.6, decay * 7);
  return oneShot(sr, length, (t) => {
    let m = 0;
    for (let k = 0; k < ph.length; k++) {
      ph[k] = (ph[k] + inc[k]) % 1;
      m += ph[k] < 0.5 ? 1 : -1;
    }
    const x = (m / ph.length) * (1 - noiseAmt) + rnd() * noiseAmt;
    hp.run(x);
    peak.run(hp.high);
    const env = Math.min(1, t / 0.0007) * Math.exp(-t / decay);
    const fadeOut = t > length - 0.01 ? Math.max(0, (length - t) / 0.01) : 1;
    return (hp.high * 0.8 + peak.band * 0.5) * env * fadeOut;
  });
}

/** Washy crash for section downbeats. */
export function crashShot(sr: number, seed: number): Samples {
  return hatShot(sr, seed, 0.55, { tone: 2.3, noise: 0.75, length: 2.2, bright: 4200 });
}

/** Soft shaker grain: noise with a short swell. */
export function shakerShot(sr: number, seed: number): Samples {
  const rnd = rng(seed);
  const f = new Svf(6200, 1.1, sr);
  return oneShot(sr, 0.12, (t) => {
    f.run(rnd());
    const env = Math.min(1, t / 0.012) * Math.exp(-Math.max(0, t - 0.012) / 0.03);
    return f.band * env * 1.4;
  });
}

/** Brush swish across a drum head: slowly swelling band-passed noise. */
export function brushShot(sr: number, seed: number, seconds: number): Samples {
  const rnd = rng(seed);
  const f = new Svf(3400, 0.8, sr);
  return oneShot(sr, seconds, (t) => {
    f.run(rnd());
    const u = t / seconds;
    const env = Math.sin(Math.PI * Math.min(1, u)) ** 1.5;
    return f.band * env * 0.9;
  });
}

/** Industrial FM clank for techno percussion. */
export function metalShot(sr: number, hz: number, decay = 0.12, ratio = 1.414): Samples {
  return oneShot(sr, decay * 6, (t) => {
    const idx = 3.2 * Math.exp(-t / 0.02);
    const mod = Math.sin(TAU * hz * ratio * t) * idx;
    const env = Math.min(1, t / 0.0006) * Math.exp(-t / decay);
    return Math.sin(TAU * hz * t + mod) * env * 0.7;
  });
}

/** Short wooden rim / clave tick. */
export function tickShot(sr: number, hz: number): Samples {
  return oneShot(sr, 0.05, (t) => (Math.sin(TAU * hz * t) + 0.5 * Math.sin(TAU * hz * 2.37 * t)) * Math.exp(-t / 0.009) * 0.6);
}

/** Build-up noise sweep: filter opens and level rises over `seconds`. */
export function sweepShot(sr: number, seed: number, seconds: number, up = true): Samples {
  const rnd = rng(seed);
  const f = new Svf(400, 1.6, sr);
  let n = 0;
  return oneShot(sr, seconds, (t) => {
    const u = Math.min(1, t / seconds);
    const v = up ? u : 1 - u;
    if ((n++ & 15) === 0) f.set(300 + 9000 * v * v, 1.6, sr);
    f.run(rnd());
    const env = up ? u * u * (u > 0.97 ? (1 - u) / 0.03 : 1) : (1 - u) * Math.min(1, t / 0.01);
    return f.band * env * 0.8;
  });
}

/**
 * Vinyl bed: band-limited hiss plus crackle pops, written straight into the bus. Pops are placed
 * as events (about seven a second) so the hot loop only draws one random number per sample.
 */
export function vinylBed(out: Bus, sr: number, seed: number, gain: number, from = 0, to = out.l.length): void {
  const rnd = rng(seed);
  const lpA = Math.exp((-2 * Math.PI * 5200) / sr);
  const hpA = Math.exp((-2 * Math.PI * 300) / sr);
  const h = 0.12 * gain;
  let lp = 0;
  let slow = 0;
  for (let i = from; i < to; i++) {
    lp = lpA * lp + (1 - lpA) * rnd();
    slow = hpA * slow + (1 - hpA) * lp;
    const v = (lp - slow) * h;
    out.l[i] += v;
    out.r[i] += v * 0.94;
  }
  const popLen = Math.max(8, Math.round(0.004 * sr));
  const ring = 2 * Math.PI * (2400 / sr);
  const meanGap = sr / 7;
  for (let at = from + Math.round(meanGap * 0.5 * (rnd() + 1)); at < to; ) {
    const amp = gain * 1.4 * (0.4 + 0.3 * (rnd() + 1)) * (rnd() < 0 ? -1 : 1);
    const pan = rnd() * 0.7;
    const end = Math.min(to, at + popLen);
    for (let i = at; i < end; i++) {
      const k = i - at;
      const v = amp * Math.sin(ring * k) * Math.exp(-k / (popLen * 0.25));
      out.l[i] += v * (1 - pan);
      out.r[i] += v * (1 + pan);
    }
    at += Math.max(1, Math.round(-Math.log(Math.max(1e-6, 0.5 * (rnd() + 1))) * meanGap));
  }
}
