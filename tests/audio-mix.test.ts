// Mix checks on the mastered tracks, measured offline with meters that are independent of
// master.ts: loudness match, peak ceiling, a real gap between the beat stem and the full mix,
// clean numbers (no NaN, no DC) and no clicks at the loop seam, the section changes or note ends.
import { describe, expect, test } from 'vitest';
import { createBus, type Bus } from '../src/audio/dsp';
import { clapShot, crashShot, hatShot, KICK_TECHNO, kickShot, metalShot, snareShot, sweepShot } from '../src/audio/drums';
import { rhodesShot, stabChord, uprightNote, vibesNote } from '../src/audio/keys';
import { renderTrackLayers, TRACK_IDS, TRACKS, type TrackId } from '../src/audio/tracks';
import { arpPluck, bellPluck, hat, kick, leadNote, padChord, riser, snare, synthBass } from '../src/audio/voices';

const SR = 16000;
const TARGET_LUFS = -14;
const CEILING_DB = -1;
const MIN_STEM_GAP_DB = 3;

interface Mix {
  readonly full: readonly [Float32Array, Float32Array];
  readonly beat: readonly [Float32Array, Float32Array];
}

const cache = new Map<string, Mix>();
function mix(id: TrackId, bpm: number): Mix {
  const key = `${id}@${bpm}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const { beat, rest } = renderTrackLayers(id, bpm, SR);
  const full = [beat.left.map((v, i) => v + rest.left[i]), beat.right.map((v, i) => v + rest.right[i])] as const;
  const m: Mix = { full, beat: [beat.left, beat.right] };
  cache.set(key, m);
  return m;
}

const dB = (amp: number): number => 20 * Math.log10(amp);

function biquad(x: Float32Array, b: readonly number[], a: readonly number[]): Float64Array {
  const y = new Float64Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = b[0] * x[i] + b[1] * x1 + b[2] * x2 - a[0] * y1 - a[1] * y2;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v;
  }
  return y;
}

/** ITU-R BS.1770 integrated loudness (K-weighting, 400 ms / 75 % overlap, -70 and -10 gates). */
function lufs(l: Float32Array, r: Float32Array): number {
  const kw = (x: Float32Array): Float64Array => {
    let k = Math.tan((Math.PI * 1681.974450955533) / SR);
    const vh = 10 ** (3.999843853973347 / 20), vb = vh ** 0.4996667741545416, q = 0.7071752369554196;
    let a0 = 1 + k / q + k * k;
    const shelf = biquad(
      x,
      [(vh + (vb * k) / q + k * k) / a0, (2 * (k * k - vh)) / a0, (vh - (vb * k) / q + k * k) / a0],
      [(2 * (k * k - 1)) / a0, (1 - k / q + k * k) / a0],
    );
    k = Math.tan((Math.PI * 38.13547087602444) / SR);
    const q2 = 0.5003270373238773;
    a0 = 1 + k / q2 + k * k;
    return biquad(Float32Array.from(shelf), [1, -2, 1], [(2 * (k * k - 1)) / a0, (1 - k / q2 + k * k) / a0]);
  };
  const kl = kw(l), kr = kw(r);
  const hop = Math.round(0.1 * SR);
  const sub: number[] = [];
  for (let s = 0; s + hop <= l.length; s += hop) {
    let e = 0;
    for (let i = s; i < s + hop; i++) e += kl[i] * kl[i] + kr[i] * kr[i];
    sub.push(e / hop);
  }
  const blocks: number[] = [];
  for (let i = 0; i + 4 <= sub.length; i++) blocks.push((sub[i] + sub[i + 1] + sub[i + 2] + sub[i + 3]) / 4);
  const L = (e: number): number => -0.691 + 10 * Math.log10(e);
  const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
  const loud = blocks.filter((e) => L(e) > -70);
  const rel = L(mean(loud)) - 10;
  return L(mean(loud.filter((e) => L(e) > rel)));
}

const rms = (l: Float32Array, r: Float32Array): number => {
  let s = 0;
  for (let i = 0; i < l.length; i++) s += l[i] * l[i] + r[i] * r[i];
  return Math.sqrt(s / (2 * l.length));
};

/** Inter-sample peak estimate: the samples plus 4x Catmull-Rom interpolation, on the loop ring. */
function truePeak(x: Float32Array): number {
  const n = x.length;
  let p = 0;
  for (let i = 0; i < n; i++) {
    const a = x[(i + n - 1) % n], b = x[i], c = x[(i + 1) % n], d = x[(i + 2) % n];
    p = Math.max(p, Math.abs(b));
    for (const t of [0.25, 0.5, 0.75]) {
      p = Math.max(p, Math.abs(b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))));
    }
  }
  return p;
}

/** Largest step within +-1 ms of `at`, over the largest step in the +-50 ms around it (ring). */
function jumpRatio(x: Float32Array, at: number): number {
  const n = x.length;
  const step = (i: number): number => {
    const k = ((i % n) + n) % n;
    return Math.abs(x[k] - x[(k + n - 1) % n]);
  };
  const near = Math.round(0.001 * SR), far = Math.round(0.05 * SR);
  let inner = 0, outer = 1e-9;
  for (let k = -far; k <= far; k++) {
    if (Math.abs(k) <= near) inner = Math.max(inner, step(at + k));
    else outer = Math.max(outer, step(at + k));
  }
  return inner / outer;
}

const CASES = TRACK_IDS.flatMap((id) => [[id, TRACKS[id].suggestedBpm] as const, [id, 90] as const]);

describe('mastered mix', () => {
  test('every track lands on the same integrated loudness (within 1 dB of -14 LUFS)', () => {
    const louds = TRACK_IDS.map((id) => lufs(...mix(id, TRACKS[id].suggestedBpm).full));
    for (const l of louds) expect(Math.abs(l - TARGET_LUFS)).toBeLessThan(1);
    expect(Math.max(...louds) - Math.min(...louds)).toBeLessThan(1);
  });

  test.each(CASES)('%s @ %d bpm: true peak of full and beat stays under -1 dBFS', (id, bpm) => {
    const { full, beat } = mix(id, bpm);
    for (const ch of [...full, ...beat]) expect(dB(truePeak(ch))).toBeLessThanOrEqual(CEILING_DB + 0.05);
  });

  test.each(CASES)('%s @ %d bpm: the beat stem is at least 3 dB below the full mix', (id, bpm) => {
    const { full, beat } = mix(id, bpm);
    expect(dB(rms(...full)) - dB(rms(...beat))).toBeGreaterThanOrEqual(MIN_STEM_GAP_DB);
  });

  test.each(CASES)('%s @ %d bpm: finite samples and no DC offset', (id, bpm) => {
    const { full, beat } = mix(id, bpm);
    for (const ch of [...full, ...beat]) {
      let sum = 0;
      for (let i = 0; i < ch.length; i++) {
        if (!Number.isFinite(ch[i])) throw new Error(`non-finite sample at ${i}`);
        sum += ch[i];
      }
      expect(Math.abs(sum / ch.length)).toBeLessThan(1e-4);
    }
  });

  test.each(TRACK_IDS.map((id) => [id]))('%s: the seam and section changes jump no more than an ordinary beat', (id) => {
    const { full, beat } = mix(id, TRACKS[id].suggestedBpm);
    const { beats, sections } = TRACKS[id];
    for (const x of [full[0], full[1], beat[0], beat[1]]) {
      const at = (b: number): number => Math.round((b / beats) * x.length) % x.length;
      const starts = new Set(sections.map((s) => s.start));
      let ordinary = 0;
      for (let b = 0; b < beats; b++) if (!starts.has(b)) ordinary = Math.max(ordinary, jumpRatio(x, at(b)));
      for (const s of starts) expect(jumpRatio(x, at(s))).toBeLessThanOrEqual(ordinary);
    }
  });
});

describe('voice tails', () => {
  const VSR = 48000;
  /** Largest |sample| in the last 0.3 ms before a sound ends, relative to its peak. */
  const endRatio = (x: Float32Array): number => {
    let peak = 0, last = 0;
    for (let i = 0; i < x.length; i++) {
      peak = Math.max(peak, Math.abs(x[i]));
      if (x[i] !== 0) last = i;
    }
    let tail = 0;
    for (let i = Math.max(0, last - 15); i <= last; i++) tail = Math.max(tail, Math.abs(x[i]));
    return tail / peak;
  };
  const bus = (fn: (b: Bus) => void): Float32Array => {
    const b = createBus(VSR * 4);
    fn(b);
    return b.l;
  };
  const note = (fn: (o: { bus: Bus; send: null; sendAmt: number }) => void): Float32Array => {
    const o = { bus: createBus(VSR * 4), send: null, sendAmt: 0 };
    fn(o);
    return o.bus.l;
  };
  const SOUNDS: Record<string, () => Float32Array> = {
    kick: () => bus((b) => kick(b, 0, VSR)),
    snare: () => bus((b) => snare(b, 0, VSR, 3)),
    openHat: () => bus((b) => hat(b, 0, VSR, 3, 0.3, true)),
    riser: () => bus((b) => riser(b, 0, VSR, 2, 5)),
    synthBass: () => bus((b) => synthBass(b, 0, VSR, 38, 0.3)),
    pad: () => bus((b) => padChord(b, 0, VSR, [50, 57, 60], 2.6)),
    bell: () => bus((b) => bellPluck(b, 0, VSR, 69, 0.8, 0.2, 0)),
    arp: () => bus((b) => arpPluck(b, 0, VSR, 62, 0.2, 0.2, 0.9, 0)),
    lead: () => bus((b) => leadNote(b, 0, VSR, 74, 0.5, 0.66, 0.2, 0)),
    vibes: () => note((o) => vibesNote(o, 0, VSR, 72, 0.5, 0.3, 0)),
    upright: () => note((o) => uprightNote(o, 0, VSR, 36, 0.6, 0.6, 7)),
    stab: () => note((o) => stabChord(o, 0, VSR, [53, 56, 60], 0.25, 0.7, 2000, 0)),
    rhodes: () => rhodesShot(VSR, 55, 1, 0.6),
    technoKick: () => kickShot(VSR, KICK_TECHNO),
    clap: () => clapShot(VSR, 3),
    snareShot: () => snareShot(VSR, 3),
    hatShot: () => hatShot(VSR, 3, 0.07, { length: 0.3 }),
    crash: () => crashShot(VSR, 3),
    metal: () => metalShot(VSR, 318, 0.06),
    sweep: () => sweepShot(VSR, 3, 2),
  };
  test.each(Object.keys(SOUNDS).map((k) => [k]))('%s fades out instead of stopping dead', (name) => {
    expect(endRatio(SOUNDS[name]())).toBeLessThan(0.02);
  });
});
