// Web Audio playback for the background music: the built-in loop or a song the user picks.
// The music position drives the beat clock, so the picture follows what is actually heard.
import { detectBeats, type BeatGrid } from './beat-detect';
import { renderTrackStereo } from './synth';

export type MusicKind = 'none' | 'synth' | 'file';

export interface SongInfo extends BeatGrid {
  readonly name: string;
  readonly duration: number;
}

export interface MusicEngine {
  readonly kind: () => MusicKind;
  /**
   * Seconds into the music, or null when silent. `heard` subtracts the output latency (what the
   * speakers play now); without it, the time being fed to a recording.
   */
  position(heard?: boolean): number | null;
  /** Time of beat 0 inside the music, seconds. */
  beatOffset(): number;
  /** Starts (or restarts) playback at `seconds` into the music. Call from a user gesture the first time. */
  play(seconds: number): Promise<void>;
  pause(): void;
  isPlaying(): boolean;
  useNone(): void;
  useSynth(bpm: number): Promise<void>;
  useFile(file: File): Promise<SongInfo>;
  /** Re-renders the built-in loop for a new tempo, keeping the beat position. */
  retempo(bpm: number, atBeat: number): void;
  /** Uses the song's tempo grid with a different BPM (for x2 / /2 fixes). */
  setSongGrid(grid: { bpm: number; offset: number }): void;
  setVolume(v: number): void;
  /** Audio track for recording, or null before audio has started. */
  stream(): MediaStream | null;
}

const MAX_SONG_MB = 60;

export function createMusicEngine(): MusicEngine {
  let ctx: AudioContext | null = null;
  let gain: GainNode | null = null;
  let tap: MediaStreamAudioDestinationNode | null = null;
  let kind: MusicKind = 'none';
  let buffer: AudioBuffer | null = null;
  let offset = 0;
  let source: AudioBufferSourceNode | null = null;
  let startedAt = 0; // ctx time when `startPos` was playing
  let startPos = 0;
  let volume = 0.8;

  const ensure = async (): Promise<AudioContext> => {
    if (!ctx) {
      // iOS plays Web Audio through the ringer channel unless told this is media playback.
      const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
      if (session) session.type = 'playback';
      ctx = new AudioContext({ latencyHint: 'interactive' });
      gain = ctx.createGain();
      gain.gain.value = volume;
      tap = ctx.createMediaStreamDestination();
      gain.connect(ctx.destination);
      gain.connect(tap);
    }
    if (ctx.state !== 'running') await ctx.resume();
    return ctx;
  };

  const latency = (c: AudioContext): number => (c.outputLatency || 0) + (c.baseLatency || 0);

  const stopSource = (): void => {
    if (!source) return;
    source.onended = null;
    try {
      source.stop();
    } catch {
      // Already stopped.
    }
    source.disconnect();
    source = null;
  };

  const startAt = (c: AudioContext, seconds: number): void => {
    stopSource();
    if (!buffer || !gain) return;
    const pos = ((seconds % buffer.duration) + buffer.duration) % buffer.duration;
    const node = c.createBufferSource();
    node.buffer = buffer;
    node.loop = true;
    node.connect(gain);
    node.start(0, pos);
    source = node;
    startedAt = c.currentTime;
    // Unwrapped, so the built-in loop keeps counting beats across repeats and tempo changes.
    startPos = seconds;
  };

  let retempoTimer: ReturnType<typeof setTimeout> | null = null;
  let synthBpm = 90;

  const synthBuffer = (c: AudioContext, bpm: number): AudioBuffer => {
    const [left, right] = renderTrackStereo(bpm, c.sampleRate);
    const b = c.createBuffer(2, left.length, c.sampleRate);
    b.copyToChannel(left, 0);
    b.copyToChannel(right, 1);
    synthBpm = bpm;
    return b;
  };

  return {
    kind: () => kind,
    position(heard = true) {
      if (!ctx || !source || !buffer) return null;
      const raw = ctx.currentTime - startedAt + startPos - (heard ? latency(ctx) : 0);
      return kind === 'synth' ? raw : ((raw % buffer.duration) + buffer.duration) % buffer.duration;
    },
    beatOffset: () => offset,
    async play(seconds) {
      if (kind === 'none' || !buffer) return;
      startAt(await ensure(), seconds);
    },
    pause: stopSource,
    isPlaying: () => source !== null,
    useNone() {
      stopSource();
      kind = 'none';
      buffer = null;
      offset = 0;
    },
    async useSynth(bpm) {
      const c = await ensure();
      stopSource();
      buffer = synthBuffer(c, bpm);
      kind = 'synth';
      offset = 0;
    },
    async useFile(file) {
      if (file.size > MAX_SONG_MB * 1024 * 1024) throw new Error(`File nhạc quá lớn (trên ${MAX_SONG_MB} MB).`);
      const c = await ensure();
      let decoded: AudioBuffer;
      try {
        decoded = await c.decodeAudioData(await file.arrayBuffer());
      } catch {
        throw new Error('Không đọc được file này. Thử MP3, M4A, WAV hoặc OGG.');
      }
      const channels = Array.from({ length: Math.min(2, decoded.numberOfChannels) }, (_, i) => decoded.getChannelData(i));
      const grid = detectBeats(channels, decoded.sampleRate);
      if (!grid) throw new Error('Bài quá ngắn hoặc quá nhỏ tiếng để bắt nhịp.');
      stopSource();
      buffer = decoded;
      kind = 'file';
      offset = grid.offset;
      return { ...grid, name: file.name, duration: decoded.duration };
    },
    retempo(bpm, atBeat) {
      if (kind !== 'synth' || !ctx) return;
      if (retempoTimer) clearTimeout(retempoTimer);
      // Instant smooth pitch-stretch while dragging, then clean re-render once settled.
      if (source && synthBpm > 0) source.playbackRate.value = bpm / synthBpm;
      const c = ctx;
      retempoTimer = setTimeout(() => {
        retempoTimer = null;
        if (kind !== 'synth') return;
        const wasPlaying = source !== null;
        buffer = synthBuffer(c, bpm);
        if (wasPlaying) startAt(c, Math.max(0, atBeat) * (60 / bpm));
      }, 140);
    },
    setSongGrid(grid) {
      if (kind === 'file') offset = grid.offset;
    },
    setVolume(v) {
      volume = Math.min(1, Math.max(0, v));
      if (gain && ctx) gain.gain.setTargetAtTime(volume, ctx.currentTime, 0.02);
    },
    stream: () => tap?.stream ?? null,
  };
}
