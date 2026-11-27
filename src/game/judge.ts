// Hit judgement for level mode: timing windows, late misses, score with a combo multiplier and the
// final grade. Pure and immutable: every step returns a new state. Times are music seconds.

export type Judgement = 'perfect' | 'good' | 'miss';
export type Grade = 'S' | 'A' | 'B' | 'C' | 'D';

/** Half widths of the timing windows, seconds. */
export const PERFECT_WINDOW = 0.05;
export const GOOD_WINDOW = 0.11;
/** A tap this close to an open note, but outside the good window, spends that note as a miss. */
export const MISS_WINDOW = 0.18;

export const POINTS: Readonly<Record<Judgement, number>> = { perfect: 300, good: 100, miss: 0 };
/** Combo lengths at which the multiplier steps up (x2, x3, x4). */
export const COMBO_STEPS: readonly number[] = [10, 20, 40];

/** Lowest accuracy for each grade, best first; anything below the last is D. */
export const GRADE_THRESHOLDS: readonly (readonly [Grade, number])[] = [
  ['S', 0.95],
  ['A', 0.85],
  ['B', 0.7],
  ['C', 0.5],
];

export interface Counts {
  readonly perfect: number;
  readonly good: number;
  readonly miss: number;
}

export interface JudgeState {
  /** One mark per note; null while the note is still open. */
  readonly marks: readonly (Judgement | null)[];
  /** Every note before this index is judged. */
  readonly cursor: number;
  readonly score: number;
  readonly combo: number;
  readonly maxCombo: number;
  readonly counts: Counts;
  /** Taps that were nowhere near an open note. They break the combo but spend no note. */
  readonly stray: number;
}

export interface HitResult {
  readonly state: JudgeState;
  /** What the tap scored; null for a stray tap. */
  readonly judgement: Judgement | null;
  /** Index of the note the tap spent, or -1. */
  readonly note: number;
  /** Tap time minus note time, seconds (negative = early). 0 for a stray tap. */
  readonly offset: number;
}

export function createJudge(noteCount: number): JudgeState {
  return {
    marks: Array.from({ length: Math.max(0, Math.floor(noteCount)) }, () => null),
    cursor: 0,
    score: 0,
    combo: 0,
    maxCombo: 0,
    counts: { perfect: 0, good: 0, miss: 0 },
    stray: 0,
  };
}

/** Judgement for a tap `offset` seconds away from its note. */
export function judgeOffset(offset: number): Judgement {
  const d = Math.abs(offset);
  if (!(d <= GOOD_WINDOW)) return 'miss';
  return d <= PERFECT_WINDOW ? 'perfect' : 'good';
}

/** Combo multiplier tier: 0 below the first step, up to COMBO_STEPS.length. */
export function comboTier(combo: number): number {
  return COMBO_STEPS.filter((s) => combo >= s).length;
}

export const multiplierFor = (combo: number): number => 1 + comboTier(combo);

/** First open note at or after `from`. */
const nextOpen = (marks: readonly (Judgement | null)[], from: number): number => {
  let i = from;
  while (i < marks.length && marks[i] !== null) i++;
  return i;
};

/** Marks note `i` and updates score, combo and counts. */
function mark(s: JudgeState, i: number, j: Judgement): JudgeState {
  const marks = s.marks.map((m, k) => (k === i ? j : m));
  const combo = j === 'miss' ? 0 : s.combo + 1;
  return {
    ...s,
    marks,
    cursor: nextOpen(marks, s.cursor),
    combo,
    maxCombo: Math.max(s.maxCombo, combo),
    score: s.score + POINTS[j] * multiplierFor(combo),
    counts: { ...s.counts, [j]: s.counts[j] + 1 },
  };
}

/** Open note nearest to `t` within `window`, or -1. Earlier note wins a tie. */
function nearestOpen(s: JudgeState, times: readonly number[], t: number, window: number): number {
  let best = -1;
  for (let i = s.cursor; i < s.marks.length && times[i] <= t + window; i++) {
    if (s.marks[i] !== null) continue;
    const d = Math.abs(times[i] - t);
    if (d <= window && (best < 0 || d < Math.abs(times[best] - t))) best = i;
  }
  return best;
}

/**
 * One tap at music time `t`. It spends at most one note: the nearest open note inside the good
 * window, else the nearest inside the miss window (as a miss). Otherwise it is a stray tap.
 */
export function hit(s: JudgeState, times: readonly number[], t: number): HitResult {
  if (!Number.isFinite(t)) return { state: s, judgement: null, note: -1, offset: 0 };
  const good = nearestOpen(s, times, t, GOOD_WINDOW);
  const i = good >= 0 ? good : nearestOpen(s, times, t, MISS_WINDOW);
  if (i < 0) return { state: { ...s, combo: 0, stray: s.stray + 1 }, judgement: null, note: -1, offset: 0 };
  const offset = t - times[i];
  const judgement = judgeOffset(offset);
  return { state: mark(s, i, judgement), judgement, note: i, offset };
}

/** Marks every open note whose good window closed before `t` as missed. */
export function expire(s: JudgeState, times: readonly number[], t: number): { state: JudgeState; missed: readonly number[] } {
  const missed: number[] = [];
  let state = s;
  for (let i = s.cursor; i < s.marks.length && times[i] + GOOD_WINDOW < t; i++) {
    if (state.marks[i] !== null) continue;
    state = mark(state, i, 'miss');
    missed.push(i);
  }
  return { state, missed };
}

/** Closes the run: every note still open counts as missed. */
export function finish(s: JudgeState): JudgeState {
  return expire(s, s.marks.map(() => Number.NEGATIVE_INFINITY), 0).state;
}

/** Share of the judged notes that landed, perfect = 1, good = 0.5. 1 before any note is judged. */
export function accuracy(c: Counts): number {
  const judged = c.perfect + c.good + c.miss;
  return judged > 0 ? (c.perfect + 0.5 * c.good) / judged : 1;
}

export function gradeFor(acc: number): Grade {
  const found = GRADE_THRESHOLDS.find(([, min]) => acc >= min);
  return found ? found[0] : 'D';
}
