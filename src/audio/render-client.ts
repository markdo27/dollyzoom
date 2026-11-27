// Renders built-in songs in a module worker (main thread when Workers are unavailable, as in
// tests), caches the results and makes sure the newest request wins.
//
// - Identical requests share one render.
// - One render runs at a time. While it runs only the newest waiting request is kept; older
//   waiting ones are rejected with SupersededError (the caller has moved on).
// - Finished renders go into a small LRU, so flipping back to a recent track or tempo is instant.
import { createLru } from './lru';
import type { RenderReply, RenderRequest } from './render-protocol';
import { renderTrackLayers, type TrackId, type TrackLayers } from './tracks';

export interface RenderJob {
  readonly track: TrackId;
  readonly bpm: number;
  readonly sampleRate: number;
}

export class SupersededError extends Error {
  constructor() {
    super('Render request superseded by a newer one');
    this.name = 'SupersededError';
  }
}

/** The worker itself failed (not the render): triggers the main-thread fallback. */
class WorkerCrash extends Error {}

export interface RenderClient<V> {
  /** Resolves with the rendered (and converted) song; rejects with SupersededError if replaced. */
  request(job: RenderJob): Promise<V>;
  /** Cached result without rendering. */
  peek(job: RenderJob): V | undefined;
  /** True while a render is running or waiting. */
  busy(): boolean;
  /** Whether renders go to a worker (false = main-thread fallback). */
  usingWorker(): boolean;
  dispose(): void;
}

export interface RenderClientOptions<V> {
  /** Turns fresh layers into what gets cached (for example AudioBuffers). */
  readonly convert: (layers: TrackLayers, job: RenderJob) => V;
  /** Approximate size of a cached value, bytes. */
  readonly sizeOf: (value: V) => number;
  readonly maxEntries?: number;
  readonly maxBytes?: number;
  /** Worker factory; null forces the main-thread fallback. Defaults to the bundled worker. */
  readonly spawnWorker?: (() => Worker) | null;
}

export const DEFAULT_CACHE_ENTRIES = 4;
/** About three 90 BPM songs (each beat + rest layer pair is ~60 MB of float samples). */
export const DEFAULT_CACHE_BYTES = 200 * 1024 * 1024;

export const jobKey = (j: RenderJob): string => `${j.track}|${j.bpm.toFixed(3)}|${Math.round(j.sampleRate)}`;

const defaultSpawn = (): Worker => new Worker(new URL('./render.worker.ts', import.meta.url), { type: 'module' });

interface Waiting<V> {
  readonly job: RenderJob;
  readonly key: string;
  readonly resolve: (v: V) => void;
  readonly reject: (e: unknown) => void;
}

const fromReply = (r: Extract<RenderReply, { ok: true }>): TrackLayers => ({
  beat: { left: r.beatL, right: r.beatR },
  rest: { left: r.restL, right: r.restR },
});

export function createRenderClient<V>(o: RenderClientOptions<V>): RenderClient<V> {
  const cache = createLru<string, V>(o.maxEntries ?? DEFAULT_CACHE_ENTRIES, o.maxBytes ?? DEFAULT_CACHE_BYTES);
  const inflight = new Map<string, Promise<V>>();
  const canSpawn = o.spawnWorker !== null && typeof Worker !== 'undefined';
  const spawn = o.spawnWorker ?? defaultSpawn;
  let worker: Worker | null = null;
  let workerBroken = !canSpawn;
  let nextId = 1;
  let running = false;
  let waiting: Waiting<V> | null = null;

  const getWorker = (): Worker | null => {
    if (workerBroken) return null;
    if (!worker) {
      try {
        worker = spawn();
      } catch (err) {
        console.warn('Render worker unavailable, rendering on the main thread.', err);
        workerBroken = true;
        return null;
      }
    }
    return worker;
  };

  const renderOnMain = async (job: RenderJob): Promise<TrackLayers> => {
    // Yield first so the caller's frame finishes before the (blocking) render starts.
    await new Promise((r) => setTimeout(r, 0));
    return renderTrackLayers(job.track, job.bpm, job.sampleRate);
  };

  const renderInWorker = (w: Worker, job: RenderJob): Promise<TrackLayers> =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      const cleanup = (): void => {
        w.removeEventListener('message', onMessage);
        w.removeEventListener('error', onError);
      };
      const onMessage = (e: MessageEvent<RenderReply>): void => {
        if (e.data.id !== id) return;
        cleanup();
        if (e.data.ok) resolve(fromReply(e.data));
        else reject(new Error(e.data.error));
      };
      const onError = (e: ErrorEvent): void => {
        cleanup();
        e.preventDefault();
        reject(new WorkerCrash(e.message || 'Render worker failed'));
      };
      w.addEventListener('message', onMessage);
      w.addEventListener('error', onError);
      const msg: RenderRequest = { id, track: job.track, bpm: job.bpm, sampleRate: job.sampleRate };
      w.postMessage(msg);
    });

  const render = async (job: RenderJob): Promise<TrackLayers> => {
    const w = getWorker();
    if (!w) return renderOnMain(job);
    try {
      return await renderInWorker(w, job);
    } catch (err) {
      if (!(err instanceof WorkerCrash)) throw err;
      // The worker itself died (module load failure, out of memory): use the main thread from now on.
      console.warn('Render worker crashed, rendering on the main thread.', err);
      workerBroken = true;
      worker?.terminate();
      worker = null;
      return renderOnMain(job);
    }
  };

  const run = (w: Waiting<V>): void => {
    running = true;
    render(w.job)
      .then((layers) => {
        const value = o.convert(layers, w.job);
        cache.set(w.key, value, o.sizeOf(value));
        w.resolve(value);
      })
      .catch((err: unknown) => w.reject(err))
      .finally(() => {
        inflight.delete(w.key);
        running = false;
        const next = waiting;
        waiting = null;
        if (next) run(next);
      });
  };

  return {
    request(job) {
      const key = jobKey(job);
      const hit = cache.get(key);
      if (hit !== undefined) return Promise.resolve(hit);
      const same = inflight.get(key);
      if (same) return same;
      const p = new Promise<V>((resolve, reject) => {
        const w: Waiting<V> = { job, key, resolve, reject };
        if (!running) {
          run(w);
          return;
        }
        if (waiting) {
          inflight.delete(waiting.key);
          waiting.reject(new SupersededError());
        }
        waiting = w;
      });
      inflight.set(key, p);
      return p;
    },
    peek: (job) => cache.get(jobKey(job)),
    busy: () => running || waiting !== null,
    usingWorker: () => !workerBroken,
    dispose() {
      worker?.terminate();
      worker = null;
      if (waiting) waiting.reject(new SupersededError());
      waiting = null;
      cache.clear();
    },
  };
}
