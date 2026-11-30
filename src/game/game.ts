// Level mode: the player taps along with the song while the dancer performs. This module owns the
// game flow (menu, count-in, play, results, quit) and talks to the app only through `GameHost`, so
// main.ts stays a thin host. Settings a level changes are applied without saving and put back on quit.
import type { FileSong } from '../audio/engine';
import type { Settings } from '../settings';
import { beatLength } from '../timeline';
import { noteTimes } from './chart';
import { createHud } from './hud';
import { accuracy, comboTier, createJudge, expire, finish, gradeFor, hit, multiplierFor, type JudgeState } from './judge';
import { LEVELS, LEVEL_IDS, levelById, levelPatch, type LevelDef } from './levels';
import { renderMenu } from './menu';
import { isUnlocked, loadProgress, recordResult, saveProgress, type Progress, type RunResult } from './progress';
import { createResults } from './results';

export interface SongSnapshot {
  readonly choice: 'none' | 'synth' | 'file' | 'strudel' | 'mic';
  readonly playing: boolean;
  /** The user's own song (or the rendered Strudel loop), decoded, when `choice` is 'file' or 'strudel'. */
  readonly file: FileSong | null;
  /** The song line shown in the Nhạc tab. */
  readonly text: string;
}

export interface GameHost {
  readonly viewport: HTMLElement;
  /** Taps anywhere on it count as hits while a level runs. */
  readonly stage: HTMLElement;
  /** Locked (inert) while a level runs. */
  readonly panel: HTMLElement;
  /** Other controls locked with the panel (the transport bar under the picture). */
  readonly locked?: readonly HTMLElement[];
  /** Where the level list goes. */
  readonly menu: HTMLElement;
  readonly storage: Storage | null;
  readonly settings: () => Settings;
  /** Applies a patch for the level only: never saved. */
  readonly apply: (patch: Partial<Settings>) => void;
  /** Puts the user's own settings back (and saves them, as before the level). */
  readonly restore: (s: Settings) => void;
  /** Beats the picture shows right now, read fresh from the music clock (sync offset included). */
  readonly clock: () => number;
  readonly song: () => SongSnapshot;
  /** Loads the level's song and plays it from beat 0; skips playing once `stillWanted` turns false. */
  readonly startSong: (stillWanted: () => boolean) => Promise<void>;
  readonly restoreSong: (s: SongSnapshot) => Promise<void>;
  /** Fades the level's song out under the results card. */
  readonly fadeSong: () => void;
  /** True while any music is sounding (a fade counts until it ends). */
  readonly songPlaying: () => boolean;
  /** False while something else (a recording) owns the clock. */
  readonly canStart: () => boolean;
  readonly status: (text: string, isError?: boolean) => void;
}

export interface Game {
  /** True from "Bắt đầu" until the player leaves the level. */
  active(): boolean;
  /** Call once per rendered frame with the frame's beat clock. */
  frame(beats: number): void;
  /** Returns true when the game took the key (the app's own shortcuts must then skip it). */
  handleKey(e: KeyboardEvent): boolean;
}

type Phase = 'idle' | 'loading' | 'playing' | 'results';

interface Run {
  readonly level: LevelDef;
  readonly spb: number;
  readonly times: readonly number[];
  readonly judge: JudgeState;
  readonly tier: number;
  readonly basePost: Settings['post'];
}

const HIT_KEYS: readonly string[] = ['Space', 'KeyF', 'KeyJ'];
/** Input events reach us a little after the press; at most this much is taken back, seconds. */
const MAX_INPUT_LAG = 0.1;
/** Taps earlier than this many beats before the first note are ignored (no stray penalty). */
const EARLY_IGNORE = 0.5;
/** Extra zoom punch per combo tier. */
const COMBO_PUNCH = 0.06;
const MISS_FLASH_MS = 200;
const MISS_FLICKER = 2;
const MISS_EXPOSURE = 0.35;

