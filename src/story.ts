// The story mode: a 64-beat loop in four acts that moves the camera between the whole set and the
// dancer, and decides how far behind the follower dances. Pure numbers; src/main.ts turns them into
// framing, lens range and roll.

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
}

/** Act titles, Vietnamese, shown over the picture. */
export const ACT_TITLES = ['Một mình giữa đêm', 'Có ai nhảy theo sau', 'Nhảy đôi', 'Tan vào đêm'] as const;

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
  return { act: Math.min(3, Math.floor(b / ACT_BEATS)), close, duet, lag };
}
