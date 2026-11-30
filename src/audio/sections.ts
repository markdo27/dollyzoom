// Looking up where a beat falls in a song made of sections (the built-in tracks and Strudel songs).
import type { TrackSection } from './track-types';

export interface SectionPosition {
  readonly section: TrackSection;
  readonly index: number;
  /** Bar inside the whole song, 1-based. */
  readonly bar: number;
  readonly bars: number;
}

/** Section under `beat` (wrapped into the song of `beats` beats), its index, and the bar in the song. */
export function sectionAt(sections: readonly TrackSection[], beats: number, beat: number): SectionPosition {
  if (sections.length === 0) throw new Error('A song needs at least one section.');
  const len = beats > 0 ? beats : 1;
  const b = Number.isFinite(beat) ? ((beat % len) + len) % len : 0;
  const found = sections.findIndex((s) => b >= s.start && b < s.end);
  const index = found < 0 ? 0 : found;
  return { section: sections[index], index, bar: Math.floor(b / 4) + 1, bars: Math.ceil(len / 4) };
}
