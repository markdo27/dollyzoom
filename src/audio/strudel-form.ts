// The song form of a Strudel pattern. Code that declares its sections on one line,
//   const form = { intro: 16, build: 8, main: 16, break: 16, build2: 8, main2: 16, outro: 16 }
// renders as that whole song (sum of the bars) and shows them in the song bar. Code without a form
// renders the classic STRUDEL_BARS loop. Plain JavaScript, so the same code runs on strudel.cc.
import { STRUDEL_BARS } from './strudel-loop';
import type { TrackSection } from './track-types';

/** Longest song the browser renders; 160 bars is five minutes at 128 BPM. */
export const STRUDEL_MAX_BARS = 160;
/** Longest single section, and the most sections a form may have. */
const MAX_SECTION_BARS = 64;
const MAX_SECTIONS = 24;

const FORM_LINE = /^[ \t]*const[ \t]+form[ \t]*=[ \t]*\{([^}\n]*)\}/m;
const ENTRY = /^([A-Za-z_$][\w$]*)[ \t]*:[ \t]*(\d+)$/;

export interface StrudelForm {
  /** Names and lengths in one string; equal keys mean the same song layout. */
  readonly key: string;
  readonly bars: number;
  /** Sections in beats (one bar = four beats), back to back from beat 0. */
  readonly sections: readonly TrackSection[];
}

/** "build2" reads as "Build 2", "main" as "Main". */
export function sectionLabel(name: string): string {
  const spaced = name.replace(/_/g, ' ').replace(/([A-Za-z])(\d+)$/, '$1 $2');
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function build(entries: readonly (readonly [string, number])[]): StrudelForm {
  let at = 0;
  const sections = entries.map(([name, bars]) => {
    const start = at * 4;
    at += bars;
    return { name: sectionLabel(name), start, end: at * 4 };
  });
  return { key: entries.map(([n, b]) => `${n}:${b}`).join(' '), bars: at, sections };
}

/**
 * The form declared in `code`, or null when it declares none. Throws a readable error when the
 * form line is there but wrong, so a typo does not quietly fall back to a 32-bar loop.
 */
export function parseForm(code: string): StrudelForm | null {
  const line = FORM_LINE.exec(code);
  if (!line) return null;
  const parts = line[1].split(',').map((p) => p.trim()).filter((p) => p !== '');
  if (parts.length === 0) throw new Error('The song form is empty; list sections like { intro: 16, main: 16 }.');
  if (parts.length > MAX_SECTIONS) throw new Error(`The song form has ${parts.length} sections; keep it to ${MAX_SECTIONS}.`);
  const entries = parts.map((p): [string, number] => {
    const m = ENTRY.exec(p);
    if (!m) throw new Error(`Song form: "${p}" should look like name: bars, for example main: 16.`);
    const bars = Number(m[2]);
    if (!(bars >= 1 && bars <= MAX_SECTION_BARS)) throw new Error(`Song form: ${m[1]} should be 1 to ${MAX_SECTION_BARS} bars.`);
    return [m[1], bars];
  });
  const form = build(entries);
  if (form.bars > STRUDEL_MAX_BARS) throw new Error(`The song form adds up to ${form.bars} bars; keep it to ${STRUDEL_MAX_BARS}.`);
  return form;
}

/** The form `code` renders: its own, or one STRUDEL_BARS loop. */
export function formOf(code: string): StrudelForm {
  return parseForm(code) ?? build([['loop', STRUDEL_BARS]]);
}
