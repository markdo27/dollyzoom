// GENERATED from dead4rat-v3/ui-kit/d4r-quality.d.ts (59350fc9) - DO NOT EDIT BY HAND
// Types for the DEAD4RAT shared quality governor (ui-kit/d4r-quality.js).

export type D4RQualityMode = 'auto' | 'low' | 'med' | 'high';

export interface D4RGovernorOptions {
  steps?: readonly number[];
  lowScale?: number;
  medScale?: number;
}

export interface D4RGovernor {
  tick(dtMs: number): boolean;
  readonly scale: number;
  readonly step: number;
  readonly frameMs: number;
  setMode(mode: D4RQualityMode): void;
  setRecording(on: boolean): void;
  readonly recording: boolean;
}

export interface D4RQualityApi {
  readonly SCALE_STEPS: readonly number[];
  createGovernor(mode?: D4RQualityMode, opts?: D4RGovernorOptions): D4RGovernor;
  readonly version: string;
}

declare global {
  interface Window {
    D4RQuality?: D4RQualityApi;
  }
  var D4RQuality: D4RQualityApi | undefined;
}
