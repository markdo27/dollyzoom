// Web Audio playback for the background music: a built-in song or a song the user picks.
// The music position drives the beat clock, so the picture follows what is actually heard.
//
// Built-in songs play as two synced layers, beat (drums) and rest (everything else); muting
// `rest` gives the beat-only stem instantly. Songs render in a worker. While a new tempo or track
// renders, the current one keeps playing (time-stretched by playbackRate for a tempo change) and
// the new render is crossfaded in on exactly the same beat.
import { detectBeats, type BeatGrid } from './beat-detect';
import { createSmoothClock } from './clock';
import { createRenderClient, SupersededError, type RenderClient } from './render-client';
import { DEFAULT_STEMS, DEFAULT_TRACK, isStems, isTrackId, TRACKS, type Stems, type TrackId, type TrackLayers } from './tracks';

export type MusicKind = 'none' | 'synth' | 'file';

declare const fileSongBrand: unique symbol;
/** A decoded song file and its beat grid, kept to put the song back later without decoding it again. Opaque. */
export interface FileSong {
  readonly [fileSongBrand]: true;
}

interface FileSongData {
  readonly buffer: AudioBuffer;
  readonly offset: number;
}

export interface SongInfo extends BeatGrid {
  readonly name: string;
  readonly duration: number;
}

export interface MusicEngine {
  readonly kind: () => MusicKind;
  /**
   * Seconds into the music, or null when silent. `heard` subtracts the output latency (what the
   * speakers play now); without it, the time being fed to a recording. Smooth and monotonic while
   * playing. For built-in songs this is beat * 60 / bpm (unwrapped).
   */
  position(heard?: boolean): number | null;
  /** Time of beat 0 inside the music, seconds. */
  beatOffset(): number;
  /** Starts (or restarts) playback at `seconds` into the music. Call from a user gesture the first time. */
  play(seconds: number): Promise<void>;
  pause(): void;
  isPlaying(): boolean;
  useNone(): void;
  /** Switches to a built-in song (default: the current track and stems). Resolves once rendered. */
  useSynth(bpm: number, track?: TrackId, stems?: Stems): Promise<void>;
  /** Changes the built-in song; while playing it swaps in on the same beat. */
  setTrack(track: TrackId, stems?: Stems): Promise<void>;
  /** Full mix or beat only; instant, no re-render. */
  setStems(stems: Stems): void;
  track(): TrackId;
  stems(): Stems;
  /** True while a built-in song is rendering. */
  isRendering(): boolean;
  useFile(file: File): Promise<SongInfo>;
  /** The song file now loaded (with its beat offset), or null when the music is not a file. */
  fileSnapshot(): FileSong | null;
  /** Puts back a song file from `fileSnapshot`, stopped; `play` starts it. */
  restoreFile(song: FileSong): void;
  /** Plays a rendered loop (a Strudel pattern) like a song file whose first beat is at `offset` seconds; stopped. */
  useBuffer(buffer: AudioBuffer, offset?: number): void;
  /**
   * Ramps the volume down over `seconds`, then stops and puts the volume back. Any `play`, `pause`
   * or song change before then cancels the fade at once.
   */
  fadeOut(seconds: number): void;
  /** True while a `fadeOut` is running. */
  isFading(): boolean;
  /** New tempo for the built-in song, keeping the beat position (`atBeat` is used only when stopped). */
  retempo(bpm: number, atBeat?: number): void;
  /** Uses the song's tempo grid with a different BPM (for x2 / /2 fixes). */
  setSongGrid(grid: { bpm: number; offset: number }): void;
  setVolume(v: number): void;
  /** Audio track for recording, or null before audio has started. */
  stream(): MediaStream | null;
  /** What the camera listens to, or null when silent: see `ReactSource`. */
  reactSource(): ReactSource | null;
}

/**
 * The audio behind the music now, for finding its kicks, snares and drops. A built-in song gives
 * its drum layer (`hits`) and the rest (`body`) separately, rendered at `bpm`, starting on beat 0;
 * a file or Strudel loop gives the whole mix with `bpm` null (times are seconds into the file).
 */
export interface ReactSource {
  readonly hits: AudioBuffer;
  readonly body: AudioBuffer | null;
  readonly bpm: number | null;
}

