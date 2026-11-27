// Module worker that renders built-in songs off the main thread, so a track or tempo change never
// freezes the animation. Replies with the beat and rest layers as transferred Float32Arrays.
import { isTrackId, renderTrackLayers } from './tracks';
import type { RenderReply, RenderRequest } from './render-protocol';

interface WorkerScope {
  onmessage: ((e: MessageEvent<RenderRequest>) => void) | null;
  postMessage(msg: RenderReply, options?: { transfer?: Transferable[] }): void;
}

const scope = self as unknown as WorkerScope;

scope.onmessage = (e) => {
  const { id, track, bpm, sampleRate } = e.data;
  try {
    if (!isTrackId(track)) throw new Error(`Unknown track "${String(track)}"`);
    const { beat, rest } = renderTrackLayers(track, bpm, sampleRate);
    const reply: RenderReply = {
      id,
      ok: true,
      beatL: beat.left,
      beatR: beat.right,
      restL: rest.left,
      restR: rest.right,
    };
    scope.postMessage(reply, { transfer: [beat.left.buffer, beat.right.buffer, rest.left.buffer, rest.right.buffer] });
  } catch (err) {
    scope.postMessage({ id, ok: false, error: err instanceof Error ? err.message : String(err) });
  }
};
