// The camera listens to the music: one offline pass over the song finds the kicks, snares, drops
// and quiet breaks, then each frame looks up how hard they hit at the playback position.
// Pure functions on sample arrays, so it runs the same on a built-in song, a file or Strudel.

/** Analysis frame, seconds: fine enough to place a kick within a frame of video. */
const HOP = 0.01;
const KICK_CUT_HZ = 120;
const SNARE_LOW_HZ = 1000;
const SNARE_HIGH_HZ = 5000;
/** Shortest gap between two hits of one kind, seconds. */
const KICK_GAP = 0.09;
const SNARE_GAP = 0.12;
/** A hit must rise this much in log energy over ~20 ms (natural log, about 4 dB). */
const MIN_RISE = 0.9;
/**
 * ...unless the band never falls quiet between hits (a long distorted kick at a fast tempo): then
 * the bar is RISE_SHARE of the typical big rise nearby (RISE_PERCENTILE of the band's rise peaks
 * within RISE_WINDOW seconds), but never under MIN_RISE_FLOOR.
 */
const RISE_SHARE = 0.35;
const RISE_PERCENTILE = 0.9;
const RISE_WINDOW = 3;
const MIN_RISE_FLOOR = 0.35;
/** Hits quieter than this share of the band's loudest hop are ignored (ghost notes, bleed). */
const KICK_FLOOR = 0.12;
const SNARE_FLOOR = 0.08;
/**
 * A kick's click is gone in a few ms; a snare or clap rings on. Its body is the mean snare-band
 * energy from SNARE_BODY_FROM to SNARE_BODY_TO hops after the onset, and a snare's body must
 * reach SNARE_BODY_FLOOR of the song's fullest one.
 */
const SNARE_BODY_FROM = 3;
const SNARE_BODY_TO = 6;
const SNARE_BODY_FLOOR = 0.3;
/** ...and still hold this share of its onset's energy there (a click falls to ~0, a snare ~0.1). */
const SNARE_RING = 0.04;
/** Hats live above HAT_HZ; a snare is at least SNARE_VS_HAT times louder in its band than there. */
const HAT_HZ = 7000;
const SNARE_VS_HAT = 2;
/** Drop: the next DROP_AFTER seconds are this much louder than the DROP_BEFORE seconds before. */
const DROP_BEFORE = 4;
const DROP_AFTER = 2;
const DROP_RISE = 2.2;
/** ...and the bit before was a real break, quieter than this share of the song's median. */
const DROP_BREAK = 0.5;
const DROP_COOLDOWN = 8;
/** A drop lands on the first kick from this many seconds before the loudness jump. */
const DROP_SNAP = 0.1;
/** Calm (a break): loudness under CALM_LOW of the median is fully calm, over CALM_HIGH not at all. */
const CALM_LOW = 0.35;
const CALM_HIGH = 0.6;
/** Calm is judged on this much audio around each point, seconds. */
const CALM_WINDOW = 1;
/** How long each hit rings in the camera, seconds. */
const KICK_TAU = 0.11;
const SNARE_TAU = 0.16;
const DROP_TAU = 0.9;

export interface Hit {
  readonly t: number;
  /** 0..1, against the loudest hit of its kind. */
  readonly strength: number;
}

export interface ReactMap {
  readonly duration: number;
  /** Seconds per analysis frame (the calm curve's step). */
  readonly hop: number;
  readonly kicks: readonly Hit[];
  readonly snares: readonly Hit[];
  readonly drops: readonly number[];
  /** Calm (0..1) per hop: 1 inside a quiet break. */
  readonly calm: Float32Array;
}

export interface ReactSample {
  /** 0..1 envelopes. */
  readonly kick: number;
  readonly snare: number;
  readonly drop: number;
  /** +1 or -1, alternating per snare, so the roll rocks instead of drifting one way. */
  readonly snareSide: number;
  /** Seconds since the drop hit (for its shake), Infinity when none rings. */
  readonly sinceDrop: number;
  readonly calm: number;
}

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const mod = (x: number, m: number): number => ((x % m) + m) % m;

/** One-pole low-pass, in place. */
function lowPass(x: Float32Array, hz: number, rate: number): void {
  const a = 1 - Math.exp((-2 * Math.PI * hz) / rate);
  let y = 0;
  for (let i = 0; i < x.length; i++) {
    y += a * (x[i] - y);
    x[i] = y;
  }
}

/** One-pole high-pass, in place. */
function highPass(x: Float32Array, hz: number, rate: number): void {
  const a = Math.exp((-2 * Math.PI * hz) / rate);
  let prevX = 0;
  let y = 0;
  for (let i = 0; i < x.length; i++) {
    y = a * (y + x[i] - prevX);
    prevX = x[i];
    x[i] = y;
  }
}

