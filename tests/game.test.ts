import { afterEach, describe, expect, test, vi } from 'vitest';
import { createMusicEngine, type FileSong } from '../src/audio/engine';
import { TRACKS } from '../src/audio/tracks';
import { buildChart, noteTimes, type ChartSpec } from '../src/game/chart';
import {
  GOOD_WINDOW,
  MISS_WINDOW,
  PERFECT_WINDOW,
  POINTS,
  accuracy,
  comboTier,
  createJudge,
  expire,
  finish,
  gradeFor,
  hit,
  judgeOffset,
  multiplierFor,
  type JudgeState,
} from '../src/game/judge';
import { LEVELS, LEVEL_IDS, levelPatch } from '../src/game/levels';
import { GAME_KEY, EMPTY_PROGRESS, isUnlocked, loadProgress, recordResult, sanitizeProgress } from '../src/game/progress';
import { DEFAULT_SETTINGS, sanitize } from '../src/settings';

const SECTIONS = [
  { start: 0, end: 8, name: 'Intro' },
  { start: 8, end: 16, name: 'Drop' },
];
const spec = (over: Partial<ChartSpec> = {}): ChartSpec => ({
  sections: SECTIONS,
  rules: { Intro: { every: 2 }, Drop: { every: 1, offEvery: 2, offFrom: 1 } },
  fallback: { every: 0 },
  from: 0,
  to: 16,
  ...over,
});

describe('chart generation', () => {
  test('every 2nd beat in one section, every beat plus off-beats in the other', () => {
    const chart = buildChart(spec());
    expect(chart.filter((n) => n.beat < 8).map((n) => n.beat)).toEqual([0, 2, 4, 6]);
    const drop = chart.filter((n) => n.beat >= 8);
    expect(drop.filter((n) => n.kind === 'beat').map((n) => n.beat)).toEqual([8, 9, 10, 11, 12, 13, 14, 15]);
    expect(drop.filter((n) => n.kind === 'off').map((n) => n.beat)).toEqual([9.5, 11.5, 13.5, 15.5]);
  });
  test('notes are sorted, indexed in order and never doubled', () => {
    const chart = buildChart(spec({ rules: { Intro: { every: 1, offEvery: 1 }, Drop: { every: 0.5 } } }));
    chart.forEach((n, i) => {
      expect(n.index).toBe(i);
      if (i > 0) expect(n.beat).toBeGreaterThan(chart[i - 1].beat);
    });
    // Drop every half beat lands on x.0 and x.5; the x.0 ones are on-beat notes.
    expect(chart.find((n) => n.beat === 8)?.kind).toBe('beat');
  });
  test('count-in and tail are left empty, unknown sections use the fallback', () => {
    const chart = buildChart(spec({ from: 4, to: 12, rules: {}, fallback: { every: 4 } }));
    expect(chart.map((n) => n.beat)).toEqual([4, 8]);
  });
  test('a zero or broken rule gives no notes', () => {
    expect(buildChart(spec({ rules: {}, fallback: { every: 0 } }))).toEqual([]);
    expect(buildChart(spec({ rules: {}, fallback: { every: Number.NaN } }))).toEqual([]);
  });
  test('note times scale with tempo', () => {
    const chart = buildChart(spec({ to: 4 }));
    expect(noteTimes(chart, 120)).toEqual([0, 1]);
    expect(noteTimes(chart, 60)).toEqual([0, 2]);
  });
});

