import { describe, expect, it } from 'vitest';
import { createLiveReact, followTempo, pullToKick, type LiveReading } from '../src/audio/live-react';
import { MIDI_TARGETS, knobPatch, padPatch, zoomFrame } from '../src/midi-map';
import { DEFAULT_SETTINGS, sanitize } from '../src/settings';
import { LOOKS, currentLook } from '../src/look-presets';
import { SCENE_IDS } from '../src/scenes/ids';

const bands = <T>(b: T, m: T, h: T) => ({ BASS: b, MID: m, HIGH: h });
const reading = (level: number, opts: { kick?: boolean; snare?: boolean; env?: number } = {}): LiveReading => ({
  level: bands(level, level, level),
  env: bands(opts.kick ? 1 : opts.env ?? 0, opts.snare ? 1 : 0, 0),
  onset: bands(!!opts.kick, !!opts.snare, false),
});

describe('live react (room mic to camera sample)', () => {
  it('a silent room is calm, no hits and no drop', () => {
    const live = createLiveReact();
    let s = live.step(reading(0), 0);
    for (let t = 1; t <= 60; t++) s = live.step(reading(0), t / 60);
    expect(s).toMatchObject({ kick: 0, snare: 0, drop: 0, sinceDrop: Infinity });
    expect(s.calm).toBeCloseTo(1);
  });

  it('kicks and snares come straight from the band envelopes, snares swap sides', () => {
    const live = createLiveReact();
    live.step(reading(0.4), 0);
    const kick = live.step(reading(0.4, { kick: true }), 0.016);
    expect(kick.kick).toBe(1);
    const a = live.step(reading(0.4, { snare: true }), 0.032);
    const b = live.step(reading(0.4, { snare: true }), 0.048);
    expect(a.snare).toBe(1);
    expect(a.snareSide).toBe(-b.snareSide);
  });

  it('a loud kick after a quiet stretch is a drop that rings out', () => {
    const live = createLiveReact();
    let t = 0;
    for (; t < 8; t += 1 / 60) live.step(reading(0.05), t);
    for (let i = 0; i < 30; i++, t += 1 / 60) live.step(reading(0.9), t);
    const hit = live.step(reading(0.9, { kick: true }), t);
    expect(hit.drop).toBeCloseTo(1);
    expect(hit.sinceDrop).toBe(0);
    const later = live.step(reading(0.9), t + 1);
    expect(later.drop).toBeLessThan(0.4);
    expect(later.calm).toBe(0);
  });

  it('a steady loud room does not keep dropping', () => {
    const live = createLiveReact();
    let drops = 0;
    for (let t = 0; t < 20; t += 1 / 60) {
      const kick = Math.round(t * 60) % 30 === 0;
      if (live.step(reading(0.8, { kick }), t).sinceDrop === 0) drops++;
    }
    expect(drops).toBe(0);
  });

  it('reset forgets the last drop', () => {
    const live = createLiveReact();
    let t = 0;
    for (; t < 8; t += 1 / 60) live.step(reading(0.05), t);
    for (let i = 0; i < 30; i++, t += 1 / 60) live.step(reading(0.9), t);
    live.step(reading(0.9, { kick: true }), t);
    live.reset();
    expect(live.step(reading(0), t + 0.1).sinceDrop).toBe(Infinity);
  });
});

describe('tempo from the room', () => {
  it('follows a heard tempo inside the range', () => {
    expect(followTempo(120, 128, 60, 180)).toBe(128);
  });
  it('ignores unknown or nearly equal tempos', () => {
    expect(followTempo(120, 0, 60, 180)).toBeNull();
    expect(followTempo(120, Number.NaN, 60, 180)).toBeNull();
    expect(followTempo(120, 121, 60, 180)).toBeNull();
  });
  it('folds double and half time back toward the current tempo', () => {
    expect(followTempo(124, 252, 60, 180)).toBe(126);
    expect(followTempo(124, 63, 60, 180)).toBe(126);
  });
  it('clamps to the range', () => {
    expect(followTempo(170, 200, 60, 180)).toBe(180);
  });
  it('kicks near a whole beat pull the clock in, off-beat kicks do not', () => {
    expect(pullToKick(3.9, false)).toBe(3.9);
    const pulled = pullToKick(3.9, true);
    expect(pulled).toBeGreaterThan(3.9);
    expect(pulled).toBeLessThan(4);
    expect(pullToKick(3.5, true)).toBe(3.5);
  });
});

describe('midi map', () => {
  const s = DEFAULT_SETTINGS;

  it('the zoom knob is neutral in the middle and spans the camera limits', () => {
    expect(zoomFrame(0.5)).toBe(1);
    expect(zoomFrame(0)).toBe(2.5);
    expect(zoomFrame(1)).toBe(0.4);
    expect(zoomFrame(0.75)).toBeLessThan(1);
    expect(zoomFrame(Number.NaN)).toBe(2.5);
  });

  it('the zoom knob only touches the scene on screen', () => {
    const p = knobPatch('zoom', 1, s);
    expect(p.cameras?.[s.scene].frame).toBe(0.4);
    const other = SCENE_IDS.find((id) => id !== s.scene)!;
    expect(p.cameras?.[other]).toEqual(s.cameras[other]);
  });

  it('effect knobs map into the post ranges and survive sanitize', () => {
    for (const target of MIDI_TARGETS) {
      for (const v of [0, 0.37, 1]) {
        const next = sanitize({ ...s, ...knobPatch(target, v, s) });
        expect(next).toMatchObject(knobPatch(target, v, s));
      }
    }
    expect(knobPatch('bloom', 1, s).post?.bloom).toBe(2);
    expect(knobPatch('ink', 0.5, s).post?.ink).toBe(0.5);
    expect(knobPatch('comic', 0.25, s).post?.comic).toBe(0.25);
  });

  it('the scene knob sweeps every scene end to end', () => {
    expect(knobPatch('scene', 0, { ...s, scene: SCENE_IDS[1] }).scene).toBe(SCENE_IDS[0]);
    expect(knobPatch('scene', 1, s).scene).toBe(SCENE_IDS[SCENE_IDS.length - 1]);
    expect(knobPatch('scene', 0, { ...s, scene: SCENE_IDS[0] })).toEqual({});
  });

  it('pad n picks look n, pads past the looks do nothing', () => {
    LOOKS.forEach((look, i) => {
      const next = sanitize({ ...s, ...padPatch(i, s) });
      expect(currentLook(next)).toBe(look.id);
    });
    expect(padPatch(99, s)).toEqual({});
  });
});