/** The read-only `window.__dzGame` hook is for dev builds and QA runs (`?qa` in the URL) only. */
export function wantsDebugHook(dev: boolean, search: string): boolean {
  return dev || new URLSearchParams(search).has('qa');
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

function newRun(level: LevelDef, s: Settings): Run {
  const spb = beatLength(s.bpm);
  return { level, spb, times: noteTimes(level.chart, s.bpm), judge: createJudge(level.chart.length), tier: 0, basePost: s.post };
}

function runResult(j: JudgeState, level: LevelDef): RunResult {
  const acc = accuracy(j.counts);
  return { score: j.score, grade: gradeFor(acc), accuracy: acc, maxCombo: j.maxCombo, passed: acc >= level.pass };
}

export function createGame(host: GameHost): Game {
  let progress: Progress = loadProgress(host.storage, LEVEL_IDS);
  let phase: Phase = 'idle';
  let run: Run | null = null;
  let current: LevelDef | null = null;
  let session: { settings: Settings; song: SongSnapshot } | null = null;
  let lastResult: RunResult | null = null;
  let gen = 0;
  let flashTimer: ReturnType<typeof setTimeout> | null = null;

  const hud = createHud(host.viewport, () => void quit());
  const results = createResults({
    retry: () => current && void start(current.id),
    next: () => {
      const next = current ? LEVELS[LEVEL_IDS.indexOf(current.id) + 1] : undefined;
      if (next) void start(next.id);
    },
    quit: () => void quit(),
  });
  const showMenu = (): void => renderMenu(host.menu, LEVELS, progress, (id) => void start(id));

  const lock = (on: boolean): void => {
    for (const el of [host.panel, ...(host.locked ?? [])]) {
      el.inert = on;
      el.classList.toggle('dz-locked', on);
    }
    if (on && document.activeElement instanceof HTMLElement) document.activeElement.blur();
  };

  const clearFlash = (): void => {
    if (flashTimer) clearTimeout(flashTimer);
    flashTimer = null;
  };

  /** A miss: the picture flickers dark for a moment, through the film flicker and exposure knobs. */
  function onMiss(r: Run): void {
    hud.missFlash();
    clearFlash();
    const base = r.basePost;
    host.apply({ post: { ...base, flicker: MISS_FLICKER, exposure: clamp(base.exposure - MISS_EXPOSURE, -1, 1) } });
    flashTimer = setTimeout(() => {
      flashTimer = null;
      if (run?.basePost === base) host.apply({ post: base });
    }, MISS_FLASH_MS);
  }

  /** The combo drives the zoom punch: each multiplier step hits the beat harder. */
  function syncCombo(r: Run): Run {
    const tier = comboTier(r.judge.combo);
    if (tier === r.tier) return r;
    host.apply({ punch: r.level.punch + COMBO_PUNCH * tier });
    return { ...r, tier };
  }

  function input(stamp: number): void {
    if (phase !== 'playing' || !run) return;
    const b = host.clock();
    if (b < run.level.countIn - EARLY_IGNORE) return;
    const lag = clamp((performance.now() - stamp) / 1000, 0, MAX_INPUT_LAG);
    const r = hit(run.judge, run.times, b * run.spb - lag);
    const before = run;
    run = syncCombo({ ...run, judge: r.state });
    if (!r.judgement) return;
    hud.pop(r.judgement, r.offset * 1000);
    if (r.judgement === 'miss') onMiss(before);
  }

  function end(r: Run): void {
    const judge = finish(r.judge);
    const result = runResult(judge, r.level);
    const before = progress;
    progress = recordResult(progress, LEVEL_IDS, r.level.id, result);
    saveProgress(host.storage, progress);
    showMenu();
    const next = LEVELS[LEVEL_IDS.indexOf(r.level.id) + 1];
    const nextOpen = next !== undefined && isUnlocked(progress, LEVEL_IDS, next.id);
    run = { ...r, judge };
    lastResult = result;
    phase = 'results';
    clearFlash();
    host.apply({ post: r.basePost });
    host.fadeSong();
    results.show({
      levelName: r.level.name,
      grade: result.grade,
      score: result.score,
      accuracy: result.accuracy,
      maxCombo: result.maxCombo,
      counts: judge.counts,
      passed: result.passed,
      passMark: r.level.pass,
      newBest: progress.best[r.level.id] !== before.best[r.level.id],
      unlocked: nextOpen && !isUnlocked(before, LEVEL_IDS, next.id) ? next.name : null,
      next: nextOpen ? next.name : null,
    });
    host.status(result.passed ? `Cleared ${r.level.name}!` : `${r.level.name} not cleared.`);
  }

  async function start(id: string): Promise<void> {
    const level = levelById(id);
    if (!level || !isUnlocked(progress, LEVEL_IDS, id)) return;
    if (!session && !host.canStart()) {
      host.status('Recording in progress, play once it finishes.', true);
      return;
    }
    if (!session) session = { settings: host.settings(), song: host.song() };
    const token = ++gen;
    clearFlash();
    results.hide();
    run = null;
    current = level;
    phase = 'loading';
    lock(true);
    host.apply(levelPatch(level));
    hud.show(level.name);
    hud.setLoading('Building the music...');
    try {
      await host.startSong(() => token === gen);
    } catch (err) {
      if (token !== gen) return;
      host.status(err instanceof Error ? err.message : 'Could not play the level music.', true);
      await quit();
      return;
    }
    if (token !== gen) return;
    run = newRun(level, host.settings());
    phase = 'playing';
    host.status(`Playing ${level.name}: press Space, F, J or tap the picture on the beat.`);
  }

  async function quit(): Promise<void> {
    if (!session) return;
    const back = session;
    session = null;
    gen++;
    phase = 'idle';
    run = null;
    current = null;
    clearFlash();
    results.hide();
    hud.hide();
    lock(false);
    host.restore(back.settings);
    try {
      await host.restoreSong(back.song);
    } catch (err) {
      host.status(err instanceof Error ? err.message : 'Could not restart the music.', true);
    }
  }

  function frame(beats: number): void {
    if (phase !== 'playing' || !run) return;
    const ex = expire(run.judge, run.times, beats * run.spb);
    if (ex.missed.length > 0) {
      const before = run;
      run = syncCombo({ ...run, judge: ex.state });
      hud.pop('miss', null);
      onMiss(before);
    }
    const r = run;
    hud.update({
      beat: beats,
      countIn: r.level.countIn,
      length: r.level.length,
      notes: r.level.chart,
      marks: r.judge.marks,
      score: r.judge.score,
      combo: r.judge.combo,
      multiplier: multiplierFor(r.judge.combo),
      accuracy: accuracy(r.judge.counts),
    });
    if (beats >= r.level.length) end(r);
  }

  function handleKey(e: KeyboardEvent): boolean {
    if (phase === 'idle') return false;
    if (e.code === 'Escape') {
      e.preventDefault();
      void quit();
      return true;
    }
    // On the results card the focused button keeps Space and Enter.
    if (phase === 'results') return true;
    if (HIT_KEYS.includes(e.code)) {
      e.preventDefault();
      if (!e.repeat) input(e.timeStamp);
    }
    return true;
  }

  host.stage.addEventListener('pointerdown', (e) => {
    if (phase !== 'playing') return;
    if (e.target instanceof Element && e.target.closest('button')) return;
    if (e.button > 0) return;
    e.preventDefault();
    input(e.timeStamp);
  });

  showMenu();

  // Read-only view for QA scripts and the console; not in production unless the URL asks for it.
  if (wantsDebugHook(import.meta.env.DEV, location.search)) exposeDebugHook();

  function exposeDebugHook(): void {
    (window as unknown as { __dzGame?: unknown }).__dzGame = {
      clock: () => host.clock(),
      state: () => ({
        phase,
        level: current?.id ?? null,
        bpm: host.settings().bpm,
        countIn: current?.countIn ?? null,
        length: current?.length ?? null,
        notes: current?.chart.map((n) => n.beat) ?? [],
        kinds: current?.chart.map((n) => n.kind) ?? [],
        marks: run?.judge.marks ?? [],
        counts: run?.judge.counts ?? null,
        score: run?.judge.score ?? 0,
        combo: run?.judge.combo ?? 0,
        maxCombo: run?.judge.maxCombo ?? 0,
        stray: run?.judge.stray ?? 0,
        result: lastResult,
        progress,
        music: host.songPlaying(),
      }),
    };
  }

  return { active: () => phase !== 'idle', frame, handleKey };
}
