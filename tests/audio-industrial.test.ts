import { describe, expect, it } from 'vitest';
import { kickShot } from '../src/audio/drums';
import { createBus } from '../src/audio/dsp';
import { anvilShot, GATE_OPEN, gatedSnareShot, KICK_CLIPPED, KICK_EBM, pulseStab } from '../src/audio/industrial';
import { ebmBassBar, EBM_SECTIONS } from '../src/audio/track-ebm';
import { alarmCutoff, ANVIL_EVERY, HAMMER_STEPS, INDUSTRIAL_SECTIONS } from '../src/audio/track-industrial';
import { TRACKS } from '../src/audio/tracks';

const SR = 22050;

const peak = (s: Float32Array, from = 0, to = s.length): number => {
  let p = 0;
  for (let i = from; i < to; i++) p = Math.max(p, Math.abs(s[i]));
  return p;
};
const rmsOf = (s: Float32Array, from = 0, to = s.length): number => {
  let e = 0;
  for (let i = from; i < to; i++) e += s[i] * s[i];
  return Math.sqrt(e / Math.max(1, to - from));
};

describe('industrial voices', () => {
  it('gated snare holds its room, then the gate cuts it dead', () => {
    const s = gatedSnareShot(SR, 1);
    const held = rmsOf(s, Math.round(0.1 * SR), Math.round(0.15 * SR));
    const early = rmsOf(s, Math.round(0.01 * SR), Math.round(0.03 * SR));
    expect(held).toBeGreaterThan(early * 0.25); // a natural snare would have decayed away
    expect(s.length / SR).toBeLessThan(GATE_OPEN + 0.03);
    expect(peak(s, s.length - 8)).toBeLessThan(0.02);
  });

  it('the clipped 1992 kick is denser (lower crest factor) than the 1988 one', () => {
    const crest = (s: Float32Array): number => peak(s) / rmsOf(s, 0, Math.round(0.15 * SR));
    expect(crest(kickShot(SR, KICK_CLIPPED, 1))).toBeLessThan(crest(kickShot(SR, KICK_EBM, 1)));
  });

  it('anvil rings with inharmonic partials and decays', () => {
    const s = anvilShot(SR, 600, 0.2);
    expect(peak(s, 0, 200)).toBeGreaterThan(0.2);
    expect(rmsOf(s, s.length - 400)).toBeLessThan(rmsOf(s, 0, 400) * 0.05);
  });

  it('pulse stab writes into its bus and its send, wrapping past the loop end', () => {
    const bus = createBus(SR);
    const send = new Float32Array(SR);
    pulseStab({ bus, send, sendAmt: 0.5 }, SR - 1000, SR, [52, 53], 0.2, 0.3, 2000, 0);
    expect(peak(bus.l, 0, 2000)).toBeGreaterThan(0.01); // the wrapped part
    expect(peak(send)).toBeGreaterThan(0.005);
    expect(peak(bus.l, 5000, SR - 1100)).toBe(0);
  });
});

describe('EBM 1988', () => {
  it('runs the sequenced bass on all 16 steps of a verse bar, with octave pops', () => {
    const bar = ebmBassBar(6);
    expect(bar.map((s) => s.step)).toEqual([...Array(16).keys()]);
    const root = bar[0].pitch;
    expect(bar.filter((s) => s.pitch === root + 12).length).toBe(4);
  });

  it('rests the bass in the intro start and the break, follows the D-D-Bb-C turn', () => {
    expect(ebmBassBar(0)).toHaveLength(0);
    expect(ebmBassBar(17)).toHaveLength(0);
    expect([4, 5, 6, 7].map((b) => ebmBassBar(b)[0].pitch)).toEqual([38, 38, 34, 36]);
  });

  it('has its sections registered with a late-80s tempo', () => {
    expect(TRACKS.ebm.sections).toBe(EBM_SECTIONS);
    expect(TRACKS.ebm.suggestedBpm).toBeGreaterThanOrEqual(115);
    expect(TRACKS.ebm.suggestedBpm).toBeLessThanOrEqual(128);
  });
});

describe('Industrial Berlin 1992', () => {
  it('rolls the anvil every three 16ths so its accent drifts across bars', () => {
    expect(ANVIL_EVERY).toBe(3);
    const firstIn = (bar: number): number => [...Array(16).keys()].find((st) => (bar * 16 + st) % ANVIL_EVERY === 0) ?? -1;
    expect(new Set([0, 1, 2].map(firstIn)).size).toBe(3);
  });

  it('spreads the hammer as 5 hits in 16 steps', () => {
    expect(HAMMER_STEPS).toHaveLength(5);
    expect(Math.max(...HAMMER_STEPS)).toBeLessThan(16);
  });

  it('opens the alarm filter through the build and closes it in the outro', () => {
    expect(alarmCutoff(47)).toBeGreaterThan(alarmCutoff(16) * 4);
    expect(alarmCutoff(127)).toBeLessThan(alarmCutoff(100) / 3);
  });

  it('has its sections registered with an early-90s tempo', () => {
    expect(TRACKS.industrial.sections).toBe(INDUSTRIAL_SECTIONS);
    expect(TRACKS.industrial.suggestedBpm).toBeGreaterThanOrEqual(132);
  });
});