/** Mean square per hop. */
function hopEnergy(x: Float32Array, hop: number): Float32Array {
  const n = Math.floor(x.length / hop);
  const out = new Float32Array(n);
  for (let h = 0; h < n; h++) {
    let sum = 0;
    for (let i = h * hop; i < (h + 1) * hop; i++) sum += x[i] * x[i];
    out[h] = sum / hop;
  }
  return out;
}

function median(values: Float32Array): number {
  const sorted = Float32Array.from(values).sort();
  return sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
}

/** Local peaks of the rise curve that clear MIN_RISE_FLOOR, by hop. */
function risePeaks(rises: Float32Array): { h: number; rise: number }[] {
  const peaks: { h: number; rise: number }[] = [];
  for (let i = 0; i < rises.length; i++) {
    const before = i > 0 ? rises[i - 1] : -Infinity;
    const after = i < rises.length - 1 ? rises[i + 1] : -Infinity;
    if (rises[i] > MIN_RISE_FLOOR && rises[i] >= before && rises[i] > after) peaks.push({ h: i, rise: rises[i] });
  }
  return peaks;
}

/** The rise a hit at hop i needs: MIN_RISE, lowered where the band never falls quiet. */
function riseBarAt(peaks: readonly { h: number; rise: number }[], i: number, windowHops: number): number {
  let lo = 0;
  let hi = peaks.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (peaks[mid].h < i - windowHops) lo = mid + 1;
    else hi = mid;
  }
  const near: number[] = [];
  for (let j = lo; j < peaks.length && peaks[j].h <= i + windowHops; j++) near.push(peaks[j].rise);
  if (!near.length) return MIN_RISE;
  near.sort((a, b) => a - b);
  const typical = near[Math.min(near.length - 1, Math.floor(near.length * RISE_PERCENTILE))];
  return Math.min(MIN_RISE, Math.max(MIN_RISE_FLOOR, RISE_SHARE * typical));
}

/** Onsets in a band: sharp rises in log energy, one per refractory gap, strength by loudness. */
function pickHits(energy: Float32Array, hopSec: number, gapHops: number, floor: number): Hit[] {
  let peak = 0;
  for (const e of energy) peak = Math.max(peak, e);
  if (peak <= 0) return [];
  const quiet = Math.log(peak * 1e-6);
  const log = Float32Array.from(energy, (e) => Math.log(e + peak * 1e-6));
  // Before the start counts as silence, so a song that opens on a kick keeps that kick.
  const at = (i: number): number => (i < 0 ? quiet : log[i]);
  const rises = Float32Array.from(energy, (_, i) => log[i] - Math.min(at(i - 1), at(i - 2)));
  const peaks = risePeaks(rises);
  const windowHops = Math.round(RISE_WINDOW / hopSec);
  const raw: { h: number; e: number }[] = [];
  let last = -Infinity;
  for (let i = 0; i < energy.length; i++) {
    if (rises[i] < MIN_RISE_FLOOR || i - last < gapHops) continue;
    if (rises[i] < MIN_RISE && rises[i] < riseBarAt(peaks, i, windowHops)) continue;
    // The hit's level is the loudest hop just after the rise.
    let e = 0;
    for (let j = i; j < Math.min(energy.length, i + 4); j++) e = Math.max(e, energy[j]);
    if (e < floor * peak) continue;
    raw.push({ h: i, e });
    last = i;
  }
  const loudest = raw.reduce((m, r) => Math.max(m, r.e), 0);
  return raw.map((r) => ({ t: r.h * hopSec, strength: clamp01(Math.sqrt(r.e / loudest)) }));
}

/** Running mean of `x` over `[i + from, i + to)` hops, for every i (edges use what exists). */
function windowMean(x: Float32Array, from: number, to: number): Float32Array {
  const prefix = new Float64Array(x.length + 1);
  for (let i = 0; i < x.length; i++) prefix[i + 1] = prefix[i] + x[i];
  return Float32Array.from(x, (_, i) => {
    const a = Math.max(0, i + from);
    const b = Math.min(x.length, i + to);
    return b > a ? (prefix[b] - prefix[a]) / (b - a) : 0;
  });
}

/** Loudness averaged over CALM_WINDOW, so the gaps between drum hits do not read as breaks. */
function levelCurve(energy: Float32Array, hopSec: number): Float32Array {
  const half = Math.round(CALM_WINDOW / hopSec / 2);
  return windowMean(energy, -half, half);
}

