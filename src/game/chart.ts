// Level charts: which beats the player must hit, generated from simple per-section rules instead
// of hand-listing every note. Pure numbers, no three.js or DOM.

/** `beat` notes fall on the beat; `off` notes sit halfway between two beats (x.5) and are harder. */
export type NoteKind = 'beat' | 'off';

export interface Note {
  /** Position in the chart, 0-based; notes are sorted by beat. */
  readonly index: number;
  readonly beat: number;
  readonly kind: NoteKind;
}

/** A named stretch of the song, [start, end) in beats. Same shape as a track section. */
export interface SectionSpan {
  readonly start: number;
  readonly end: number;
  readonly name: string;
}

export interface SectionRule {
  /** Beats between on-beat notes, counted from the section start; 0 leaves the section empty. */
  readonly every: number;
  /** Beats between off-beat notes; 0 or missing means none. */
  readonly offEvery?: number;
  /** Beat inside the section after which the first off-beat note falls (at +0.5). Default 0. */
  readonly offFrom?: number;
}

export interface ChartSpec {
  readonly sections: readonly SectionSpan[];
  /** Rule per section name; sections without one use `fallback`. */
  readonly rules: Readonly<Record<string, SectionRule>>;
  readonly fallback: SectionRule;
  /** No notes before this beat (the count-in). */
  readonly from: number;
  /** No notes at or after this beat. */
  readonly to: number;
}

/** Beats start + phase, start + phase + every, ... below `end`. */
function steps(start: number, end: number, every: number, phase = 0): number[] {
  if (!(every > 0) || !Number.isFinite(every)) return [];
  const count = Math.max(0, Math.ceil((end - start - phase) / every));
  return Array.from({ length: count }, (_, k) => start + phase + k * every);
}

function sectionNotes(s: SectionSpan, rule: SectionRule): { beat: number; kind: NoteKind }[] {
  const on = steps(s.start, s.end, rule.every).map((beat) => ({ beat, kind: 'beat' as const }));
  const off = steps(s.start, s.end - 0.5, rule.offEvery ?? 0, rule.offFrom ?? 0).map((b) => ({
    beat: b + 0.5,
    kind: 'off' as const,
  }));
  return [...on, ...off];
}

/** Builds the sorted chart. Two rules landing on the same beat give one note (the on-beat one). */
export function buildChart(spec: ChartSpec): readonly Note[] {
  const raw = spec.sections.flatMap((s) => sectionNotes(s, spec.rules[s.name] ?? spec.fallback));
  const inRange = raw.filter((n) => n.beat >= spec.from && n.beat < spec.to);
  const sorted = [...inRange].sort((a, b) => a.beat - b.beat || (a.kind === 'beat' ? -1 : 1));
  const unique = sorted.filter((n, i) => i === 0 || n.beat !== sorted[i - 1].beat);
  return unique.map((n, index) => ({ index, beat: n.beat, kind: n.kind }));
}

/** Seconds from beat 0 to each note at `bpm`. */
export function noteTimes(chart: readonly Note[], bpm: number): readonly number[] {
  const spb = 60 / bpm;
  return chart.map((n) => n.beat * spb);
}
