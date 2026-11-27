import { describe, expect, test } from 'vitest';
import { createSmoothClock, stepClock, type SmoothClockState } from '../src/audio/clock';
import { createLru } from '../src/audio/lru';
import { measureLoudness, PEAK_CEILING } from '../src/audio/master';
import { createRenderClient, SupersededError } from '../src/audio/render-client';
import { LOOP_BEATS, TRACK_SECTIONS, sectionAt } from '../src/audio/synth';
import {
  renderTrack,
  renderTrackLayers,
  TRACK_IDS,
  TRACKS,
  trackSectionAt,
  type TrackId,
  type TrackLayers,
} from '../src/audio/tracks';

const SR = 8000;
const BPM = 140;

const layersCache = new Map<TrackId, TrackLayers>();
const layers = (id: TrackId): TrackLayers => {
  let l = layersCache.get(id);
  if (!l) {
    l = renderTrackLayers(id, BPM, SR);
    layersCache.set(id, l);
  }
  return l;
};

const rms = (a: Float32Array, b: Float32Array): number => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * a[i] + b[i] * b[i];
  return Math.sqrt(s / (2 * a.length));
};

describe('track registry', () => {
  test('has the original synthwave plus at least 3 new 128-beat tracks', () => {
    expect(TRACK_IDS).toContain('synthwave');
    expect(TRACK_IDS.length).toBeGreaterThanOrEqual(4);
    for (const id of TRACK_IDS) {
      expect(TRACKS[id].id).toBe(id);
      expect(TRACKS[id].beats).toBe(128);
      expect(TRACKS[id].name.length).toBeGreaterThan(0);
    }
    expect(TRACKS.synthwave.beats).toBe(LOOP_BEATS);
    expect(TRACKS.synthwave.sections).toEqual(TRACK_SECTIONS);
  });

  test.each(TRACK_IDS.map((id) => [id]))('%s sections cover exactly [0, beats) in order', (id) => {
    const { sections, beats } = TRACKS[id];
    expect(sections.length).toBeGreaterThanOrEqual(4);
    expect(sections[0].start).toBe(0);
    expect(sections[sections.length - 1].end).toBe(beats);
    for (let i = 0; i < sections.length; i++) {
      expect(sections[i].end).toBeGreaterThan(sections[i].start);
      if (i > 0) expect(sections[i].start).toBe(sections[i - 1].end);
      expect(sections[i].name.length).toBeGreaterThan(0);
    }
  });

  test('trackSectionAt finds the section, wraps the loop and gives the bar', () => {
    for (const id of TRACK_IDS) {
      for (const [i, s] of TRACKS[id].sections.entries()) {
        expect(trackSectionAt(id, s.start).index).toBe(i);
        expect(trackSectionAt(id, s.end - 0.001).index).toBe(i);
        expect(trackSectionAt(id, s.start + 128).section).toBe(s);
      }
    }
    expect(trackSectionAt('acid', -0.5).index).toBe(TRACKS.acid.sections.length - 1);
    expect(trackSectionAt('noir', 0).bar).toBe(1);
    expect(trackSectionAt('noir', 7.9).bar).toBe(2);
    expect(trackSectionAt('noir', 0).bars).toBe(32);
    expect(trackSectionAt('techno', Number.NaN).index).toBe(0);
    for (let b = 0; b < 128; b += 3.5) expect(trackSectionAt('synthwave', b).section).toBe(sectionAt(b));
  });

  test('rejects bad arguments', () => {
    expect(() => renderTrackLayers('nope' as TrackId, 120, SR)).toThrow();
    expect(() => renderTrackLayers('acid', 0, SR)).toThrow();
    expect(() => renderTrackLayers('acid', 120, 10)).toThrow();
  });
});

describe('rendered tracks', () => {
  test.each(TRACK_IDS.map((id) => [id]))('%s: length, finite, peak under -1 dBFS, beat stem quieter', (id) => {
    const { beat, rest } = layers(id);
    const n = Math.round((TRACKS[id].beats * 60 * SR) / BPM);
    for (const ch of [beat.left, beat.right, rest.left, rest.right]) expect(ch.length).toBe(n);
    let peakFull = 0;
    let peakBeat = 0;
    const fullL = new Float32Array(n);
    const fullR = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      fullL[i] = beat.left[i] + rest.left[i];
      fullR[i] = beat.right[i] + rest.right[i];
      const v = [beat.left[i], beat.right[i], rest.left[i], rest.right[i]];
      if (v.some((x) => !Number.isFinite(x))) throw new Error(`non-finite sample at ${i}`);
      peakFull = Math.max(peakFull, Math.abs(fullL[i]), Math.abs(fullR[i]));
      peakBeat = Math.max(peakBeat, Math.abs(beat.left[i]), Math.abs(beat.right[i]));
    }
    expect(peakFull).toBeLessThanOrEqual(PEAK_CEILING + 1e-4);
    expect(peakBeat).toBeLessThanOrEqual(PEAK_CEILING + 1e-4);
    expect(peakFull).toBeGreaterThan(0.3);
    expect(rms(beat.left, beat.right)).toBeLessThan(rms(fullL, fullR));
    expect(rms(beat.left, beat.right)).toBeGreaterThan(0.01);
  });

  test('loudness is matched across tracks within 1.5 dB', () => {
    const louds = TRACK_IDS.map((id) => {
      const { beat, rest } = layers(id);
      const l = beat.left.map((x, i) => x + rest.left[i]);
      const r = beat.right.map((x, i) => x + rest.right[i]);
      return 20 * Math.log10(measureLoudness(l, r, SR));
    });
    expect(Math.max(...louds) - Math.min(...louds)).toBeLessThan(1.5);
  });

  test('renderTrack full = beat + rest, and rendering is deterministic', () => {
    const full = renderTrack('acid', BPM, SR, 'full');
    const beatOnly = renderTrack('acid', BPM, SR, 'beat');
    const { beat, rest } = layers('acid');
    for (let i = 0; i < full.left.length; i += 97) {
      expect(full.left[i]).toBeCloseTo(beat.left[i] + rest.left[i], 6);
      expect(beatOnly.right[i]).toBe(beat.right[i]);
    }
    const again = renderTrackLayers('noir', BPM, SR);
    const first = layers('noir');
    expect(again.rest.left).toEqual(first.rest.left);
    expect(again.beat.right).toEqual(first.beat.right);
  });

  test('length follows the tempo', () => {
    const { beat } = renderTrackLayers('techno', 96, SR);
    expect(beat.left.length).toBe(Math.round((128 * 60 * SR) / 96));
  });
});