function findDrops(energy: Float32Array, hopSec: number, kicks: readonly Hit[]): number[] {
  const hops = (s: number): number => Math.round(s / hopSec);
  const before = windowMean(energy, -hops(DROP_BEFORE), 0);
  const after = windowMean(energy, 0, hops(DROP_AFTER));
  const med = median(levelCurve(energy, hopSec));
  const drops: number[] = [];
  let i = hops(DROP_BEFORE);
  while (i < energy.length - hops(DROP_AFTER)) {
    const isDrop = after[i] > DROP_RISE * before[i] && before[i] < DROP_BREAK * med;
    if (!isDrop) {
      i++;
      continue;
    }
    // The test first passes as the loud part slides into the window: the drop itself is where
    // the rise peaks, within the next DROP_AFTER. Then snap to the kick that lands it.
    let best = i;
    for (let j = i; j < Math.min(energy.length - hops(DROP_AFTER), i + hops(DROP_AFTER)); j++) {
      if (after[j] / (before[j] + 1e-12) > after[best] / (before[best] + 1e-12)) best = j;
    }
    const t = best * hopSec;
    // The ratio plateaus while the window still holds only silence before the hit, so the drop
    // is the first kick from there on.
    const kick = kicks.find((k) => k.t >= t - DROP_SNAP && k.t <= t + DROP_AFTER);
    drops.push(kick ? kick.t : t);
    i = best + hops(DROP_COOLDOWN);
  }
  return drops;
}

function calmCurve(energy: Float32Array, hopSec: number): Float32Array {
  const level = levelCurve(energy, hopSec);
  const med = median(level);
  if (med <= 0) return new Float32Array(energy.length);
  return Float32Array.from(level, (e) => clamp01((CALM_HIGH * med - e) / ((CALM_HIGH - CALM_LOW) * med)));
}

/** Mean of energy over hops [from, to] after h, clipped to the array. */
function bodyAt(energy: Float32Array, h: number): number {
  let sum = 0;
  let n = 0;
  for (let j = h + SNARE_BODY_FROM; j <= h + SNARE_BODY_TO && j < energy.length; j++, n++) sum += energy[j];
  return n ? sum / n : 0;
}

/**
 * Snares and claps: onsets in the snare band that ring on (a kick's click leaks into the band but
 * dies at once) and are not just a hat (loud above HAT_HZ next to the snare band). Strength is by
 * the body, so a big backbeat outweighs a ghost note.
 */
function pickSnares(energy: Float32Array, hatEnergy: Float32Array, hopSec: number): Hit[] {
  const onsets = pickHits(energy, hopSec, Math.round(SNARE_GAP / hopSec), SNARE_FLOOR);
  const scored = onsets.map((o) => {
    const h = Math.round(o.t / hopSec);
    let n = 0;
    let hat = 0;
    for (let j = h; j < Math.min(h + 4, energy.length); j++) {
      n = Math.max(n, energy[j]);
      hat = Math.max(hat, hatEnergy[j] ?? 0);
    }
    const body = bodyAt(energy, h);
    return { t: o.t, body, snareLike: n >= SNARE_VS_HAT * hat && body >= SNARE_RING * n };
  });
  const fullest = scored.reduce((m, s) => (s.snareLike ? Math.max(m, s.body) : m), 0);
  if (fullest <= 0) return [];
  return scored
    .filter((s) => s.snareLike && s.body >= SNARE_BODY_FLOOR * fullest)
    .map((s) => ({ t: s.t, strength: clamp01(Math.sqrt(s.body / fullest)) }));
}

/**
 * Analyses a song. `hits` is the audio the drums are found in (the beat layer of a built-in song,
 * or the whole file); `body` is added to it for loudness (drops and breaks), when there is one.
 */
export function analyseReact(hits: Float32Array, body: Float32Array | null, rate: number): ReactMap {
  const hop = Math.max(1, Math.round(rate * HOP));
  const hopSec = hop / rate;
  const kickBand = Float32Array.from(hits);
  lowPass(kickBand, KICK_CUT_HZ, rate);
  lowPass(kickBand, KICK_CUT_HZ, rate);
  const snareBand = Float32Array.from(hits);
  highPass(snareBand, SNARE_LOW_HZ, rate);
  highPass(snareBand, SNARE_LOW_HZ, rate);
  lowPass(snareBand, SNARE_HIGH_HZ, rate);
  lowPass(snareBand, SNARE_HIGH_HZ, rate);
  const hatBand = Float32Array.from(hits);
  highPass(hatBand, HAT_HZ, rate);
  highPass(hatBand, HAT_HZ, rate);
  const kickEnergy = hopEnergy(kickBand, hop);
  const hatEnergy = hopEnergy(hatBand, hop);
  const kicks = pickHits(kickEnergy, hopSec, Math.round(KICK_GAP / hopSec), KICK_FLOOR);
  const snares = pickSnares(hopEnergy(snareBand, hop), hatEnergy, hopSec);
  const full = body && body.length === hits.length ? Float32Array.from(hits, (v, i) => v + body[i]) : hits;
  const loud = hopEnergy(full, hop);
  return { duration: hits.length / rate, hop: hopSec, kicks, snares, drops: findDrops(loud, hopSec, kicks), calm: calmCurve(loud, hopSec) };
}

