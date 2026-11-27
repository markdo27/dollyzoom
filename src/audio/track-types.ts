// Shapes shared by the built-in track modules and the registry.
import type { Bus } from './dsp';

export interface TrackSection {
  readonly start: number;
  readonly end: number;
  readonly name: string;
}

/** A track rendered as two raw (un-normalised) buses: drums/percussion and everything else. */
export interface RawLayers {
  readonly drums: Bus;
  readonly music: Bus;
}

export interface TrackModule {
  readonly beats: number;
  readonly sections: readonly TrackSection[];
  /** Soft-clip glue drive applied to the summed mix before normalising. */
  readonly drive: number;
  render(bpm: number, sampleRate: number): RawLayers;
}
