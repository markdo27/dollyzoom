import { describe, expect, it } from 'vitest';
import { STRUDEL_MAX_BARS, formOf, parseForm, sectionLabel } from '../src/audio/strudel-form';
import { STRUDEL_BARS } from '../src/audio/strudel-loop';
import { sectionAt } from '../src/audio/sections';

const SONG = `// comment
const form = { intro: 16, build: 8, main: 16, break: 16, build2: 8, main2: 16, outro: 16 }
stack(s("sbd*4"))`;

describe('strudel song form', () => {
  it('reads the sections and their bars in order', () => {
    const form = parseForm(SONG);
    expect(form).not.toBeNull();
    expect(form!.bars).toBe(96);
    expect(form!.sections.map((s) => s.name)).toEqual(['Intro', 'Build', 'Main', 'Break', 'Build 2', 'Main 2', 'Outro']);
    expect(form!.sections[0]).toEqual({ name: 'Intro', start: 0, end: 64 });
    expect(form!.sections[3]).toEqual({ name: 'Break', start: 160, end: 224 });
    expect(form!.sections.at(-1)!.end).toBe(96 * 4);
  });

  it('gives the same key to the same layout and a different one otherwise', () => {
    expect(parseForm(SONG)!.key).toBe(parseForm('const form = {intro:16,build:8,main:16,break:16,build2:8,main2:16,outro:16}')!.key);
    expect(parseForm(SONG)!.key).not.toBe(parseForm('const form = { intro: 8, main: 16 }')!.key);
  });

  it('falls back to one 32-bar loop when the code declares no form', () => {
    expect(parseForm('stack(s("sbd*4"))')).toBeNull();
    const form = formOf('stack(s("sbd*4"))');
    expect(form.bars).toBe(STRUDEL_BARS);
    expect(form.sections).toEqual([{ name: 'Loop', start: 0, end: STRUDEL_BARS * 4 }]);
  });

  it('ignores a form only mentioned inside a comment', () => {
    expect(parseForm('// const form is optional\nstack(s("sbd*4"))')).toBeNull();
  });

  it('rejects a broken form instead of quietly looping 32 bars', () => {
    expect(() => parseForm('const form = { }')).toThrow(/empty/);
    expect(() => parseForm('const form = { intro: x }')).toThrow(/name: bars/);
    expect(() => parseForm('const form = { intro: 0 }')).toThrow(/1 to 64/);
    expect(() => parseForm('const form = { intro: 65 }')).toThrow(/1 to 64/);
    expect(() => parseForm('const form = { a: 64, b: 64, c: 64 }')).toThrow(new RegExp(`${STRUDEL_MAX_BARS}`));
  });

  it('labels section names for the song bar', () => {
    expect(sectionLabel('main')).toBe('Main');
    expect(sectionLabel('build2')).toBe('Build 2');
    expect(sectionLabel('big_drop')).toBe('Big drop');
  });
});

describe('sectionAt', () => {
  const form = parseForm(SONG)!;
  const beats = form.bars * 4;

  it('finds the section and the bar under a beat', () => {
    expect(sectionAt(form.sections, beats, 0)).toMatchObject({ index: 0, bar: 1, bars: 96 });
    expect(sectionAt(form.sections, beats, 96)).toMatchObject({ index: 2, bar: 25 });
    expect(sectionAt(form.sections, beats, 160)).toMatchObject({ index: 3, bar: 41 });
    expect(sectionAt(form.sections, beats, beats - 0.01)).toMatchObject({ index: 6, bar: 96 });
  });

  it('wraps beats past the end and before the start into the song', () => {
    expect(sectionAt(form.sections, beats, beats + 96).index).toBe(2);
    expect(sectionAt(form.sections, beats, -1).index).toBe(6);
    expect(sectionAt(form.sections, beats, Number.NaN).index).toBe(0);
  });

  it('throws on a song with no sections', () => {
    expect(() => sectionAt([], 16, 0)).toThrow();
  });
});