/** Index of the last hit at or before t, or -1. */
function lastAtOrBefore(hits: readonly Hit[], t: number): number {
  let lo = 0;
  let hi = hits.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (hits[mid].t <= t) {
      found = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return found;
}

/** Seconds since the last hit (wrapping round the loop) and which one it was. */
function sinceLast(hits: readonly Hit[], t: number, duration: number): { dt: number; index: number } | null {
  if (!hits.length) return null;
  const i = lastAtOrBefore(hits, t);
  if (i >= 0) return { dt: t - hits[i].t, index: i };
  const lastIndex = hits.length - 1;
  return { dt: t + duration - hits[lastIndex].t, index: lastIndex };
}

/** How hard the music hits at `seconds` into it (wraps, so a looping song keeps going). */
export function reactAt(map: ReactMap, seconds: number): ReactSample {
  const t = mod(seconds, map.duration);
  const k = sinceLast(map.kicks, t, map.duration);
  const s = sinceLast(map.snares, t, map.duration);
  const dropTimes = map.drops.map((d) => ({ t: d, strength: 1 }));
  const d = sinceLast(dropTimes, t, map.duration);
  const calm = map.calm.length ? map.calm[Math.min(map.calm.length - 1, Math.floor(t / map.hop))] : 0;
  return {
    kick: k ? map.kicks[k.index].strength * Math.exp(-k.dt / KICK_TAU) : 0,
    snare: s ? map.snares[s.index].strength * Math.exp(-s.dt / SNARE_TAU) : 0,
    snareSide: s && s.index % 2 === 1 ? -1 : 1,
    drop: d ? Math.exp(-d.dt / DROP_TAU) : 0,
    sinceDrop: d ? d.dt : Infinity,
    calm,
  };
}

/** Camera moves from a sample. */
export interface ReactCamera {
  /** Zoom factor, 1 = none. */
  readonly punch: number;
  /** Extra roll, degrees. */
  readonly roll: number;
  /** Frame shake as a share of the half frame. */
  readonly shakeX: number;
  readonly shakeY: number;
}

/** Most the snare rocks the frame, degrees. */
const SNARE_ROLL = 6;
/** A drop adds this much to the zoom punch and this much roll, degrees. */
const DROP_PUNCH = 0.35;
const DROP_ROLL = 4;
const DROP_SHAKE = 0.05;
const SHAKE_HZ = 9;
/** In a break the kicks land softer, so the drop after it hits harder by contrast. */
const CALM_SOFTEN = 0.7;

/** Turns how the music hits into camera moves. `amount` is the punch setting (0..). */
export function reactCamera(r: ReactSample, amount: number): ReactCamera {
  const a = Math.max(0, amount);
  const soften = 1 - CALM_SOFTEN * r.calm;
  const ringing = r.drop > 0 && Number.isFinite(r.sinceDrop);
  const phase = ringing ? r.sinceDrop * SHAKE_HZ * 2 * Math.PI : 0;
  const shake = ringing ? r.drop * DROP_SHAKE : 0;
  return {
    punch: 1 + a * r.kick * soften + DROP_PUNCH * r.drop,
    roll: SNARE_ROLL * r.snare * r.snareSide * soften + (ringing ? DROP_ROLL * r.drop * Math.sin(phase * 0.5) : 0),
    shakeX: shake * Math.sin(phase),
    shakeY: shake * Math.cos(phase * 1.3),
  };
}

/** One line for the Motion tab about what the camera heard. */
export function reactSummary(map: ReactMap): string {
  const n = (count: number, one: string, many: string): string => `${count} ${count === 1 ? one : many}`;
  return `Hearing ${n(map.kicks.length, 'kick', 'kicks')}, ${n(map.snares.length, 'snare', 'snares')} and ${n(map.drops.length, 'drop', 'drops')}: kicks punch in, snares rock the frame, drops throw it.`;
}
