// The story mode: a 64-beat loop in four acts that moves the camera between the whole set and the
// dancer, and decides how far behind the follower dances. Pure numbers; src/main.ts turns them into
// framing, lens range and roll.
//
// Unlike the swing mode, the story never cuts on the beat: each act is one continuous shot that keeps
// the dancer framed, the lens travels one slow curve over the whole loop, the palette only changes on
// an act start, and the lens punch lands once a bar.
import { punchAt } from './lens-fx';

export const ACT_BEATS = 16;
export const STORY_BEATS = ACT_BEATS * 4;
/** Beats the follower trails the dancer outside the story, and at its closest inside it. */
export const FOLLOW_LAG = 2;
/** How far back the follower starts and ends the story, beats. */
const FAR_LAG = 10;
/** In the duet the two dance one beat apart: a canon, each beat still landing together. */
const DUET_LAG = 1;
/** Beats either side of an act change over which the camera moves in or out. */
const CUT_BEATS = 2;

export interface StoryState {
  /** 0..3. */
  readonly act: number;
  /** 0 = the whole set, 1 = close on the dancer. */
  readonly close: number;
  /** 0..1: the frame widens to hold both figures and the camera starts to roll. */
  readonly duet: number;
  /** Beats the follower dances behind the dancer. */
  readonly lag: number;
  /** Lens mix, 0 = flat, 1 = wide: one slow curve over the loop, continuous across acts. */
  readonly mix: number;
  /** The duet's 360 orbit: 0..1 of a full turn round the pair (0 outside it). */
  readonly orbit: number;
  /** 0..1: how far the camera rig has tucked in around the pair for the orbit. */
  readonly orbitIn: number;
}

/** Lens mix at each act start (and the loop end): flat open, wide, tight on the dancer, wide duet, flat. */
const MIX_KEYS = [0, 1, 0.25, 0.9, 0] as const;
/** The punch is this share of its normal size inside the story. */
const STORY_PUNCH = 0.6;
const BAR_BEATS = 4;
/** The orbit turns over most of the duet act, and the rig tucks in over the beats either side. */
const ORBIT_FROM = ACT_BEATS * 2;
const ORBIT_BEATS = 14;
const ORBIT_TUCK = 2;

/** Act titles, Vietnamese, shown over the picture. */
export const ACT_TITLES = ['Alone at night', 'Someone follows', 'The duet', 'Into the night'] as const;

const smooth = (t: number): number => {
  const k = Math.min(1, Math.max(0, t));
  return k * k * (3 - 2 * k);
};
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
/** 0 before `from`, 1 after `to`, eased in between. */
const ramp = (b: number, from: number, to: number): number => smooth((b - from) / (to - from));

/** Where the story is at a beat position; it loops every STORY_BEATS. */
export function storyAt(beats: number): StoryState {
  const b = Number.isFinite(beats) ? ((beats % STORY_BEATS) + STORY_BEATS) % STORY_BEATS : 0;
  const [two, three, four] = [ACT_BEATS, ACT_BEATS * 2, ACT_BEATS * 3];
  const close = ramp(b, two - CUT_BEATS, two + CUT_BEATS) * (1 - ramp(b, four - CUT_BEATS, four + CUT_BEATS));
  const duet = ramp(b, three - CUT_BEATS, three + CUT_BEATS) * (1 - ramp(b, four - 2 * CUT_BEATS, four));
  // The follower spends act two catching up and act four being left behind.
  const lag =
    b < three ? lerp(FAR_LAG, DUET_LAG, ramp(b, two, three)) : lerp(DUET_LAG, FAR_LAG, ramp(b, four, STORY_BEATS));
  const act = Math.min(3, Math.floor(b / ACT_BEATS));
  const mix = lerp(MIX_KEYS[act], MIX_KEYS[act + 1], smooth((b - act * ACT_BEATS) / ACT_BEATS));
  const orbitEnd = ORBIT_FROM + ORBIT_BEATS;
  const orbit = b >= ORBIT_FROM && b <= orbitEnd ? smooth((b - ORBIT_FROM) / ORBIT_BEATS) : 0;
  const orbitIn = ramp(b, ORBIT_FROM - ORBIT_TUCK, ORBIT_FROM) * (1 - ramp(b, orbitEnd, orbitEnd + ORBIT_TUCK));
  return { act, close, duet, lag, mix, orbit, orbitIn };
}

/** Palette cycle length inside the story: rounded up to whole acts so a change never lands mid-shot. */
export function storyPaletteEvery(everyBeats: number): number {
  if (!(everyBeats > 0)) return 0;
  return ACT_BEATS * Math.max(1, Math.ceil(everyBeats / ACT_BEATS));
}

/** Lens punch inside the story: only on each bar's downbeat, and softer. 1 = no punch. */
export function storyPunchAt(beats: number, amount: number): number {
  if (!Number.isFinite(beats) || Math.floor(beats) % BAR_BEATS !== 0) return 1;
  return punchAt(beats, amount * STORY_PUNCH);
}
