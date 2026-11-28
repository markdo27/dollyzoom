import { describe, expect, it } from 'vitest';
import { analyseReact, reactAt, reactCamera, reactSummary } from '../src/audio/react-analysis';
import { renderTrackLayers } from '../src/audio/tracks';

const RATE = 22050;

/** Deterministic noise so the tests never flake. */
function noise(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 31 - 1;
  };
}

function silence(seconds: number): Float32Array {
  return new Float32Array(Math.round(seconds * RATE));
}

/** A kick: a 55 Hz thump that dies in ~150 ms. */
function addKick(x: Float32Array, t: number, gain = 0.9): void {
  const start = Math.round(t * RATE);
  for (let i = 0; i < 0.2 * RATE && start + i < x.length; i++) {
    const s = i / RATE;
    x[start + i] += gain * Math.sin(2 * Math.PI * 55 * s) * Math.exp(-s / 0.05);
  }
}

/** A kick with a 1.4 kHz click on top, like the built-in drum machines: the click is in the snare band. */
function addClickyKick(x: Float32Array, t: number): void {
  addKick(x, t);
  const start = Math.round(t * RATE);
  for (let i = 0; i < 0.03 * RATE && start + i < x.length; i++) {
    const s = i / RATE;
    x[start + i] += 0.25 * Math.sin(2 * Math.PI * 1400 * s) * Math.exp(-s / 0.005);
  }
}

/** A snare: a burst of noise that dies in ~100 ms. */
function addSnare(x: Float32Array, t: number, rnd: () => number, gain = 0.6): void {
  const start = Math.round(t * RATE);
  for (let i = 0; i < 0.15 * RATE && start + i < x.length; i++) {
    x[start + i] += gain * rnd() * Math.exp(-i / RATE / 0.04);
  }
}

/** Four on the floor with snares on 2 and 4, at 120 bpm, for `bars` bars from `from`. */
function groove(x: Float32Array, from: number, bars: number, rnd: () => number, gain = 1): void {
  for (let beat = 0; beat < bars * 4; beat++) {
    const t = from + beat * 0.5;
    addKick(x, t, 0.9 * gain);
    if (beat % 2 === 1) addSnare(x, t, rnd, 0.6 * gain);
  }
}