describe('smooth clock', () => {
  /** Raw audio time that advances in 10.67 ms steps (a 512-sample quantum at 48 kHz). */
  const steppy = (t: number): number => Math.floor(t / 0.01067) * 0.01067;

  test('is monotonic and smooth over a stepping raw clock', () => {
    const clock = createSmoothClock();
    let prev = -Infinity;
    let maxStepErr = 0;
    const frame = 1 / 60;
    for (let f = 0; f < 600; f++) {
      const perf = f * frame;
      const out = clock.sample(steppy(perf), perf);
      expect(out).toBeGreaterThanOrEqual(prev);
      if (f > 30) maxStepErr = Math.max(maxStepErr, Math.abs(out - prev - frame));
      prev = out;
    }
    // Raw deltas swing between 0 and 21 ms per frame; the smoothed ones stay within 2 ms of 16.7 ms.
    expect(maxStepErr).toBeLessThan(0.002);
  });

  test('converges to a raw clock that runs slow, and never goes backwards', () => {
    let s: SmoothClockState | null = null;
    let prev = -Infinity;
    for (let f = 0; f <= 300; f++) {
      const perf = f / 60;
      s = stepClock(s, 5 + perf * 0.99, perf);
      expect(s.out).toBeGreaterThanOrEqual(prev);
      prev = s.out;
    }
    expect(Math.abs((s as SmoothClockState).out - (5 + 5 * 0.99))).toBeLessThan(0.01);
  });

  test('snaps on a big jump ahead, holds still on a jump back', () => {
    const clock = createSmoothClock();
    clock.sample(1, 0);
    expect(clock.sample(1.0167, 1 / 60)).toBeCloseTo(1.0167, 3);
    expect(clock.sample(3, 2 / 60)).toBe(3);
    const held = clock.sample(2, 3 / 60);
    expect(held).toBeGreaterThanOrEqual(3);
    clock.reset();
    expect(clock.sample(0.5, 10)).toBe(0.5);
  });

  test('caps extrapolation when the raw time stalls', () => {
    const clock = createSmoothClock();
    clock.sample(1, 0);
    let out = 0;
    for (let f = 1; f <= 120; f++) out = clock.sample(1, f / 60);
    // Raw stuck at 1 s: at most maxHold (0.1) of extrapolation plus half a snap (0.04).
    expect(out).toBeLessThan(1.15);
    expect(out).toBeGreaterThan(1.05);
  });
});

describe('lru cache', () => {
  test('evicts least recently used by count and bytes', () => {
    const c = createLru<string, number>(3, 95);
    c.set('a', 1, 10);
    c.set('b', 2, 10);
    c.set('c', 3, 10);
    expect(c.get('a')).toBe(1);
    c.set('d', 4, 10);
    expect(c.keys()).toEqual(['c', 'a', 'd']);
    c.set('e', 5, 90);
    expect(c.keys()).toEqual(['e']);
    expect(c.bytes).toBe(90);
    c.set('f', 6, 500);
    expect(c.keys()).toEqual(['f']);
    c.clear();
    expect(c.size).toBe(0);
  });
});

describe('render client (main-thread fallback)', () => {
  const make = () => {
    let renders = 0;
    const client = createRenderClient<TrackLayers>({
      convert: (l) => {
        renders++;
        return l;
      },
      sizeOf: (l) => l.beat.left.length * 16,
      spawnWorker: null,
    });
    return { client, count: () => renders };
  };

  test('renders, caches and shares identical requests', async () => {
    const { client, count } = make();
    expect(client.usingWorker()).toBe(false);
    const job = { track: 'acid' as const, bpm: 200, sampleRate: 8000 };
    const [a, b] = await Promise.all([client.request(job), client.request(job)]);
    expect(a).toBe(b);
    expect(count()).toBe(1);
    expect(client.peek(job)).toBe(a);
    expect(await client.request(job)).toBe(a);
    expect(count()).toBe(1);
    expect(client.busy()).toBe(false);
  });

  test('only the newest waiting request survives', async () => {
    const { client, count } = make();
    const first = client.request({ track: 'acid', bpm: 210, sampleRate: 8000 });
    const stale = client.request({ track: 'noir', bpm: 210, sampleRate: 8000 });
    const newest = client.request({ track: 'techno', bpm: 210, sampleRate: 8000 });
    expect(client.busy()).toBe(true);
    await expect(stale).rejects.toBeInstanceOf(SupersededError);
    await first;
    const won = await newest;
    expect(won.beat.left.length).toBe(Math.round((128 * 60 * 8000) / 210));
    expect(count()).toBe(2);
  });

  test('passes render errors through', async () => {
    const { client } = make();
    await expect(client.request({ track: 'acid', bpm: 1000, sampleRate: 8000 })).rejects.toThrow(/BPM/);
  });
});