describe('levels', () => {
  test('each level is valid against its own track and settings', () => {
    for (const l of LEVELS) {
      const s = sanitize({ ...DEFAULT_SETTINGS, ...levelPatch(l) });
      expect(s.scene).toBe(l.scene);
      expect(s.track).toBe(l.track);
      expect(s.palette).toBe(l.palette);
      expect(s.bpm).toBe(l.bpm);
      expect(s.signs).toEqual(l.signs);
      expect(l.chart.length).toBeGreaterThan(40);
      expect(l.chart[0].beat).toBeGreaterThanOrEqual(l.countIn);
      expect(l.chart[l.chart.length - 1].beat).toBeLessThan(Math.min(l.length, TRACKS[l.track].beats));
    }
  });
  test('levels get harder in order: level 1 on-beat only, then more notes and more off-beats', () => {
    const [one, two, three] = LEVELS;
    const offs = (l: typeof one) => l.chart.filter((n) => n.kind === 'off').length;
    expect(LEVELS.map((l) => l.difficulty)).toEqual(['Easy', 'Medium', 'Hard']);
    expect(one.chart.every((n) => n.kind === 'beat')).toBe(true);
    expect(offs(two)).toBeGreaterThan(0);
    expect(offs(three)).toBeGreaterThan(offs(two));
    expect(two.chart.length).toBeGreaterThan(one.chart.length);
    expect(three.chart.length).toBeGreaterThan(two.chart.length);
    expect(two.scene).toBe('market');
    expect(one.palette).toBe(3);
    expect(three.palette).toBe(4);
  });
  test('the drop gets every beat, the intro every 2nd beat', () => {
    const drop = TRACKS.synthwave.sections.find((s) => s.name === 'Drop');
    const one = LEVELS[0].chart.map((n) => n.beat);
    expect(drop).toBeDefined();
    for (let b = drop!.start; b < drop!.end; b++) expect(one).toContain(b);
    expect(one.filter((b) => b < 16)).toEqual([4, 6, 8, 10, 12, 14]);
  });
  test('the closest two notes never share a good window', () => {
    for (const l of LEVELS) {
      const t = noteTimes(l.chart, l.bpm);
      const gap = Math.min(...t.slice(1).map((v, i) => v - t[i]));
      expect(gap).toBeGreaterThan(2 * GOOD_WINDOW);
    }
  });
});

describe('judgement windows', () => {
  test('perfect, good and miss by offset, early or late', () => {
    expect(judgeOffset(0)).toBe('perfect');
    expect(judgeOffset(PERFECT_WINDOW)).toBe('perfect');
    expect(judgeOffset(-PERFECT_WINDOW)).toBe('perfect');
    expect(judgeOffset(0.051)).toBe('good');
    expect(judgeOffset(-0.1)).toBe('good');
    expect(judgeOffset(GOOD_WINDOW)).toBe('good');
    expect(judgeOffset(0.111)).toBe('miss');
    expect(judgeOffset(Number.NaN)).toBe('miss');
  });
  test('a tap scores the note it lands near', () => {
    const times = [1, 2, 3];
    const r = hit(createJudge(3), times, 2.03);
    expect(r.judgement).toBe('perfect');
    expect(r.note).toBe(1);
    expect(r.offset).toBeCloseTo(0.03);
    expect(r.state.marks).toEqual([null, 'perfect', null]);
    expect(r.state.score).toBe(POINTS.perfect);
  });
  test('a tap between the good and miss window spends the note as a miss', () => {
    const r = hit(createJudge(1), [1], 1 + (GOOD_WINDOW + MISS_WINDOW) / 2);
    expect(r.judgement).toBe('miss');
    expect(r.state.counts.miss).toBe(1);
    expect(r.state.marks[0]).toBe('miss');
  });
  test('a tap far from any note is stray: no note spent, combo broken', () => {
    let s: JudgeState = hit(createJudge(2), [1, 2], 1).state;
    expect(s.combo).toBe(1);
    const r = hit(s, [1, 2], 1.5);
    s = r.state;
    expect(r.judgement).toBeNull();
    expect(s.combo).toBe(0);
    expect(s.stray).toBe(1);
    expect(s.marks).toEqual(['perfect', null]);
  });
  test('a good-window note wins over a nearer note only reachable in the miss window', () => {
    // Note 0 is 0.15 s away (miss window only), note 1 is 0.1 s away (good).
    const r = hit(createJudge(2), [1, 1.25], 1.15);
    expect(r.note).toBe(1);
    expect(r.judgement).toBe('good');
  });
});

