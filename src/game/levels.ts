// The playable levels, as data: the look and song of each level plus its chart and pass mark.
// Charts come from per-section rules keyed by the track's own section names (src/audio/*.ts).
import { TRACKS, type Stems, type TrackId } from '../audio/tracks';
import type { DanceStyle } from '../dance';
import { NOIR_INDEX, PALETTES } from '../palette';
import { applyPreset } from '../post-settings';
import type { SceneId } from '../scenes/ids';
import type { DancerId } from '../scenes/person';
import type { Settings } from '../settings';
import { buildChart, type Note, type SectionRule } from './chart';

export interface LevelDef {
  readonly id: string;
  /** Vietnamese name and one-line blurb for the level list. */
  readonly name: string;
  readonly blurb: string;
  /** Vietnamese difficulty label. */
  readonly difficulty: string;
  readonly scene: SceneId;
  readonly track: TrackId;
  readonly stems: Stems;
  readonly bpm: number;
  readonly dancer: DancerId;
  readonly danceStyle: DanceStyle;
  /** Index into PALETTES. */
  readonly palette: number;
  /** Optional post preset id from POST_PRESETS. */
  readonly post?: string;
  readonly signs: readonly string[];
  /** Zoom punch on every beat with no combo; the combo adds to it. */
  readonly punch: number;
  /** Beats of count-in at the top of the song, shown on screen; no notes there. */
  readonly countIn: number;
  /** The level ends at this beat. */
  readonly length: number;
  readonly chart: readonly Note[];
  /** Lowest accuracy (0..1) that passes the level. */
  readonly pass: number;
}

const COUNT_IN = 4;
const SONG_BEATS = 128;
/** The last bar is the song's tail; the chart stops before it. */
const CHART_END = 124;
const NOIR_RED_INDEX = PALETTES.findIndex((p) => p.id === 'noir-red');

const chartFor = (track: TrackId, rules: Record<string, SectionRule>, fallback: SectionRule): readonly Note[] =>
  buildChart({ sections: TRACKS[track].sections, rules, fallback, from: COUNT_IN, to: CHART_END });

/** Level 1: every 2nd beat in the calm sections, every beat from the build-up on. */
const EASY_RULES: Record<string, SectionRule> = {
  Intro: { every: 2 },
  Verse: { every: 2 },
  'Build-up': { every: 1 },
  Drop: { every: 1 },
  Breakdown: { every: 2 },
  'Finale & Outro': { every: 1 },
};

/** Level 2: every beat in the acid sections with off-beats on top, sparser in the intro and break. */
const HARD_RULES: Record<string, SectionRule> = {
  Intro: { every: 2 },
  'Acid Rise': { every: 1, offEvery: 4, offFrom: 3 },
  Drop: { every: 1, offEvery: 2, offFrom: 1 },
  Break: { every: 2 },
  'Drop 2': { every: 1, offEvery: 2, offFrom: 1 },
  Outro: { every: 2 },
};

/** Level 3: steady beats with sparse off-beats in the themes, half time in the intro and break. */
const MARKET_RULES: Record<string, SectionRule> = {
  Intro: { every: 2 },
  Verse: { every: 1 },
  Theme: { every: 1, offEvery: 4, offFrom: 1 },
  Break: { every: 2 },
  'Theme II': { every: 1, offEvery: 4, offFrom: 3 },
  Outro: { every: 2 },
};

export const LEVELS: readonly LevelDef[] = [
  {
    id: 'pho-dem',
    name: 'Night Street',
    blurb: 'Slow synthwave on a noir street. Hit the beat, doubles in the quiet bars.',
    difficulty: 'Easy',
    scene: 'street',
    track: 'synthwave',
    stems: 'full',
    bpm: TRACKS.synthwave.suggestedBpm,
    dancer: 'classic',
    danceStyle: 'cool',
    palette: NOIR_INDEX,
    post: 'silver',
    signs: ['PHỐ ĐÊM', 'PHỞ 24H', 'NHẢY ĐI', 'MỞ CỬA'],
    punch: 0.1,
    countIn: COUNT_IN,
    length: SONG_BEATS,
    chart: chartFor('synthwave', EASY_RULES, { every: 2 }),
    pass: 0.6,
  },
  {
    id: 'cho-dem',
    name: 'Night Market',
    blurb: 'Noir trip-hop in a rainy Saigon night market. Off-beats all through, hold the streak to the end.',
    difficulty: 'Medium',
    scene: 'market',
    track: 'noir',
    stems: 'full',
    bpm: TRACKS.noir.suggestedBpm,
    dancer: 'diva',
    danceStyle: 'chill',
    palette: NOIR_INDEX,
    post: 'old-reel',
    signs: ['CHỢ ĐÊM', 'PHỞ 24H', 'KARAOKE', 'NHÀ NGHỈ'],
    punch: 0.11,
    countIn: COUNT_IN,
    length: SONG_BEATS,
    chart: chartFor('noir', MARKET_RULES, { every: 1 }),
    pass: 0.7,
  },
  {
    id: 'hem-acid',
    name: 'Acid Alley',
    blurb: 'Relentless 303 acid in a red alley. Off-beats between the beats.',
    difficulty: 'Hard',
    // Changing this one field (e.g. to a newer scene id) is all it takes to move the level.
    scene: 'alley',
    track: 'acid',
    stems: 'full',
    bpm: TRACKS.acid.suggestedBpm,
    dancer: 'street',
    danceStyle: 'street',
    palette: NOIR_RED_INDEX,
    post: 'default',
    signs: ['HẺM ACID', 'TB-303', 'CLUB ACID', 'BAR'],
    punch: 0.12,
    countIn: COUNT_IN,
    length: SONG_BEATS,
    chart: chartFor('acid', HARD_RULES, { every: 1 }),
    pass: 0.7,
  },
];

export const LEVEL_IDS: readonly string[] = LEVELS.map((l) => l.id);

export const levelById = (id: string): LevelDef | undefined => LEVELS.find((l) => l.id === id);

/** Settings a level plays with. Everything else (camera, aspect, sync, quality) stays the user's. */
export function levelPatch(l: LevelDef): Partial<Settings> {
  return {
    scene: l.scene,
    track: l.track,
    stems: l.stems,
    bpm: l.bpm,
    dancer: l.dancer,
    danceStyle: l.danceStyle,
    palette: l.palette,
    paletteEvery: 0,
    motion: 'swing',
    punch: l.punch,
    signs: l.signs,
    ...(l.post ? { post: applyPreset(l.post) } : {}),
  };
}