describe('react analysis', () => {
  it('finds the kicks and snares of a plain groove', () => {
    const x = silence(8);
    groove(x, 0, 4, noise(1));
    const map = analyseReact(x, null, RATE);
    expect(map.kicks.length).toBe(16);
    expect(map.snares.length).toBe(8);
    map.kicks.forEach((k, i) => expect(Math.abs(k.t - i * 0.5)).toBeLessThan(0.03));
    map.snares.forEach((s, i) => expect(Math.abs(s.t - (i * 2 + 1) * 0.5)).toBeLessThan(0.03));
  });

  it('does not take a kick click for a snare', () => {
    const x = silence(4);
    for (let beat = 0; beat < 8; beat++) addClickyKick(x, beat * 0.5);
    const map = analyseReact(x, null, RATE);
    expect(map.kicks.length).toBe(8);
    expect(map.snares).toEqual([]);
  });

  it('still finds long distorted kicks that ring into the next one', () => {
    const x = silence(8);
    const beat = 60 / 138;
    for (let n = 0; n < 16; n++) {
      const start = Math.round(n * beat * RATE);
      for (let i = 0; i < 0.46 * RATE && start + i < x.length; i++) {
        const s = i / RATE;
        const f = 47 + 233 * Math.exp(-s / 0.022);
        x[start + i] += 0.8 * Math.tanh(5.5 * Math.sin(2 * Math.PI * f * s) * Math.exp(-s / 0.2));
      }
    }
    const map = analyseReact(x, null, RATE);
    expect(map.kicks.length).toBe(16);
    map.kicks.forEach((k, i) => expect(Math.abs(k.t - i * beat)).toBeLessThan(0.03));
  });

  it('finds nothing in silence', () => {
    const map = analyseReact(silence(4), null, RATE);
    expect(map.kicks).toEqual([]);
    expect(map.snares).toEqual([]);
    expect(map.drops).toEqual([]);
  });

  it('finds the drop after a quiet break, on its kick', () => {
    const x = silence(30);
    const rnd = noise(2);
    groove(x, 0, 6, rnd); // 0-12 s full
    groove(x, 12, 4, rnd, 0.08); // 12-20 s a near-silent break
    groove(x, 20, 5, rnd); // 20 s the drop
    const map = analyseReact(x, null, RATE);
    expect(map.drops.length).toBe(1);
    expect(Math.abs(map.drops[0] - 20)).toBeLessThan(0.05);
    expect(reactAt(map, 16).calm).toBeGreaterThan(0.9);
    expect(reactAt(map, 4).calm).toBe(0);
  });

  it('rings after each hit and fades before the next', () => {
    const x = silence(4);
    groove(x, 0, 2, noise(3));
    const map = analyseReact(x, null, RATE);
    const onKick = reactAt(map, map.kicks[2].t + 0.005).kick;
    const late = reactAt(map, map.kicks[2].t + 0.45).kick;
    expect(onKick).toBeGreaterThan(0.8);
    expect(late).toBeLessThan(0.05);
  });

  it('alternates the snare side and wraps round the loop', () => {
    const x = silence(4);
    groove(x, 0, 2, noise(4));
    const map = analyseReact(x, null, RATE);
    const a = reactAt(map, map.snares[0].t + 0.01).snareSide;
    const b = reactAt(map, map.snares[1].t + 0.01).snareSide;
    expect(a).toBe(-b);
    // Just before the first kick of the next loop, the last kick of this one is long gone.
    expect(reactAt(map, map.duration * 3 + 0.001).kick).toBeGreaterThan(0.8);
  });

  it('turns hits into camera moves, softer in a break', () => {
    const hit = { kick: 1, snare: 1, snareSide: 1, drop: 0, sinceDrop: Infinity, calm: 0 };
    const busy = reactCamera(hit, 0.1);
    const calm = reactCamera({ ...hit, calm: 1 }, 0.1);
    expect(busy.punch).toBeCloseTo(1.1);
    expect(calm.punch).toBeLessThan(busy.punch);
    expect(busy.roll).toBeGreaterThan(calm.roll);
    expect(busy.shakeX).toBe(0);
    const none = reactCamera({ ...hit, kick: 0, snare: 0 }, 0.1);
    expect(none).toEqual({ punch: 1, roll: 0, shakeX: 0, shakeY: 0 });
    const drop = reactCamera({ ...hit, drop: 1, sinceDrop: 0.03 }, 0.1);
    expect(drop.punch).toBeGreaterThan(busy.punch);
    expect(Math.hypot(drop.shakeX, drop.shakeY)).toBeGreaterThan(0);
  });

  it('says what it heard', () => {
    const x = silence(2);
    groove(x, 0, 1, noise(5));
    expect(reactSummary(analyseReact(x, null, RATE))).toMatch(/^Hearing 4 kicks, 2 snares and 0 drops/);
  });
});

describe('react analysis on a built-in song', () => {
  it('hears the synthwave backbeat on 2 and 4, not the kick clicks or the hats', () => {
    const sr = 44100;
    const bpm = 124;
    const beat = 60 / bpm;
    const { beat: drums } = renderTrackLayers('synthwave', bpm, sr);
    const mono = Float32Array.from(drums.left, (v, i) => (v + drums.right[i]) / 2);
    const map = analyseReact(mono, null, sr);
    const slot = (t: number) => Math.round((t / beat) * 4) % 16;
    const onBackbeat = map.snares.filter((s) => slot(s.t) === 4 || slot(s.t) === 12).length;
    expect(map.snares.length).toBeGreaterThan(40);
    expect(onBackbeat / map.snares.length).toBeGreaterThan(0.85);
    const onBeat = map.kicks.filter((k) => slot(k.t) % 4 === 0).length;
    expect(onBeat / map.kicks.length).toBeGreaterThan(0.95);
  }, 30000);
});

describe('drop shake', () => {
  it('slides the frustum by a share of its size and keeps its shape', async () => {
    const { shiftFrustum } = await import('../src/lens-fx');
    const f = { left: -2, right: 2, bottom: -1, top: 1, near: 0.1, far: 100 } as Parameters<typeof shiftFrustum>[0];
    const g = shiftFrustum(f, 0.1, -0.5);
    expect(g.left).toBeCloseTo(-1.8);
    expect(g.right - g.left).toBeCloseTo(4);
    expect(g.top).toBeCloseTo(0.5);
    expect(shiftFrustum(f, Number.NaN, 0)).toEqual(f);
  });
});
