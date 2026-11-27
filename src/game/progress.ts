// Level progress kept in localStorage: which levels are cleared and the best run of each.
// Whatever is read back is sanitised; unknown levels, bad numbers and bad grades are dropped.
import { GRADE_THRESHOLDS, type Grade } from './judge';

export const GAME_KEY = 'dollyzoom.game.v1';
const MAX_SCORE = 10_000_000;
const MAX_COMBO = 10_000;
const GRADES: readonly Grade[] = [...GRADE_THRESHOLDS.map(([g]) => g), 'D'];

export interface BestRun {
  readonly score: number;
  readonly grade: Grade;
  readonly accuracy: number;
  readonly maxCombo: number;
}

export interface Progress {
  /** Ids of the levels passed at least once, in level order. */
  readonly cleared: readonly string[];
  readonly best: Readonly<Record<string, BestRun>>;
}

export interface RunResult extends BestRun {
  readonly passed: boolean;
}

export const EMPTY_PROGRESS: Progress = { cleared: [], best: {} };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const finiteIn = (v: unknown, lo: number, hi: number): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;

function sanitizeBest(raw: unknown): BestRun | null {
  if (!isObj(raw)) return null;
  const { score, grade, accuracy, maxCombo } = raw;
  if (!finiteIn(score, 0, MAX_SCORE) || !finiteIn(accuracy, 0, 1) || !GRADES.includes(grade as Grade)) return null;
  return {
    score: Math.round(score),
    grade: grade as Grade,
    accuracy: Math.round(accuracy * 1000) / 1000,
    maxCombo: finiteIn(maxCombo, 0, MAX_COMBO) ? Math.round(maxCombo) : 0,
  };
}

/** Accepts anything (parsed JSON, null, garbage) and keeps only entries for `levelIds`. */
export function sanitizeProgress(raw: unknown, levelIds: readonly string[]): Progress {
  const r = isObj(raw) ? raw : {};
  const cleared = Array.isArray(r.cleared) ? r.cleared : [];
  const best = isObj(r.best) ? r.best : {};
  const bestEntries = levelIds
    .map((id) => [id, Object.prototype.hasOwnProperty.call(best, id) ? sanitizeBest(best[id]) : null] as const)
    .filter((e): e is readonly [string, BestRun] => e[1] !== null);
  return {
    cleared: levelIds.filter((id) => cleared.includes(id)),
    best: Object.fromEntries(bestEntries),
  };
}

export function loadProgress(storage: Pick<Storage, 'getItem'> | null, levelIds: readonly string[]): Progress {
  if (!storage) return EMPTY_PROGRESS;
  try {
    const text = storage.getItem(GAME_KEY);
    return text ? sanitizeProgress(JSON.parse(text), levelIds) : EMPTY_PROGRESS;
  } catch {
    return EMPTY_PROGRESS;
  }
}

export function saveProgress(storage: Pick<Storage, 'setItem'> | null, p: Progress): void {
  if (!storage) return;
  try {
    storage.setItem(GAME_KEY, JSON.stringify(p));
  } catch (err) {
    // Private mode or full storage: the game still runs, progress just won't persist.
    console.warn('Could not save game progress', err);
  }
}

/** The first level is always open; each next one opens once the one before it is cleared. */
export function isUnlocked(p: Progress, levelIds: readonly string[], id: string): boolean {
  const i = levelIds.indexOf(id);
  return i === 0 || (i > 0 && p.cleared.includes(levelIds[i - 1]));
}

/** Folds a finished run into the progress: a higher score replaces the best, a pass clears the level. */
export function recordResult(p: Progress, levelIds: readonly string[], id: string, run: RunResult): Progress {
  if (!levelIds.includes(id)) return p;
  const old = p.best[id];
  const { passed: _passed, ...entry } = run;
  const clean = sanitizeBest(entry);
  const best = clean && (!old || clean.score > old.score) ? { ...p.best, [id]: clean } : p.best;
  const cleared = run.passed ? levelIds.filter((l) => l === id || p.cleared.includes(l)) : p.cleared;
  return { cleared, best };
}
