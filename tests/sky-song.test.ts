import { describe, expect, it } from 'vitest';
import { SKY_FADE, skyGlowAt } from '../src/sky';
import { songProgress, songSegments } from '../src/song-bar';
import { TRACKS, TRACK_IDS } from '../src/audio/tracks';

describe('sky glow', () => {
  it('is full at the horizon and gone a fade above it', () => {
    expect(skyGlowAt(0)).toBe(1);
    expect(skyGlowAt(-0.5)).toBe(1);
    expect(skyGlowAt(SKY_FADE)).toBe(0);
    expect(skyGlowAt(SKY_FADE * 2)).toBe(0);
  });

  it('only ever falls going up', () => {
    let last = 1;
    for (let h = 0; h <= SKY_FADE; h += SKY_FADE / 50) {
      const g = skyGlowAt(h);
      expect(g).toBeLessThanOrEqual(last);
      last = g;
    }
  });

  it('gives no glow for a broken height', () => {
    expect(skyGlowAt(Number.NaN)).toBe(0);
    expect(skyGlowAt(Infinity)).toBe(0);
  });
});

describe('song strip', () => {
  it('covers every built-in song end to end with no gaps', () => {
    for (const id of TRACK_IDS) {
      const t = TRACKS[id];
      const segs = songSegments(t.sections, t.beats);
      expect(segs.length, id).toBe(t.sections.length);
      expect(segs[0].left, id).toBe(0);
      const end = segs.at(-1)!;
      expect(end.left + end.width, id).toBeCloseTo(1);
      for (let i = 1; i < segs.length; i++) expect(segs[i].left, id).toBeCloseTo(segs[i - 1].left + segs[i - 1].width);
    }
  });

  it('drops empty sections and an empty song', () => {
    expect(songSegments([{ name: 'A', start: 4, end: 4 }] as never, 16)).toEqual([]);
    expect(songSegments([{ name: 'A', start: 0, end: 4 }] as never, 0)).toEqual([]);
  });

  it('wraps the playhead round the loop', () => {
    expect(songProgress(0, 128)).toBe(0);
    expect(songProgress(64, 128)).toBe(0.5);
    expect(songProgress(128 + 32, 128)).toBe(0.25);
    expect(songProgress(-32, 128)).toBe(0.75);
    expect(songProgress(Number.NaN, 128)).toBe(0);
  });
});
