// Registry of the built-in songs. Every track is 128 beats on the app's beat grid, so the picture
// can switch songs (or full <-> beat stems) mid-play and stay on the same beat.
import { masterLayers, type StereoData, type TrackLayers } from './master';
import { SYNTHWAVE } from './synth';
import { ACID } from './track-acid';
import { EBM } from './track-ebm';
import { INDUSTRIAL } from './track-industrial';
import { NOIR } from './track-noir';
import { ROLLING } from './track-rolling';
import { TECHNO } from './track-techno';
import type { TrackModule, TrackSection } from './track-types';

export type { TrackSection } from './track-types';
export type { StereoData, TrackLayers } from './master';

export type TrackId = 'synthwave' | 'acid' | 'noir' | 'techno' | 'ebm' | 'industrial' | 'rolling';
export type Stems = 'full' | 'beat';

export const TRACK_IDS: readonly TrackId[] = ['synthwave', 'acid', 'noir', 'techno', 'ebm', 'industrial', 'rolling'];
export const DEFAULT_TRACK: TrackId = 'synthwave';
export const DEFAULT_STEMS: Stems = 'full';

export interface TrackInfo {
  readonly id: TrackId;
  /** English UI label. */
  readonly name: string;
  readonly genre: string;
  readonly beats: number;
  readonly sections: readonly TrackSection[];
  readonly suggestedBpm: number;
}

const MODULES: Record<TrackId, TrackModule> = { synthwave: SYNTHWAVE, acid: ACID, noir: NOIR, techno: TECHNO, ebm: EBM, industrial: INDUSTRIAL, rolling: ROLLING };

const info = (id: TrackId, name: string, genre: string, suggestedBpm: number): TrackInfo => ({
  id,
  name,
  genre,
  beats: MODULES[id].beats,
  sections: MODULES[id].sections,
  suggestedBpm,
});

export const TRACKS: Record<TrackId, TrackInfo> = {
  synthwave: info('synthwave', 'Dark Synthwave (original)', 'Dark synthwave', 90),
  acid: info('acid', 'Acid 303', 'Acid house / techno', 126),
  noir: info('noir', 'Noir Trip-Hop', 'Trip-hop / noir jazz', 120),
  techno: info('techno', 'Warehouse Techno', 'Dark warehouse techno', 132),
  ebm: info('ebm', 'EBM 1988', 'Late-80s EBM / industrial', 122),
  industrial: info('industrial', 'Industrial Berlin 1992', 'Early-90s industrial techno', 138),
  rolling: info('rolling', 'Rolling Techno', 'Hypnotic peak-time techno', 136),
};

export function isTrackId(v: unknown): v is TrackId {
  return typeof v === 'string' && (TRACK_IDS as readonly string[]).includes(v);
}

export function isStems(v: unknown): v is Stems {
  return v === 'full' || v === 'beat';
}

/** Section under `beat` (wrapped into the loop), its index, and the bar inside the song (1-based). */
export function trackSectionAt(
  id: TrackId,
  beat: number,
): { section: TrackSection; index: number; bar: number; bars: number } {
  const t = TRACKS[id];
  const b = Number.isFinite(beat) ? ((beat % t.beats) + t.beats) % t.beats : 0;
  const found = t.sections.findIndex((s) => b >= s.start && b < s.end);
  const index = found < 0 ? 0 : found;
  return { section: t.sections[index], index, bar: Math.floor(b / 4) + 1, bars: Math.ceil(t.beats / 4) };
}

const checkArgs = (id: TrackId, bpm: number, sampleRate: number): void => {
  if (!isTrackId(id)) throw new Error(`Unknown track "${String(id)}"`);
  if (!(bpm >= 20 && bpm <= 400)) throw new Error(`BPM out of range: ${bpm}`);
  if (!(sampleRate >= 8000 && sampleRate <= 192000)) throw new Error(`Sample rate out of range: ${sampleRate}`);
};

/** Renders a track as beat + rest layers (beat + rest = full mix). Used by the render worker. */
export function renderTrackLayers(id: TrackId, bpm: number, sampleRate: number): TrackLayers {
  checkArgs(id, bpm, sampleRate);
  const m = MODULES[id];
  return masterLayers(m.render(bpm, sampleRate), m.drive, sampleRate);
}

/** Renders one stem of a track: `full` = the whole mix, `beat` = drums and percussion only. */
export function renderTrack(id: TrackId, bpm: number, sampleRate: number, stems: Stems): StereoData {
  const { beat, rest } = renderTrackLayers(id, bpm, sampleRate);
  if (stems === 'beat') return beat;
  const { left, right } = rest;
  for (let i = 0; i < left.length; i++) {
    left[i] += beat.left[i];
    right[i] += beat.right[i];
  }
  return rest;
}