describe('late misses and one tap per note', () => {
  test('a note whose window passed unhit is a miss', () => {
    const s = createJudge(3);
    const early = expire(s, [1, 2, 3], 1 + GOOD_WINDOW - 0.001);
    expect(early.missed).toEqual([]);
    const late = expire(s, [1, 2, 3], 2.2);
    expect(late.missed).toEqual([0, 1]);
    expect(late.state.counts.miss).toBe(2);
    expect(late.state.cursor).toBe(2);
    // A judged note does not expire again.
    expect(expire(late.state, [1, 2, 3], 2.5).missed).toEqual([]);
  });
  test('one tap never spends two notes, and a spent note cannot be hit again', () => {
    const times = [1, 1.25];
    const first = hit(createJudge(2), times, 1.12);
    expect(first.state.marks.filter((m) => m !== null)).toHaveLength(1);
    const again = hit(first.state, times, 1.12);
    expect(again.note).not.toBe(first.note);
    const s = hit(createJudge(1), [1], 1).state;
    const twice = hit(s, [1], 1);
    expect(twice.judgement).toBeNull();
    expect(twice.state.counts.perfect).toBe(1);
  });
  test('finish marks every open note missed', () => {
    const s = finish(hit(createJudge(3), [1, 2, 3], 1).state);
    expect(s.marks).toEqual(['perfect', 'miss', 'miss']);
    expect(s.counts).toEqual({ perfect: 1, good: 0, miss: 2 });
  });
  test('the judge never changes the state it was given', () => {
    const s = createJudge(2);
    hit(s, [1, 2], 1);
    expire(s, [1, 2], 5);
    expect(s.marks).toEqual([null, null]);
    expect(s.score).toBe(0);
  });
});

describe('combo and score', () => {
  const times = Array.from({ length: 30 }, (_, i) => i + 1);
  test('combo grows on hits and resets on a miss, max combo remembers', () => {
    let s = createJudge(times.length);
    for (let i = 0; i < 12; i++) s = hit(s, times, times[i]).state;
    expect(s.combo).toBe(12);
    s = expire(s, times, times[12] + 0.2).state;
    expect(s.combo).toBe(0);
    expect(s.maxCombo).toBe(12);
    s = hit(s, times, times[13] + 0.08).state;
    expect(s.combo).toBe(1);
    expect(s.counts).toEqual({ perfect: 12, good: 1, miss: 1 });
  });
  test('the multiplier steps up with the combo', () => {
    expect([0, 9, 10, 19, 20, 39, 40, 500].map(multiplierFor)).toEqual([1, 1, 2, 2, 3, 3, 4, 4]);
    expect(comboTier(25)).toBe(2);
    let s = createJudge(times.length);
    for (let i = 0; i < 10; i++) s = hit(s, times, times[i]).state;
    // Nine notes at x1, the tenth already at x2.
    expect(s.score).toBe(9 * POINTS.perfect + 2 * POINTS.perfect);
  });
  test('accuracy counts good as half and is 1 before any note', () => {
    expect(accuracy({ perfect: 0, good: 0, miss: 0 })).toBe(1);
    expect(accuracy({ perfect: 2, good: 2, miss: 0 })).toBe(0.75);
    expect(accuracy({ perfect: 1, good: 0, miss: 3 })).toBe(0.25);
  });
});

describe('grades', () => {
  test('thresholds', () => {
    expect(gradeFor(1)).toBe('S');
    expect(gradeFor(0.95)).toBe('S');
    expect(gradeFor(0.949)).toBe('A');
    expect(gradeFor(0.85)).toBe('A');
    expect(gradeFor(0.7)).toBe('B');
    expect(gradeFor(0.5)).toBe('C');
    expect(gradeFor(0.49)).toBe('D');
    expect(gradeFor(Number.NaN)).toBe('D');
  });
});