const MAX_SONG_MB = 60;
const MIN_BPM = 20;
const MAX_BPM = 400;
/** Crossfade between two renders of the song, seconds. */
const XFADE = 0.03;
/** Lead time so both layers of a new voice start on the same sample. */
const SCHEDULE_LEAD = 0.03;
const RETEMPO_DEBOUNCE_MS = 140;
/** The stop after a fade waits this much past the ramp, so the audio clock has surely reached silence. */
const FADE_STOP_MARGIN_MS = 40;
/** Output timestamps further than this from currentTime are ignored (some browsers report junk). */
const TIMESTAMP_TRUST = 0.15;

interface SongBuffers {
  readonly track: TrackId;
  readonly bpm: number;
  readonly beat: AudioBuffer;
  readonly rest: AudioBuffer;
}

interface Voice {
  readonly song: SongBuffers;
  readonly beatSrc: AudioBufferSourceNode;
  readonly restSrc: AudioBufferSourceNode;
  readonly restGain: GainNode;
  readonly out: GainNode;
}

const clampBpm = (bpm: number): number => Math.min(MAX_BPM, Math.max(MIN_BPM, Number.isFinite(bpm) ? bpm : 90));
const mod = (x: number, m: number): number => ((x % m) + m) % m;

const toBuffers = (c: AudioContext, layers: TrackLayers, track: TrackId, bpm: number): SongBuffers => {
  const make = (l: Float32Array<ArrayBuffer>, r: Float32Array<ArrayBuffer>): AudioBuffer => {
    const b = c.createBuffer(2, l.length, c.sampleRate);
    b.copyToChannel(l, 0);
    b.copyToChannel(r, 1);
    return b;
  };
  return { track, bpm, beat: make(layers.beat.left, layers.beat.right), rest: make(layers.rest.left, layers.rest.right) };
};

