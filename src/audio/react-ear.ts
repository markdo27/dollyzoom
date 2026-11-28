// The camera's ear: works out the kicks, snares and drops of whatever is playing once per song
// (off the frame loop), then answers "how hard does it hit now?" for each frame.
import type { MusicEngine } from './engine';
import { analyseReact, reactAt, reactSummary, type ReactMap, type ReactSample } from './react-analysis';

export interface Ear {
  /**
   * How the music hits at `beats` (beats from the song's beat 0, as the picture uses them) and
   * `fileSeconds` (seconds into a song file, already latency-corrected). Null until the song is
   * analysed or when nothing plays.
   */
  sample(beats: number, fileSeconds: number): ReactSample | null;
  /** One line about what it heard, or null while it is still listening. */
  summary(): string | null;
}

function mono(b: AudioBuffer): Float32Array {
  const out = new Float32Array(b.length);
  for (let c = 0; c < b.numberOfChannels; c++) {
    const ch = b.getChannelData(c);
    for (let i = 0; i < out.length; i++) out[i] += ch[i] / b.numberOfChannels;
  }
  return out;
}

/** `onHeard` runs when a new song has been analysed (to refresh the Motion tab line). */
export function createEar(music: MusicEngine, onHeard: () => void): Ear {
  const maps = new WeakMap<AudioBuffer, ReactMap>();
  /** Songs the analysis choked on: never retried, the camera falls back to the plain beat. */
  const failed = new WeakSet<AudioBuffer>();
  let queued: AudioBuffer | null = null;
  /** The song the Motion tab line was last written for. */
  let shown: AudioBuffer | null = null;

  const current = (): { map: ReactMap; bpm: number | null } | null => {
    const src = music.reactSource();
    if (!src || failed.has(src.hits)) return null;
    const map = maps.get(src.hits);
    if (map && shown !== src.hits) {
      // The song changed under us (a new track rendered): refresh the line about it.
      shown = src.hits;
      setTimeout(onHeard, 0);
    }
    if (map) return { map, bpm: src.bpm };
    if (queued !== src.hits) {
      queued = src.hits;
      // A few hundred ms for a long file: let the frame that asked finish first.
      setTimeout(() => {
        try {
          maps.set(src.hits, analyseReact(mono(src.hits), src.body ? mono(src.body) : null, src.hits.sampleRate));
        } catch (err) {
          failed.add(src.hits);
          console.warn('Dolly Swing: could not analyse the music for the camera', err);
        } finally {
          if (queued === src.hits) queued = null;
          onHeard();
        }
      }, 0);
    }
    return null;
  };

  return {
    sample(beats, fileSeconds) {
      const now = current();
      if (!now) return null;
      // A built-in song's buffer starts on beat 0 and is rendered at its own tempo.
      const t = now.bpm === null ? fileSeconds : (beats * 60) / now.bpm;
      return Number.isFinite(t) ? reactAt(now.map, t) : null;
    },
    summary() {
      const now = current();
      return now ? reactSummary(now.map) : null;
    },
  };
}