describe('progress storage', () => {
  const ids = LEVEL_IDS;
  const run = { score: 1000, grade: 'B' as const, accuracy: 0.72, maxCombo: 20, passed: true };

  test('garbage loads as empty progress', () => {
    for (const raw of [null, 7, 'x', [], { cleared: 'all', best: [] }]) expect(sanitizeProgress(raw, ids)).toEqual(EMPTY_PROGRESS);
    const store = (text: string | null) => ({ getItem: (k: string) => (k === GAME_KEY ? text : null) });
    expect(loadProgress(store('{not json'), ids)).toEqual(EMPTY_PROGRESS);
    expect(loadProgress(store(null), ids)).toEqual(EMPTY_PROGRESS);
    expect(loadProgress(null, ids)).toEqual(EMPTY_PROGRESS);
  });
  test('unknown levels and bad entries are dropped', () => {
    const p = sanitizeProgress(
      {
        cleared: ['nope', ids[0], 5],
        best: {
          [ids[0]]: { score: 1234.4, grade: 'A', accuracy: 0.9, maxCombo: 40 },
          [ids[1]]: { score: -5, grade: 'A', accuracy: 0.9 },
          other: { score: 10, grade: 'S', accuracy: 1 },
          __proto__: { score: 10, grade: 'S', accuracy: 1 },
        },
      },
      ids,
    );
    expect(p.cleared).toEqual([ids[0]]);
    expect(Object.keys(p.best)).toEqual([ids[0]]);
    expect(p.best[ids[0]]).toEqual({ score: 1234, grade: 'A', accuracy: 0.9, maxCombo: 40 });
    expect(sanitizeProgress({ best: { [ids[0]]: { score: 5, grade: 'Z', accuracy: 0.5 } } }, ids).best).toEqual({});
    expect(sanitizeProgress({ best: { [ids[0]]: { score: 5, grade: 'C', accuracy: 2 } } }, ids).best).toEqual({});
  });
  test('level 2 unlocks only after level 1 is cleared', () => {
    expect(isUnlocked(EMPTY_PROGRESS, ids, ids[0])).toBe(true);
    expect(isUnlocked(EMPTY_PROGRESS, ids, ids[1])).toBe(false);
    expect(isUnlocked(EMPTY_PROGRESS, ids, 'missing')).toBe(false);
    const failed = recordResult(EMPTY_PROGRESS, ids, ids[0], { ...run, passed: false });
    expect(isUnlocked(failed, ids, ids[1])).toBe(false);
    expect(failed.best[ids[0]].score).toBe(1000);
    const passed = recordResult(failed, ids, ids[0], run);
    expect(isUnlocked(passed, ids, ids[1])).toBe(true);
  });
  test('only a higher score replaces the best run; a later fail keeps the clear', () => {
    const p1 = recordResult(EMPTY_PROGRESS, ids, ids[0], run);
    const p2 = recordResult(p1, ids, ids[0], { ...run, score: 500, grade: 'D', passed: false });
    expect(p2.best[ids[0]].score).toBe(1000);
    expect(p2.cleared).toEqual([ids[0]]);
    const p3 = recordResult(p2, ids, ids[0], { ...run, score: 2000, grade: 'A' });
    expect(p3.best[ids[0]]).toEqual({ score: 2000, grade: 'A', accuracy: 0.72, maxCombo: 20 });
    expect(p1.best[ids[0]].score).toBe(1000);
    expect(recordResult(p3, ids, 'ghost', run)).toBe(p3);
  });
  test('saved progress reads back the same', () => {
    const p = recordResult(EMPTY_PROGRESS, ids, ids[0], run);
    expect(sanitizeProgress(JSON.parse(JSON.stringify(p)), ids)).toEqual(p);
  });
});

describe('count-in', () => {
  test('counts 4, 3, 2, 1 down to the first note, then says go', async () => {
    const { countInText } = await import('../src/game/hud');
    expect([-0.2, 0, 0.9, 1, 2.5, 3.99, 4, 4.8, 5].map((b) => countInText(b, 4))).toEqual([
      'Ready', '4', '4', '3', '2', '1', 'Go!', '', '',
    ]);
  });
});

describe('results pass meter', () => {
  test('shows how far past the mark a pass went', async () => {
    const { passMeter } = await import('../src/game/results');
    expect(passMeter(0.724, 0.6, true)).toMatchObject({ accuracy: 72, passMark: 60, gap: 12, text: 'Needed 60% to pass, you beat it by 12%.' });
    expect(passMeter(0.6, 0.6, true)).toMatchObject({ accuracy: 60, gap: 0, text: 'Needed 60% to pass, you hit it exactly.' });
  });

  test('a fail never reads as reaching the mark, and always misses by at least 1%', async () => {
    const { passMeter } = await import('../src/game/results');
    expect(passMeter(0.5996, 0.6, false)).toMatchObject({ accuracy: 59, gap: 1, text: 'Needed 60% to pass, 1% short.' });
    expect(passMeter(0.41, 0.7, false)).toMatchObject({ accuracy: 41, gap: 29 });
    expect(passMeter(0, 0.6, false)).toMatchObject({ accuracy: 0, gap: 60 });
  });
});