export function createMusicEngine(): MusicEngine {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let tap: MediaStreamAudioDestinationNode | null = null;
  let renderer: RenderClient<SongBuffers> | null = null;
  let kind: MusicKind = 'none';
  let volume = 0.8;
  const clocks = { heard: createSmoothClock(), fed: createSmoothClock() };

  // Song file playback.
  let fileBuffer: AudioBuffer | null = null;
  let fileSource: AudioBufferSourceNode | null = null;
  let offset = 0;
  let startedAt = 0; // ctx time when `startPos` was playing
  let startPos = 0;

  // Built-in song playback.
  let track: TrackId = DEFAULT_TRACK;
  let stems: Stems = DEFAULT_STEMS;
  let bpm = 90;
  let song: SongBuffers | null = null;
  let voice: Voice | null = null;
  const fading = new Set<Voice>();
  /** Beat `anchorBeat` plays at ctx time `anchorCtx`; beats advance at bpm / 60 per second. */
  let anchorCtx = 0;
  let anchorBeat = 0;
  let lastBeat = Number.NEGATIVE_INFINITY;
  let generation = 0;
  let latest: Promise<void> = Promise.resolve();
  let retempoTimer: ReturnType<typeof setTimeout> | null = null;
  let fadeTimer: ReturnType<typeof setTimeout> | null = null;

  const ensure = async (): Promise<AudioContext> => {
    if (!ctx) {
      // iOS plays Web Audio through the ringer channel unless told this is media playback.
      const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
      if (session) session.type = 'playback';
      ctx = new AudioContext({ latencyHint: 'interactive' });
      master = ctx.createGain();
      master.gain.value = volume;
      tap = ctx.createMediaStreamDestination();
      master.connect(ctx.destination);
      master.connect(tap);
      clocks.heard.reset();
      clocks.fed.reset();
    }
    if (ctx.state !== 'running') await ctx.resume();
    return ctx;
  };

  const getRenderer = (c: AudioContext): RenderClient<SongBuffers> => {
    renderer ??= createRenderClient<SongBuffers>({
      convert: (layers, job) => toBuffers(c, layers, job.track, job.bpm),
      sizeOf: (s) => (s.beat.length + s.rest.length) * s.beat.numberOfChannels * 4,
    });
    return renderer;
  };

  const latency = (c: AudioContext): number => (c.outputLatency || 0) + (c.baseLatency || 0);

  /** Context time now, as heard at the speakers or as fed to the graph (recording). */
  const rawTime = (c: AudioContext, heard: boolean): number => {
    if (!heard) return c.currentTime;
    const fallback = c.currentTime - latency(c);
    const ts = typeof c.getOutputTimestamp === 'function' ? c.getOutputTimestamp() : null;
    if (!ts || ts.contextTime === undefined || ts.performanceTime === undefined || ts.performanceTime <= 0) return fallback;
    const est = ts.contextTime + (performance.now() - ts.performanceTime) / 1000;
    return Math.abs(est - fallback) < TIMESTAMP_TRUST ? est : fallback;
  };

  const smoothTime = (c: AudioContext, heard: boolean): number =>
    (heard ? clocks.heard : clocks.fed).sample(rawTime(c, heard), performance.now() / 1000);

  const beatAt = (t: number): number => anchorBeat + ((t - anchorCtx) * bpm) / 60;

  const stopFile = (): void => {
    if (!fileSource) return;
    fileSource.onended = null;
    try {
      fileSource.stop();
    } catch {
      // Already stopped.
    }
    fileSource.disconnect();
    fileSource = null;
  };

  const killVoice = (v: Voice, at?: number): void => {
    for (const src of [v.beatSrc, v.restSrc]) {
      try {
        src.stop(at);
      } catch {
        // Already stopped.
      }
    }
    const cleanup = (): void => {
      v.out.disconnect();
      fading.delete(v);
    };
    if (at === undefined) cleanup();
    else v.beatSrc.onended = cleanup;
  };

  const stopSynth = (): void => {
    if (voice) killVoice(voice);
    for (const v of [...fading]) killVoice(v);
    voice = null;
  };

  /** Starts a song render at ctx time `when`, positioned at the anchor's beat for that time. */
  const startVoice = (c: AudioContext, s: SongBuffers, when: number, fadeIn: boolean): Voice => {
    const out = c.createGain();
    const restGain = c.createGain();
    restGain.gain.value = stems === 'full' ? 1 : 0;
    out.gain.value = fadeIn ? 0 : 1;
    if (fadeIn) {
      out.gain.setValueAtTime(0, when);
      out.gain.linearRampToValueAtTime(1, when + XFADE);
    }
    out.connect(master as GainNode);
    restGain.connect(out);
    const beats = TRACKS[s.track].beats;
    const at = mod(beatAt(when), beats) * (60 / s.bpm);
    const make = (buf: AudioBuffer, dest: AudioNode): AudioBufferSourceNode => {
      const src = c.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.playbackRate.value = bpm / s.bpm;
      src.connect(dest);
      src.start(when, Math.min(at, buf.duration - 1e-6));
      return src;
    };
    return { song: s, beatSrc: make(s.beat, out), restSrc: make(s.rest, restGain), restGain, out };
  };

  /** Puts a fresh render in place: crossfaded on the same beat when playing. */
  const adopt = (s: SongBuffers): void => {
    song = s;
    if (!voice || !ctx) return;
    const c = ctx;
    const t = c.currentTime + SCHEDULE_LEAD;
    const old = voice;
    old.out.gain.cancelScheduledValues(t);
    old.out.gain.setValueAtTime(1, t);
    old.out.gain.linearRampToValueAtTime(0, t + XFADE);
    fading.add(old);
    killVoice(old, t + XFADE + 0.02);
    voice = startVoice(c, s, t, true);
  };

  /** Renders the current track at the current tempo; only the newest request is adopted. */
  const requestSong = (c: AudioContext): Promise<void> => {
    const gen = ++generation;
    const job = { track, bpm, sampleRate: c.sampleRate };
    const p = getRenderer(c)
      .request(job)
      .then((s) => {
        if (gen === generation && kind === 'synth') adopt(s);
      })
      .catch((err: unknown) => {
        if (err instanceof SupersededError || gen !== generation) return;
        throw new Error(`Could not build the music: ${err instanceof Error ? err.message : String(err)}`);
      });
    latest = p;
    return p;
  };

  /**
   * Waits until the newest render request (which may change while waiting) has settled. Failures
   * are left to whoever made the request; a failed re-render keeps the previous song.
   */
  const settleLatest = async (): Promise<void> => {
    let p: Promise<void>;
    do {
      p = latest;
      await p.catch(() => undefined);
    } while (p !== latest);
  };

  const applyStems = (next: Stems): void => {
    stems = next;
    if (!ctx) return;
    const t = ctx.currentTime;
    for (const v of voice ? [voice, ...fading] : fading) {
      const g = v.restGain.gain;
      g.cancelScheduledValues(t);
      g.setValueAtTime(g.value, t);
      g.linearRampToValueAtTime(next === 'full' ? 1 : 0, t + XFADE);
    }
  };

  const cancelRetempo = (): void => {
    if (retempoTimer) clearTimeout(retempoTimer);
    retempoTimer = null;
  };

  /** Master gain back to the user's volume right now, dropping any ramp in progress. */
  const resetGain = (): void => {
    if (!master || !ctx) return;
    const g = master.gain;
    g.cancelScheduledValues(ctx.currentTime);
    g.setValueAtTime(volume, ctx.currentTime);
  };

  const cancelFade = (): void => {
    if (!fadeTimer) return;
    clearTimeout(fadeTimer);
    fadeTimer = null;
    resetGain();
  };

  /** Makes `buffer` the song, stopped, with its first beat at `at` seconds. */
  const adoptBuffer = (buffer: AudioBuffer, at: number): void => {
    cancelFade();
    cancelRetempo();
    stopFile();
    stopSynth();
    generation++;
    song = null;
    fileBuffer = buffer;
    kind = 'file';
    offset = at;
  };

  return {
    kind: () => kind,
    position(heard = true) {
      if (!ctx) return null;
      if (kind === 'synth') {
        if (!voice) return null;
        // Never backwards inside one playback run (tempo re-anchoring can nudge by a sample).
        const b = Math.max(lastBeat, beatAt(smoothTime(ctx, heard)));
        lastBeat = b;
        return (b * 60) / bpm;
      }
      if (kind === 'file' && fileSource && fileBuffer) {
        const raw = smoothTime(ctx, heard) - startedAt + startPos;
        return mod(raw, fileBuffer.duration);
      }
      return null;
    },
    beatOffset: () => offset,
    reactSource() {
      if (kind === 'synth' && song) return { hits: song.beat, body: song.rest, bpm: song.bpm };
      if (kind === 'file' && fileBuffer) return { hits: fileBuffer, body: null, bpm: null };
      return null;
    },
    async play(seconds) {
      cancelFade();
      if (kind === 'none') return;
      const c = await ensure();
      cancelFade();
      if (kind === 'synth') {
        await settleLatest();
        if (kind !== 'synth' || !song) return;
        stopSynth();
        anchorCtx = c.currentTime + SCHEDULE_LEAD;
        anchorBeat = (seconds * bpm) / 60;
        lastBeat = Number.NEGATIVE_INFINITY;
        voice = startVoice(c, song, anchorCtx, false);
        return;
      }
      if (!fileBuffer || !master) return;
      stopFile();
      const pos = mod(seconds, fileBuffer.duration);
      const node = c.createBufferSource();
      node.buffer = fileBuffer;
      node.loop = true;
      node.connect(master);
      node.start(0, pos);
      fileSource = node;
      startedAt = c.currentTime;
      startPos = seconds;
    },
    pause() {
      cancelFade();
      stopFile();
      stopSynth();
    },
    isPlaying: () => fileSource !== null || voice !== null,
    useNone() {
      cancelFade();
      cancelRetempo();
      stopFile();
      stopSynth();
      generation++;
      kind = 'none';
      fileBuffer = null;
      offset = 0;
    },
    async useSynth(nextBpm, nextTrack, nextStems) {
      const c = await ensure();
      cancelFade();
      cancelRetempo();
      stopFile();
      stopSynth();
      fileBuffer = null;
      if (nextTrack !== undefined && isTrackId(nextTrack)) track = nextTrack;
      if (nextStems !== undefined && isStems(nextStems)) stems = nextStems;
      bpm = clampBpm(nextBpm);
      kind = 'synth';
      offset = 0;
      song = null;
      await requestSong(c);
      await settleLatest();
    },
    async setTrack(nextTrack, nextStems) {
      if (!isTrackId(nextTrack)) throw new Error(`No track called "${String(nextTrack)}".`);
      if (nextStems !== undefined && isStems(nextStems)) applyStems(nextStems);
      if (nextTrack === track && song?.track === track) return;
      track = nextTrack;
      if (kind !== 'synth' || !ctx) return;
      cancelRetempo();
      await requestSong(ctx);
      await settleLatest();
    },
    setStems(next) {
      if (isStems(next)) applyStems(next);
    },
    track: () => track,
    stems: () => stems,
    isRendering: () => renderer?.busy() ?? false,
    async useFile(file) {
      if (file.size > MAX_SONG_MB * 1024 * 1024) throw new Error(`The music file is too large (over ${MAX_SONG_MB} MB).`);
      const c = await ensure();
      let decoded: AudioBuffer;
      try {
        decoded = await c.decodeAudioData(await file.arrayBuffer());
      } catch {
        throw new Error('Could not read this file. Try MP3, M4A, WAV or OGG.');
      }
      const channels = Array.from({ length: Math.min(2, decoded.numberOfChannels) }, (_, i) => decoded.getChannelData(i));
      const grid = detectBeats(channels, decoded.sampleRate);
      if (!grid) throw new Error('The track is too short or too quiet to find the beat.');
      cancelFade();
      cancelRetempo();
      stopFile();
      stopSynth();
      generation++;
      song = null;
      fileBuffer = decoded;
      kind = 'file';
      offset = grid.offset;
      return { ...grid, name: file.name, duration: decoded.duration };
    },
    fileSnapshot() {
      if (kind !== 'file' || !fileBuffer) return null;
      const data: FileSongData = { buffer: fileBuffer, offset };
      return data as unknown as FileSong;
    },
    restoreFile(saved) {
      const data = saved as unknown as FileSongData;
      if (!data?.buffer) throw new Error('Could not restart your track.');
      adoptBuffer(data.buffer, data.offset);
    },
    useBuffer(buffer, at = 0) {
      if (!buffer || buffer.length === 0) throw new Error('The rendered loop is empty.');
      adoptBuffer(buffer, Number.isFinite(at) ? at : 0);
    },
    fadeOut(seconds) {
      if (!ctx || !master || (!fileSource && !voice)) return;
      cancelFade();
      const dur = Math.max(0.05, Number.isFinite(seconds) ? seconds : 0);
      const g = master.gain;
      const t = ctx.currentTime;
      g.cancelScheduledValues(t);
      g.setValueAtTime(g.value, t);
      g.linearRampToValueAtTime(0, t + dur);
      fadeTimer = setTimeout(() => {
        fadeTimer = null;
        stopFile();
        stopSynth();
        resetGain();
      }, dur * 1000 + FADE_STOP_MARGIN_MS);
    },
    isFading: () => fadeTimer !== null,
    retempo(nextBpm, atBeat) {
      if (kind !== 'synth' || !ctx) return;
      const c = ctx;
      const target = clampBpm(nextBpm);
      if (target === bpm && song?.bpm === target) return;
      if (voice) {
        // Re-anchor at the current beat, then stretch the playing render to the new tempo at once.
        const now = c.currentTime;
        anchorBeat = beatAt(now);
        anchorCtx = now;
        bpm = target;
        for (const v of [voice, ...fading]) {
          for (const src of [v.beatSrc, v.restSrc]) src.playbackRate.setValueAtTime(target / v.song.bpm, now);
        }
      } else {
        bpm = target;
        if (atBeat !== undefined && Number.isFinite(atBeat)) {
          anchorBeat = atBeat;
          anchorCtx = c.currentTime;
        }
      }
      // A clean render once the tempo has settled (dragging a slider fires many changes).
      cancelRetempo();
      retempoTimer = setTimeout(() => {
        retempoTimer = null;
        if (kind !== 'synth') return;
        requestSong(c).catch((err: unknown) => console.warn('Tempo re-render failed; keeping the stretched song.', err));
      }, RETEMPO_DEBOUNCE_MS);
    },
    setSongGrid(grid) {
      if (kind === 'file') offset = grid.offset;
    },
    setVolume(v) {
      volume = Math.min(1, Math.max(0, v));
      // A fade owns the gain until it ends; it puts this volume back then.
      if (master && ctx && !fadeTimer) master.gain.setTargetAtTime(volume, ctx.currentTime, 0.02);
    },
    stream: () => tap?.stream ?? null,
  };
}
