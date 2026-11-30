// Records the canvas (plus the music, and the FAULT layer when on) via shared ui-kit/d4r-capture.js.
import './vendor/d4r-capture.js';

export interface RecordResult {
  readonly blob: Blob;
  /** File extension matching the container, without the dot. */
  readonly ext: 'webm' | 'mp4';
}

export interface Recording {
  /** Push a freshly rendered frame into the recording canvas (call right after render + captureFault). */
  pushFrame(): void;
  stop(): Promise<RecordResult>;
}

function api() {
  if (!globalThis.D4RCapture) throw new Error('D4RCapture module not loaded.');
  return globalThis.D4RCapture;
}

export function pickMimeType(isSupported: (t: string) => boolean, withAudio = false): string | null {
  return api().pickMimeType(isSupported, withAudio);
}

export function startRecording(canvas: HTMLCanvasElement, fps: number, audio: MediaStream | null = null): Recording {
  const handle = api().startRecording({
    source: canvas,
    fps,
    audio,
    videoBitsPerSecond: 12_000_000,
    audioBitsPerSecond: 192_000,
    stableCanvas: true,
    autoPump: false,
  });
  return {
    pushFrame: () => handle.pushFrame(),
    stop: async () => {
      const { blob, ext } = await handle.stop();
      return { blob, ext };
    },
  };
}

export function snapshotCanvas(canvas: HTMLCanvasElement, filename: string): Promise<boolean> {
  return api()
    .snapshotCanvas({ source: canvas, filename })
    .then((res) => Boolean(res));
}

export function downloadBlob(blob: Blob, name: string): void {
  api().downloadBlob(blob, name);
}
