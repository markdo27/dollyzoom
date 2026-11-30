// GENERATED from dead4rat-v3/ui-kit/d4r-capture.d.ts (7a3fe496) - DO NOT EDIT BY HAND
// Types for the DEAD4RAT shared capture module (ui-kit/d4r-capture.js).

export interface D4RRecordResult {
  readonly blob: Blob;
  readonly ext: 'mp4' | 'webm';
  readonly mimeType: string;
}

export interface D4RRecordingHandle {
  /** Push a freshly rendered frame into the staging canvas (optional when autoPump is on). */
  pushFrame(overrideSource?: HTMLCanvasElement | null): void;
  stop(): Promise<D4RRecordResult>;
  cancel(): void;
  readonly mimeType: string;
  readonly ext: 'mp4' | 'webm';
}

export interface D4RSnapshotOptions {
  source: HTMLCanvasElement;
  getSource?: () => HTMLCanvasElement | null;
  includeFault?: boolean;
  width?: number;
  height?: number;
  drawOverlay?: (ctx: CanvasRenderingContext2D, width: number, height: number) => void;
  filename?: string;
}

export interface D4RSnapshotResult {
  readonly blob: Blob;
  readonly width: number;
  readonly height: number;
  readonly usedFault: boolean;
}

export interface D4RRecordOptions {
  source: HTMLCanvasElement;
  getSource?: () => HTMLCanvasElement | null;
  includeFault?: boolean;
  fps?: number;
  audio?: MediaStream | null;
  videoBitsPerSecond?: number;
  audioBitsPerSecond?: number;
  width?: number;
  height?: number;
  stableCanvas?: boolean;
  autoPump?: boolean;
  sliceMs?: number;
  drawOverlay?: (ctx: CanvasRenderingContext2D, width: number, height: number) => void;
  onError?: (err: Error) => void;
}

export interface D4RCaptureApi {
  pickMimeType(isSupported: (mime: string) => boolean, withAudio?: boolean): string | null;
  downloadBlob(blob: Blob, name: string): void;
  resolveActiveCanvas(
    base: HTMLCanvasElement,
    getSource?: () => HTMLCanvasElement | null,
    includeFault?: boolean,
  ): HTMLCanvasElement;
  snapshotCanvas(opts: D4RSnapshotOptions): Promise<D4RSnapshotResult | null>;
  startRecording(opts: D4RRecordOptions): D4RRecordingHandle;
  readonly version: string;
}

declare global {
  interface Window {
    D4RCapture?: D4RCaptureApi;
  }
  var D4RCapture: D4RCaptureApi | undefined;
}