describe('debug hook', () => {
  test('only in dev builds or with ?qa in the URL', async () => {
    const { wantsDebugHook } = await import('../src/game/game');
    expect(wantsDebugHook(true, '')).toBe(true);
    expect(wantsDebugHook(false, '')).toBe(false);
    expect(wantsDebugHook(false, '?qa=1')).toBe(true);
    expect(wantsDebugHook(false, '?x=2&qa')).toBe(true);
    expect(wantsDebugHook(false, '?quality=high')).toBe(false);
  });
});

/** Just enough Web Audio for the song file path of the music engine. */
function fakeAudio() {
  const ctx = { time: 0, sources: [] as { stopped: boolean }[] };
  const param = (value: number) => {
    const p = {
      value,
      ramps: [] as number[],
      cancelScheduledValues: () => p,
      setValueAtTime: (v: number) => {
        p.value = v;
        return p;
      },
      linearRampToValueAtTime: (v: number) => {
        p.ramps.push(v);
        return p;
      },
      setTargetAtTime: (v: number) => {
        p.value = v;
        return p;
      },
    };
    return p;
  };
  const node = () => ({ connect: () => undefined, disconnect: () => undefined });
  class FakeContext {
    state = 'running';
    sampleRate = 48000;
    outputLatency = 0;
    baseLatency = 0;
    get currentTime(): number {
      return ctx.time;
    }
    resume = async (): Promise<void> => undefined;
    createGain = () => ({ ...node(), gain: param(1) });
    createMediaStreamDestination = () => ({ ...node(), stream: {} });
    createBufferSource = () => {
      const src = { ...node(), buffer: null, loop: false, onended: null, stopped: false, start: () => undefined, stop: () => (src.stopped = true) };
      ctx.sources.push(src);
      return src;
    };
  }
  vi.stubGlobal('AudioContext', FakeContext);
  return ctx;
}

describe('music engine: song file snapshot and fade-out', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const savedFile = (offset: number) => ({ buffer: { duration: 30 }, offset }) as unknown as FileSong;

  test('a restored song file is the file again, with its beat offset, and plays', async () => {
    fakeAudio();
    const m = createMusicEngine();
    expect(m.fileSnapshot()).toBeNull();
    m.restoreFile(savedFile(0.42));
    expect(m.kind()).toBe('file');
    expect(m.beatOffset()).toBe(0.42);
    expect(m.isPlaying()).toBe(false);
    await m.play(0.42);
    expect(m.isPlaying()).toBe(true);
    const again = createMusicEngine();
    again.restoreFile(m.fileSnapshot() as FileSong);
    expect(again.beatOffset()).toBe(0.42);
  });

  test('fadeOut ramps to silence, then stops and puts the volume back', async () => {
    const audio = fakeAudio();
    vi.useFakeTimers();
    const m = createMusicEngine();
    m.restoreFile(savedFile(0));
    await m.play(0);
    m.fadeOut(1.2);
    expect(m.isFading()).toBe(true);
    expect(m.isPlaying()).toBe(true);
    vi.advanceTimersByTime(1100);
    expect(m.isPlaying()).toBe(true);
    vi.advanceTimersByTime(200);
    expect(m.isFading()).toBe(false);
    expect(m.isPlaying()).toBe(false);
    expect(audio.sources.every((s) => s.stopped)).toBe(true);
  });

  test('play during a fade cancels it: the song keeps going at full volume', async () => {
    fakeAudio();
    vi.useFakeTimers();
    const m = createMusicEngine();
    m.restoreFile(savedFile(0));
    await m.play(0);
    m.fadeOut(1.2);
    await m.play(0);
    expect(m.isFading()).toBe(false);
    vi.advanceTimersByTime(2000);
    expect(m.isPlaying()).toBe(true);
  });

  test('fadeOut with nothing playing does nothing', () => {
    fakeAudio();
    const m = createMusicEngine();
    m.fadeOut(1.2);
    expect(m.isFading()).toBe(false);
  });
});
