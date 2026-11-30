// GENERATED from dead4rat-v3/ui-kit/d4r-audio.d.ts (02f78209) - DO NOT EDIT BY HAND
// Types for the DEAD4RAT shared audio ear (ui-kit/d4r-audio.js).

export type D4RBand = 'BASS' | 'MID' | 'HIGH';
export type D4RBands<T> = Record<D4RBand, T>;
export type D4RAudioKind = 'off' | 'mic' | 'file';

export interface D4RAudioEar {
  readonly kind: D4RAudioKind;
  readonly running: boolean;
  readonly error: string;
  readonly fileName: string;
  gain: number;
  bandGain: D4RBands<number>;
  smoothing: number;
  sensitivity: number;
  /** Smoothed band level 0..1 (after gain and EQ). */
  readonly level: D4RBands<number>;
  /** Hit envelope 0..1: jumps to 1 on an onset, decays over about 0.35 s. */
  readonly env: D4RBands<number>;
  /** True on the one frame a band hit. */
  readonly onset: D4RBands<boolean>;
  readonly beat: number;
  readonly transient: boolean;
  /** Tempo from bass hits, 0 until it has enough of them. */
  readonly bpm: number;
  startMic(): Promise<boolean>;
  startFile(file: File): Promise<boolean>;
  stop(): void;
  openRecordTap(): MediaStream;
  closeRecordTap(): void;
  spectrum(): Uint8Array | null;
  update(nowMs: number): void;
}

export interface D4RAudioApi {
  createEar(): D4RAudioEar;
  readonly BAND_NAMES: readonly D4RBand[];
  readonly version: string;
}

declare global {
  interface Window {
    D4RAudio?: D4RAudioApi;
  }
  var D4RAudio: D4RAudioApi | undefined;
}
