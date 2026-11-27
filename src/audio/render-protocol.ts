// Messages between the render client and the render worker.
import type { TrackId } from './tracks';

export interface RenderRequest {
  readonly id: number;
  readonly track: TrackId;
  readonly bpm: number;
  readonly sampleRate: number;
}

export type RenderReply =
  | {
      readonly id: number;
      readonly ok: true;
      readonly beatL: Float32Array<ArrayBuffer>;
      readonly beatR: Float32Array<ArrayBuffer>;
      readonly restL: Float32Array<ArrayBuffer>;
      readonly restR: Float32Array<ArrayBuffer>;
    }
  | { readonly id: number; readonly ok: false; readonly error: string };
