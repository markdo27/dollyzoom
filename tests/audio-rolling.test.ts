import { describe, expect, it } from 'vitest';
import { rollingKickShot, tomShot } from '../src/audio/rolling';
import { bassBar, bleepCutoff, BLEEP_CELL, kickAt, ROLLING_SECTIONS, SWING, swungBeat } from '../src/audio/track-rolling';
import { TRACK_IDS, TRACKS } from '../src/audio/tracks';

const SR = 22050;

const peak = (s: Float32Array, from = 0, to = s.length): number => {
  let p = 0;
  for (let i = from; i < to; i++) p = Math.max(p, Math.abs(s[i]));
  return p;
};

describe('rolling techno registration', () => {
  it('is listed with an English name and a peak-time tempo', () => {
    expect(TRACK_IDS).toContain('rolling');
    const info = TRACKS.rolling;
    expect(info.name).toBe('Rolling Techno');
    expect(info.suggestedBpm).toBeGreaterThanOrEqual(134);
    expect(info.suggestedBpm).toBeLessThanOrEqual(140);
    expect(info.sections).toBe(ROLLING_SECTIONS);
  });

  it('has a breakdown and a drop', () => {
    const names = ROLLING_SECTIONS.map((s) => s.name);
    expect(names).toContain('Breakdown');
    expect(names).toContain('Drop');
    expect(names.indexOf('Drop')).toBe(names.indexOf('Breakdown') + 1);
  });
});

describe('rolling techno arrangement', () => {
  it('drops the kick through the breakdown and on phrase fills only', () => {
    for (let b = 64; b < 80; b++) expect(kickAt(b)).toBe(false);
    expect(kickAt(31)).toBe(false); // last beat of bar 7
    expect(kickAt(63)).toBe(false); // last beat of bar 15, into the breakdown
    expect(kickAt(32)).toBe(true);
    expect(kickAt(80)).toBe(true); // the drop lands on the kick
  });

  it('swings only the off 16ths', () => {
    expect(swungBeat(0)).toBe(0);
    expect(swungBeat(2)).toBe(0.5);
    expect(swungBeat(1)).toBeCloseTo((1 + SWING) / 4, 10);
  });

  it('keeps the bass off in the intro and the breakdown, rolling everywhere else in the body', () => {
    expect(bassBar(0)).toHaveLength(0);
    expect(bassBar(17)).toHaveLength(0);
    expect(bassBar(4).length).toBeGreaterThan(0);
    expect(bassBar(22).length).toBeGreaterThan(bassBar(4).length); // drop adds the ghost 16th
    expect(bassBar(4).every((h) => h.st % 4 !== 0)).toBe(true); // never on the kick
  });

  it('walks the bass up into each new 8-bar phrase', () => {
    const tail = bassBar(7).filter((h) => h.st >= 12);
    const pitches = tail.map((h) => h.pitch);
    expect(pitches.length).toBeGreaterThan(1);
    for (let i = 1; i < pitches.length; i++) expect(pitches[i]).toBeGreaterThan(pitches[i - 1]);
  });

  it('opens the bleep through the peak, sweeps up the breakdown and closes in the outro', () => {
    expect(bleepCutoff(63)).toBeGreaterThan(bleepCutoff(33) * 3);
    expect(bleepCutoff(79)).toBeGreaterThan(bleepCutoff(65) * 5);
    expect(bleepCutoff(127)).toBeLessThan(bleepCutoff(112) / 4);
    expect(BLEEP_CELL.length % 4).not.toBe(0); // the cell rolls against the bar
  });
});

describe('rolling techno voices', () => {
  it('the kick hits hard and then gets out of the way', () => {
    const k = rollingKickShot(SR, 1);
    expect(peak(k, 0, Math.round(0.01 * SR))).toBeGreaterThan(0.5);
    expect(peak(k, k.length - 16)).toBeLessThan(0.02);
    expect(k.every(Number.isFinite)).toBe(true);
  });

  it('the tom decays to silence', () => {
    const t = tomShot(SR, 140, 0.08, 2);
    expect(peak(t)).toBeGreaterThan(0.2);
    expect(peak(t, t.length - 16)).toBeLessThan(0.02);
  });
});
