import { createLink } from './conductor/link';
import { score } from './conductor/score';
import { createEditor } from './conductor/editor';
import { eventBeat } from './conductor/patch';
import './vendor/d4r-tokens.css';
import './vendor/d4r-shell.css';
import './style.css';
import { cameraPose, type Bounds, type Shot } from './camera-math';
import { DEFAULTS, OUTPUTS, VERTIGO_FOV, type Aspect } from './config';
import { PALETTES, blendPalettes, isFilm, paletteBlendAt } from './palette';
import { createSceneView } from './scene';
import { glbName } from './gltf-export';
import { SCENES, SCENE_IDS, type SceneDef, type SceneId } from './scenes';
import { createSongBar } from './song-bar';
import { SOURCE_URL } from './ui/strudel-panel';
import { isMocapStyle, setMocapBpm } from './mocap';
import { songTravelSteady, loadSongMoves } from './mocap-song';
import { beatLength, bpmFromTaps, stepBeats, swingAt, trainZAt, vertigoAt, MAX_BPM, MIN_BPM, STOP_MOTION_FPS } from './timeline';
import { loadSettings, sanitize, saveSettings, type Motion, type Settings } from './settings';
import { downloadBlob, snapshotCanvas, startRecording, type Recording } from './recorder';
import './vendor/d4r-idle.js';
import './vendor/d4r-audio.js';
import './vendor/d4r-midi.js';
import type { D4RAudioEar } from './vendor/d4r-audio';
import type { D4RMidi } from './vendor/d4r-midi';
import { createLiveReact, followTempo, pullToKick } from './audio/live-react';
import { MIDI_TARGETS, MIDI_TARGET_NAMES, knobPatch, padPatch, type MidiTarget } from './midi-map';
import { noirEchoAt, punchAt, rollAt, shiftFrustum, zoomFrustum } from './lens-fx';
import { NEUTRAL_ADJUST, adjustFraming, blendFraming, highAngleView, vertigoFraming, type CameraAdjust } from './camera-adjust';
import { attachCameraControls, type DragMode } from './camera-controls';
import { createMusicEngine, type MusicKind } from './audio/engine';
import { createEar } from './audio/react-ear';
import { reactCamera, type ReactCamera, type ReactSample } from './audio/react-analysis';
import { TRACKS, TRACK_IDS, isStems, isTrackId, type TrackId, type TrackSection } from './audio/tracks';
import { sectionAt } from './audio/sections';
import { DANCE_STYLES, travelAt, type DanceStyle } from './dance';
import { lerpAngle, routePoint } from './route';
import { performerAt, songPerformerAt, type Performer } from './performer';
import type { SongChoreoResult } from './dance-song';
import { ACT_TITLES, storyAt, storyPaletteEvery, storyPunchAt } from './story';
import { DANCER_IDS, DANCER_NAMES, isDancerId } from './scenes/person';
import { QUALITIES, type Quality } from './settings';
import { createGovernor } from './quality';
import { comicOnTwos } from './post-settings';
import { mountFault } from './fault';
import { orbitForward, orbitPose } from './orbit';
import { previewSize, RESOLUTIONS, type Resolution } from './backing';
import { DIRECTOR_MODES, directedAdjust, directorAt, type DirectorMode, type DirectorShot } from './director';
import { initTabs } from './ui/tabs';
import { createPostPanel } from './ui/post-panel';
import { createSignInputs } from './ui/sign-inputs';
import { createGame, type SongSnapshot } from './game/game';
import { createStrudelSong } from './ui/strudel-song';
import { LOOKS, currentLook, lookPatch } from './look-presets';
import { decodeShare, shareUrl } from './share-link';
import { bindRangeFill, paintRanges, setRange } from './ui/range-fill';
import { CAM_FX_IDS, CAM_FX_LABELS, NO_CAM_FX, camFxAt, nearPlanePoint, panYaw, zoomFrustumToward, type CamFxFrame } from './cam-fx';

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element #${id}`);
  return el as T;
};

const canvas = $<HTMLCanvasElement>('canvas');
const viewport = $('viewport');
const stage = $('stage');
const statusEl = $('status');
const beatDot = $('beat');
const actCard = $('actCard');
const actNum = $('actNum');
const actTitle = $('actTitle');
const playBtn = $<HTMLButtonElement>('play');
const manualWrap = $('manualWrap');
const manual = $<HTMLInputElement>('manual');
const musicSelect = $<HTMLSelectElement>('music');
const musicFile = $<HTMLInputElement>('musicFile');
const synthSectionEl = $('synthSection');
const songBar = createSongBar($('song'), (b) => seekTo(b));
$<HTMLAnchorElement>('helpSource').href = SOURCE_URL;
const screenEl = viewport.parentElement ?? stage;

const ROMAN = ['I / IV', 'II / IV', 'III / IV', 'IV / IV'] as const;
/** Seconds the level's song takes to fade out under the results card. */
const LEVEL_END_FADE = 1.2;
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Blocked storage (sandboxed iframe, strict privacy) throws on access; the app runs without it. */
const storage: Storage | null = (() => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
})();

let settings: Settings = storage ? loadSettings(storage) : sanitize(null);
// A share link (#s=...) opens the sender's setup once; the hash is then cleared so a reload keeps
// whatever the visitor changes after that.
const sharedSetup = decodeShare(window.location.hash, settings);
if (sharedSetup) {
  settings = sharedSetup;
  if (storage) saveSettings(storage, settings);
  history.replaceState(null, '', window.location.pathname + window.location.search);
}
// Opens paused on the telephoto frame, with a big play button: the browser needs a click for sound anyway.
let playing = false;
/** Set on the first play; the big play button only greets a fresh visit. */
let started = false;
/** Opening frame: how far it closes in on the dancer (0 = the full set, 1 = the vertigo close-up), and the head room. */
const HERO_CLOSE = 1;
const HERO_WIDEN = 1.15;
/** The clock counts beats; with music on it is read from the music position instead of the frame timer. */
let beats = 0;
let city: ReturnType<typeof createLink> | undefined;
let cutBeat = -Infinity;
let previousCityBeat = 0;
let trackedBeat = -Infinity;
const currentPatch = createEditor($('conductor'), storage, () => { trackedBeat = cutBeat = -Infinity; });
function cleanCity() {
  trackedBeat = -Infinity;
  city?.close();
  city = undefined;
  cutBeat = -Infinity;
  $('cityPanel').hidden = true;
  $('citySet').setAttribute('aria-expanded', 'false');
  $<HTMLInputElement>('armEye').checked = false;
}
function cityFrame(beat: number, aspect: number) {
  if (!city || game.active()) return undefined;
  if (beat < previousCityBeat) trackedBeat = cutBeat = -Infinity;
  previousCityBeat = beat;
  const armed = $<HTMLInputElement>('armEye');
  if (city.tick(beat, settings.bpm) && armed.checked && !recording) {
    trackedBeat = Math.floor(beat) + 1;
    armed.checked = false;
  }
  const {routes,memory} = currentPatch();
  const cut = Math.max(cutBeat,eventBeat(routes.cut,beat,trackedBeat));
  const punch = eventBeat(routes.punch,beat,trackedBeat);
  const cue = score(beat, cut);
  const text = [cue.phase, Math.floor(cue.b)+1+'/64', city.eyeLive?'EYE LIVE':'DEMO', city.decayLive?'001 LIVE':'GYROID', Math.max(cut,punch)>beat?'QUEUED':''].filter(Boolean).join(' · ');
  if ($('cityStatus').textContent !== text) $('cityStatus').textContent = text;
  return { beat, aspect, cut, punch, routes, memory, link: city };
}
let lastFrame = performance.now();
let lastBeat = -1;
let lastMix = 0;
let lastAct = -1;
let lastSection = '';
/** The song strip takes stage height, so the picture is refitted whenever it appears or goes. */
let songShown = false;
let lastHalfHeight = 5;
let taps: number[] = [];
let dragMode: DragMode = 'move';
/**
 * What the Music tab plays. A Strudel pattern plays in the engine as a rendered loop ('file'); the
 * room mic leaves the engine silent and the shared ear listens to the room instead.
 */
type MusicChoice = MusicKind | 'strudel' | 'mic';
let musicChoice: MusicChoice = 'synth';
let volume = 0.8;
let songText = '';
let recording: { rec: Recording; endBeat: number; endAt: number; name: string } | null = null;
let syncIdleState: () => void = () => {};
/** The room mic, made on first use so the page never asks for the mic unasked. */
let micEar: D4RAudioEar | null = null;
const live = createLiveReact();
/** This frame's kick / snare / drop from the room, or null when the mic is not the music. */
let liveSample: ReactSample | null = null;
let lastTempoFollow = 0;
/** How often the clock checks the room's tempo, ms. */
const TEMPO_FOLLOW_MS = 2000;

const view = createSceneView(canvas);
const captureFault = mountFault(canvas);
const music = createMusicEngine();
/** The camera's ear: the kicks, snares and drops of the music now. */
const ear = createEar(music, () => syncReactInfo());
const gov = createGovernor(settings.quality);
const postPanel = createPostPanel($('postPanel'), (post) => update({ post }));
const signInputs = createSignInputs($('signInputs'), (signs) => update({ signs }));

const game = createGame({
  viewport,
  stage,
  panel: document.querySelector<HTMLElement>('.panel') ?? stage,
  locked: [...document.querySelectorAll<HTMLElement>('.transport .t-group')],
  menu: $('gameMenu'),
  storage,
  settings: () => settings,
  apply: (patch) => update(patch, false),
  restore: (s) => update(s),
  clock: () => (playing ? (musicBeats() ?? beats) : beats),
  song: (): SongSnapshot => ({
    choice: musicChoice,
    playing,
    file: musicChoice === 'file' || musicChoice === 'strudel' ? music.fileSnapshot() : null,
    text: songText,
  }),
  startSong: (stillWanted) => startLevelSong(stillWanted),
  restoreSong: (prev) => restoreSong(prev),
  fadeSong: () => music.fadeOut(LEVEL_END_FADE),
  songPlaying: () => music.isPlaying(),
  canStart: () => recording === null,
  status: setStatus,
});

const strudel = createStrudelSong({
  music,
  storage,
  bpm: () => settings.bpm,
  chosen: () => musicChoice === 'strudel',
  resumeBeat: () => (playing && !game.active() ? (musicBeats() ?? beats) : null),
  play: (b) => music.play(secondsFor(b)),
  status: setStatus,
});

const scene = (): SceneDef => SCENES[settings.scene];
const camera = (): CameraAdjust => settings.cameras[settings.scene];
const outAspect = (): number => OUTPUTS[settings.aspect].width / OUTPUTS[settings.aspect].height;

/** How far up the camera sits: 1 when the user picked the top view, else the director's lift. */
const highAmount = (directed: number): number => {
  const def = scene();
  if (!def.highAngle) return 0;
  return settings.highAngle[settings.scene] ? 1 : Math.min(1, Math.max(0, directed));
};

/** Framing and shots of the swing, blended toward the raised camera by `high` (0..1). */
const swingView = (high: number) => {
  const def = scene();
  const base = { framing: def.framings[settings.aspect], shots: def.shots };
  if (!def.highAngle || high <= 0) return base;
  const top = highAngleView(base, def.highAngle);
  if (high >= 1) return top;
  return {
    framing: blendFraming(base.framing, top.framing, high),
    shots: base.shots.map((s, i) => ({ vx: lerp(s.vx, top.shots[i].vx, high), vy: lerp(s.vy, top.shots[i].vy, high) })),
  };
};

interface ShownSong {
  readonly key: string;
  readonly sections: readonly TrackSection[];
  readonly beats: number;
}

/** The song whose sections drive the song bar and the director: the built-in track, or a Strudel song with a form. */
function shownSong(): ShownSong | null {
  if (musicChoice === 'synth') {
    const t = TRACKS[settings.track];
    return { key: `track:${settings.track}`, sections: t.sections, beats: t.beats };
  }
  if (musicChoice !== 'strudel') return null;
  const form = strudel.form();
  if (!form || form.sections.length < 2) return null;
  return { key: `strudel:${form.key}`, sections: form.sections, beats: form.bars * 4 };
}

/** The director's shot at beat `b`, or null when it is off. Cuts on the song's sections when it has them. */
function directorShot(b: number): DirectorShot | null {
  if (settings.director === 'off') return null;
  const song = shownSong();
  return directorAt(b, settings.director, song ? song.sections : null, song ? song.beats : undefined);
}

/** Smooth (unpulsed) point along the dancer's route that the camera tracks like a Steadicam. */
function trackedSubject(def: SceneDef, b: number, style: DanceStyle, stationary = false): readonly [number, number, number] {
  const pt = routePoint(def.route, stationary ? 0 : travelAt(b, false, style));
  if (!stationary) return [pt.x, def.vertigo.subject[1], pt.z];
  // The song dance travels round its spot in the captured sections: follow it, steadied.
  const [ox, oz] = songTravelSteady(b, shownSong(), style);
  const base = lerpAngle(pt.heading, 0, 1);
  const c = Math.cos(base), s = Math.sin(base);
  return [pt.x + ox * c + oz * s, def.vertigo.subject[1], pt.z - ox * s + oz * c];
}

/** Story keeps the wide frame on the dancer, with the chest this far down from the scene's own height. */
const STORY_WIDE_LIFT = 0.55;
/** Story's wide shot is this share of the scene's own frame, so the dancer reads as the subject. */
const STORY_WIDE_FRAME = 0.7;
/** Share of the vertigo roll the story duet keeps: a lean, not a spin. */
const STORY_ROLL = 0.4;
/** Story palette fades last this many beats, so a colour change reads as light, not a cut. */
const STORY_PALETTE_FADE = 2;
/** Tilt-shift left in the close shots: the miniature blur would hide the face the shot is about. */
const STORY_CLOSE_TILT = 0.15;
/** Motion trails share in Story: a moving camera turns full trails into a double image. */
const STORY_TRAILS = 0.3;
/** The partner hides when this close in front of the lens (metres), so it never fills the frame. */
const FOLLOWER_NEAR = 2.5;
/** In the orbit the lens is tucked in close to the pair, so the partner only hides right at the glass. */
const FOLLOWER_NEAR_ORBIT = 0.7;
/** Free space round the route when a scene does not say (metres). */
const ORBIT_RADIUS = 4;
/** Share of the duet lean left while the camera circles: the turn is the move, not the roll. */
const ORBIT_ROLL_KEEP = 0.35;

/** Story aim point: the lead, sliding to the middle of the pair as the duet forms. */
function storyFocus(
  lead: readonly [number, number, number],
  follower: Performer | null,
  duet: number,
): readonly [number, number, number] {
  if (!follower || duet <= 0) return lead;
  const t = 0.5 * duet;
  return [lerp(lead[0], follower.x, t), lead[1], lerp(lead[2], follower.z, t)];
}

function setStatus(text: string, isError = false): void {
  statusEl.textContent = text;
  statusEl.classList.toggle('error', isError);
}

const errorText = (err: unknown, fallback: string): string => (err instanceof Error ? err.message : fallback);

/** `persist: false` is for level mode, which plays with its own look and must not overwrite the user's. */
function update(patch: Partial<Settings>, persist = true): void {
  const before = settings;
  settings = sanitize({ ...settings, ...patch });
  if (city && settings.scene !== 'benthanh') cleanCity();
  if (storage && persist) saveSettings(storage, settings);
  if (settings.scene !== before.scene) view.setScene(scene());
  if (settings.aspect !== before.aspect || settings.resolution !== before.resolution) layout();
  if (settings.bpm !== before.bpm) {
    music.retempo(settings.bpm, beats);
    if (musicChoice === 'strudel') strudel.retempo();
  }
  if (settings.dancer !== before.dancer) view.setDancer(settings.dancer);
  if (settings.signs !== before.signs) view.setSigns(settings.signs);
  if (settings.quality !== before.quality) {
    gov.setMode(settings.quality);
    layout();
  }
  if (settings.director !== before.director) lastDirectorUi = 0;
  if (settings.songDance !== before.songDance || settings.danceStyle !== before.danceStyle) {
    lastDanceUi = 0;
    lastDanceText = '';
  }
  syncControls();
}

function setCamera(next: CameraAdjust): void {
  update({ cameras: { ...settings.cameras, [settings.scene]: next } });
}

// ---- Beat clock and music -------------------------------------------------------------------

/** Music time (seconds) at which the picture shows `b` beats. */
const secondsFor = (b: number): number => b * beatLength(settings.bpm) + music.beatOffset() + settings.syncMs / 1000;

/** Beats the picture shows now, read fresh from the music; null without music. */
function musicBeats(): number | null {
  // A recording takes the audio before the speaker delay, so it lines the picture up with that.
  const pos = music.position(!recording);
  return pos === null ? null : (pos - music.beatOffset() - settings.syncMs / 1000) / beatLength(settings.bpm);
}

/** Loads the chosen music if it is not loaded yet. Must run inside a user gesture the first time. */
async function ensureMusic(): Promise<void> {
  if (musicChoice === 'synth' && music.kind() !== 'synth') await music.useSynth(settings.bpm, settings.track, settings.stems);
  if (musicChoice === 'strudel' && !strudel.ready()) await strudel.render();
}

async function playMusicAt(b: number): Promise<void> {
  try {
    await ensureMusic();
    // A level may have started while the song loaded (first tap on "Play", then "Start"); it owns the
    // music now, and playing from the stale beat `b` would jump its clock past the count-in.
    if (game.active()) return;
    if (music.kind() !== 'none') await music.play(secondsFor(b));
  } catch (err) {
    setStatus(errorText(err, 'Could not play the music.'), true);
  }
}

/** Browsers only allow sound after a tap or key press; the first one starts the music. */
function unlockAudioOnce(): void {
  const events = ['pointerup', 'touchend', 'click', 'keydown'] as const;
  const start = (e: Event): void => {
    // The game's buttons start their own song; starting the old one too would race it.
    if (e.target instanceof Element && e.target.closest('[data-own-audio]')) return;
    // A level owns the music (it is silent on purpose behind the results card).
    if (game.active()) return;
    if (musicChoice !== 'synth' || music.isPlaying() || !playing) {
      if (music.isPlaying() || musicChoice !== 'synth') events.forEach((n) => document.removeEventListener(n, start, true));
      return;
    }
    void playMusicAt(beats).then(() => {
      if (music.isPlaying()) {
        events.forEach((n) => document.removeEventListener(n, start, true));
        setStatus('Music is playing.');
      }
    });
  };
  events.forEach((n) => document.addEventListener(n, start, true));
}

/** Level mode: the level's song from beat 0, whatever music was on before. */
async function startLevelSong(stillWanted: () => boolean): Promise<void> {
  if (!playing) setPlaying(true, false);
  stopMic();
  musicChoice = 'synth';
  songText = '';
  await music.useSynth(settings.bpm, settings.track, settings.stems);
  beats = 0;
  lastBeat = -1;
  if (stillWanted()) await music.play(secondsFor(0));
  syncControls();
}

/** After a level: the music the user had (their own song file too), from beat 1. Settings are already back. */
async function restoreSong(prev: SongSnapshot): Promise<void> {
  beats = 0;
  lastBeat = -1;
  setPlaying(prev.playing, false);
  const file = prev.choice === 'file' || prev.choice === 'strudel' ? prev.file : null;
  if (file) {
    music.restoreFile(file);
    musicChoice = prev.choice;
    songText = prev.text;
  } else if (prev.choice === 'none') {
    musicChoice = 'none';
    music.useNone();
  } else if (prev.choice === 'mic') {
    music.useNone();
    musicChoice = (await startMicEar()) ? 'mic' : 'none';
  } else {
    musicChoice = 'synth';
    await music.useSynth(settings.bpm, settings.track, settings.stems);
  }
  syncControls();
  const engineKind: MusicKind = musicChoice === 'strudel' ? 'file' : musicChoice === 'mic' ? 'none' : musicChoice;
  if (playing && engineKind === music.kind() && engineKind !== 'none') await music.play(secondsFor(0));
  setStatus(prev.choice === 'file' && !file ? 'Left the level. Pick your track again in the Music tab.' : 'Left the level.');
  syncControls();
}

async function chooseMusic(kind: MusicChoice): Promise<void> {
  if (kind === 'file') {
    // The song stays on this device: it is decoded in the browser and never uploaded.
    musicFile.click();
    syncControls();
    return;
  }
  if (kind !== 'mic') stopMic();
  musicChoice = kind;
  // Show the chosen source's panel now; rendering a song can take a moment.
  syncControls();
  if (kind === 'mic') {
    await chooseMic();
  } else if (kind === 'strudel') {
    music.useNone();
    songText = '';
    syncControls();
    await strudel.render();
  } else if (kind === 'none') {
    music.useNone();
    songText = '';
    setStatus('Music off.');
  } else {
    await music.useSynth(settings.bpm, settings.track, settings.stems);
    if (playing) await playMusicAt(beats);
    setStatus(`${TRACKS[settings.track].name} at ${settings.bpm} BPM.`);
  }
  syncControls();
}

/** Starts the room mic (asking for it the first time). False when it is blocked or missing. */
async function startMicEar(): Promise<boolean> {
  micEar ??= window.D4RAudio?.createEar() ?? null;
  if (!micEar) return false;
  live.reset();
  lastTempoFollow = 0;
  if (micEar.running && micEar.kind === 'mic') return true;
  return micEar.startMic();
}

function stopMic(): void {
  if (!micEar?.running) return;
  micEar.stop();
  live.reset();
  liveSample = null;
}

/** Music "Room mic": the engine goes quiet and the dancer and camera follow the room. */
async function chooseMic(): Promise<void> {
  music.useNone();
  songText = '';
  syncControls();
  setStatus('Asking for the microphone...');
  const ok = await startMicEar();
  // The user may have picked other music while the browser asked.
  if (musicChoice !== 'mic') {
    stopMic();
    return;
  }
  if (!ok) {
    musicChoice = 'none';
    const why = micEar ? micEar.error : 'The sound module did not load.';
    setStatus(why || 'The microphone is blocked. Allow it in the browser and pick Room mic again.', true);
    return;
  }
  if (!playing) setPlaying(true, false);
  setStatus('Listening to the room. The dance follows its tempo, kicks and drops move the camera.');
}

/** Every couple of seconds the clock takes the tempo the room is playing, once the ear has one. */
function followRoom(now: number): void {
  if (!micEar || recording || game.active() || now - lastTempoFollow < TEMPO_FOLLOW_MS) return;
  lastTempoFollow = now;
  const bpm = followTempo(settings.bpm, micEar.bpm, MIN_BPM, MAX_BPM);
  if (bpm !== null) update({ bpm }, false);
}

/** Swaps the built-in song on the same beat; each song also brings its own tempo. */
async function chooseTrack(id: TrackId): Promise<void> {
  if (id === settings.track) return;
  update({ track: id, bpm: TRACKS[id].suggestedBpm });
  if (music.kind() !== 'synth') {
    setStatus(`Picked ${TRACKS[id].name}, ${settings.bpm} BPM. Press play to listen.`);
    return;
  }
  setStatus(`Building ${TRACKS[id].name}...`);
  try {
    await music.setTrack(id, settings.stems);
    if (settings.track === id) setStatus(`${TRACKS[id].name} at ${settings.bpm} BPM.`);
  } catch (err) {
    setStatus(errorText(err, 'Could not build this track.'), true);
  }
}

async function loadSong(file: File): Promise<void> {
  setStatus('Reading the track and finding the beat...');
  try {
    const info = await music.useFile(file);
    stopMic();
    musicChoice = 'file';
    beats = 0;
    lastBeat = -1;
    update({ bpm: Math.min(MAX_BPM, Math.max(MIN_BPM, info.bpm)) });
    const sure = info.confidence >= 0.15 ? '' : ' The beat is unclear, try ÷2, ×2 or tap tempo.';
    songText = `${info.name}: ${settings.bpm} BPM, first beat at ${info.offset.toFixed(2)} s.`;
    if (playing) await music.play(0);
    setStatus(`Beat found: ${settings.bpm} BPM.${sure}`, sure !== '');
  } catch (err) {
    setStatus(errorText(err, 'Could not read this track.'), true);
  } finally {
    musicFile.value = '';
    syncControls();
  }
}

function scaleTempo(factor: number): void {
  const bpm = settings.bpm * factor;
  if (bpm < MIN_BPM || bpm > MAX_BPM) {
    setStatus(`BPM must be between ${MIN_BPM} and ${MAX_BPM}.`, true);
    return;
  }
  update({ bpm });
  setStatus(`Tempo set to ${settings.bpm} BPM.`);
}

// ---- Rendering ------------------------------------------------------------------------------

const PHONE_QUERY = '(max-width: 767.98px)';
/** Share of the phone screen height the picture may take; the rest stays for the controls. */
const PHONE_PICTURE_SHARE = 0.4;

/** Desktop: the stage height left for the picture once the header, the transport bar and the gaps are in. */
function stageRoomForPicture(): number {
  const cs = getComputedStyle(stage);
  const gap = Number.parseFloat(cs.rowGap) || 0;
  const head = stage.querySelector<HTMLElement>('.stage-head')?.offsetHeight ?? 0;
  const bar = stage.querySelector<HTMLElement>('.transport')?.offsetHeight ?? 0;
  const pads = (Number.parseFloat(cs.paddingTop) || 0) + (Number.parseFloat(cs.paddingBottom) || 0);
  // The song strip sits between picture and transport when a track with sections is loaded.
  const strip = stage.querySelector<HTMLElement>('.songbar');
  let song = 0;
  if (strip && strip.offsetParent !== null) {
    const ss = getComputedStyle(strip);
    song = strip.offsetHeight + (Number.parseFloat(ss.marginTop) || 0) + (Number.parseFloat(ss.marginBottom) || 0) + gap;
  }
  return stage.clientHeight - pads - head - bar - song - 2 * gap;
}

function fitViewport(): void {
  const out = OUTPUTS[settings.aspect];
  // The picture fills the screen area between the header and the transport bar.
  const box = screenEl.getBoundingClientRect();
  // On a phone the screen area hugs the picture, so its height cap comes from the window instead.
  const phone = window.matchMedia(PHONE_QUERY).matches;
  const pad = phone ? 0 : 12;
  const availW = Math.max(100, box.width - pad);
  const availH = Math.max(100, phone ? window.innerHeight * PHONE_PICTURE_SHARE : stageRoomForPicture() - pad);
  const scale = Math.min(availW / out.width, availH / out.height);
  const w = Math.floor(out.width * scale);
  viewport.style.width = `${w}px`;
  viewport.style.height = `${Math.floor(out.height * scale)}px`;
  // The transport bar lines up with the picture under it.
  stage.style.setProperty('--pic-w', `${w}px`);
}

let lastBacking = '';

function layout(): void {
  const out = OUTPUTS[settings.aspect];
  fitViewport();
  // Live preview draws at the picked resolution (or the screen's pixels); a clip keeps the exact output size.
  // The governor then lowers that on a struggling device; CSS keeps the on-screen size.
  const full = gov.recording
    ? out
    : previewSize(out, settings.resolution, viewport.getBoundingClientRect().width, window.devicePixelRatio);
  const k = gov.scale;
  const w = Math.round(full.width * k);
  const h = Math.round(full.height * k);
  const key = `${w}x${h}`;
  if (key === lastBacking) return;
  lastBacking = key;
  view.setSize(w, h);
}

/** The eye-candy moves that are on, in their fixed turn order. */
function camFxList(s: Settings): (typeof CAM_FX_IDS)[number][] {
  return CAM_FX_IDS.filter((id) => s.camFx[id]);
}

/** Snorricam: how tight the lock on the dancer is, against the plain vertigo close-up. */
const SNORRI_WIDEN = 0.85;
/** Crash zoom aims at the dancer's chest, this far above the ground. */
const CRASH_CHEST = 1.05;

const DEG = Math.PI / 180;

/** Camera moves from the music at the clock's beat, or null before the song is analysed. */
function heardMoves(clockBeats: number): ReactCamera | null {
  if (musicChoice === 'mic') return liveSample ? reactCamera(liveSample, settings.punch) : null;
  // The clock already carries the latency fix, so the file time is the same moment.
  const fileSeconds = clockBeats * beatLength(settings.bpm) + music.beatOffset();
  const heard = ear.sample(clockBeats, fileSeconds);
  return heard ? reactCamera(heard, settings.punch) : null;
}

function syncReactInfo(): void {
  const info = $('reactInfo');
  if (!settings.react) {
    info.textContent = 'Off: the camera punches on every beat instead.';
    return;
  }
  if (musicChoice === 'mic') {
    info.textContent = micEar?.running
      ? 'Listening to the room: its kicks, snares and drops move the camera.'
      : 'Room mic is off. Pick it again and allow the microphone.';
    return;
  }
  const heard = ear.summary();
  info.textContent =
    heard ?? (music.kind() === 'none' ? 'Press play and the camera works out the kicks, snares and drops of the song.' : 'Listening to the song...');
}

function renderAt(clockBeats: number): void {
  // Eye-candy moves run with the clock only, like the punch; a freeze or a speed ramp bends the
  // picture's own clock while the music keeps going.
  const camFx: CamFxFrame = playing
    ? camFxAt(clockBeats, { enabled: camFxList(settings), everyBars: settings.camFxEvery })
    : NO_CAM_FX;
  const b = camFx.hold ?? clockBeats + camFx.warp;
  const def = scene();
  const t = b * beatLength(settings.bpm);
  const aspect = outAspect();
  const mode = settings.motion;
  const dir = directorShot(b);

  const swView = swingView(highAmount(dir?.pose.high ?? 0));
  const swing = swingAt(t, {
    bpm: settings.bpm,
    moveFraction: settings.moveFraction,
    easePower: settings.easePower,
    shots: swView.shots,
    varied: settings.shots,
  });
  const vert = vertigoAt(t, settings.bpm, settings.vertigoBeats);
  const story = mode === 'story' ? storyAt(b) : null;

  // The miniature look: things in the set step at a film frame rate; camera and colour stay smooth.
  const sceneMini = settings.tiltShift[settings.scene];
  const mini = story ? sceneMini * lerp(1, STORY_CLOSE_TILT, story.close) : sceneMini;
  const stepped = (settings.stopMotion && mini > 0 && !(story && story.close > 0.5)) || comicOnTwos(settings.post);
  const setBeats =
    camFx.stepFps > 0
      ? stepBeats(b, settings.bpm, camFx.stepFps)
      : stepped
        ? stepBeats(b, settings.bpm, STOP_MOTION_FPS)
        : b;

  // Lead dancer follows the song's sections (or the picked style's own loop when off / mocap).
  const song = shownSong();
  const style = settings.danceStyle;
  const songChoreoOn = settings.songDance && !isMocapStyle(style);
  setMocapBpm(settings.bpm);
  if (songChoreoOn) loadSongMoves();
  let leadP: Performer;
  let followerP: Performer | null;
  if (songChoreoOn) {
    const leadSong = songPerformerAt(setBeats, def.route, 0, style, song);
    leadP = leadSong;
    followerP =
      story && settings.partner
        ? songPerformerAt(Math.max(0, setBeats - story.lag), def.route, def.followerLane, style, song)
        : null;
    showDanceChoreo(leadSong.choreo, song !== null, leadSong.move);
  } else {
    leadP = performerAt(setBeats, def.route, 0, style);
    followerP = story && settings.partner ? performerAt(Math.max(0, setBeats - story.lag), def.route, def.followerLane, style) : null;
  }

  // The director moves in units of the frame on screen: the wide set, the dancer close-up, or Story's blend.
  const closeHH = aspect >= 1 ? 1.7 : 2.3;
  const moveScale =
    mode === 'vertigo'
      ? closeHH
      : story
        ? lerp(swView.framing.halfHeight * STORY_WIDE_FRAME, closeHH, story.close)
        : swView.framing.halfHeight;
  const adj = dir ? directedAdjust(camera(), dir.pose, moveScale, Boolean(def.highAngle)) : camera();
  if (dir) showDirector(adj, dir);
  const wideF = adjustFraming(swView.framing, adj);
  const track = trackedSubject(def, b, style, songChoreoOn);
  let f = wideF;
  let minFov = settings.minFov;
  let maxFov = settings.maxFov;
  let autoMix = swing.mix;
  let shot: Shot = { vx: swing.shot.vx + adj.vx, vy: swing.shot.vy + adj.vy };
  let roll = 0;

  if (mode === 'vertigo') {
    f = vertigoFraming(track, aspect, adj);
    minFov = VERTIGO_FOV.min;
    maxFov = VERTIGO_FOV.max;
    autoMix = vert.mix;
    shot = { vx: adj.vx, vy: adj.vy };
    roll = rollAt(playing ? vert.mix : Number(manual.value), settings.rollDeg);
  } else if (story) {
    // Story never cuts on the beat: one slow lens curve, the frame locked on the dancer (the
    // pair in the duet), and a fixed shot angle that only straightens as the camera moves in.
    // Alone, the duet keeps its lean but the frame stays tight on the one dancer.
    const pair = followerP ? story.duet : 0;
    const focus = storyFocus(track, followerP, pair);
    const closeF = vertigoFraming(focus, aspect, adj, 1 + 0.34 * pair);
    const wideOnSubject = {
      halfHeight: wideF.halfHeight * STORY_WIDE_FRAME,
      centre: [focus[0], lerp(closeF.centre[1], wideF.centre[1], STORY_WIDE_LIFT), focus[2]] as const,
    };
    f = blendFraming(wideOnSubject, closeF, story.close);
    minFov = lerp(settings.minFov, VERTIGO_FOV.min, story.close);
    maxFov = lerp(settings.maxFov, VERTIGO_FOV.max, story.close);
    autoMix = story.mix;
    const base = swView.shots[0] ?? { vx: 0, vy: 0 };
    shot = { vx: base.vx * (1 - story.close) + adj.vx, vy: base.vy * (1 - story.close) + adj.vy };
    roll = rollAt(story.mix, settings.rollDeg) * story.duet * STORY_ROLL;
  }

  // Fresh visit, still paused: the opening frame holds the dancer big on the telephoto end, then
  // the first play cuts to the full move.
  if (!started && mode === 'swing') {
    f = blendFraming(f, vertigoFraming(track, aspect, adj, HERO_WIDEN), HERO_CLOSE);
    shot = { vx: adj.vx, vy: adj.vy };
  }

  // Snorricam: the frame locks on the dancer (bobbing with the step) and the world sways around them.
  if (camFx.follow > 0) {
    const lock = vertigoFraming(track, aspect, adj, SNORRI_WIDEN);
    const bobbed = { ...lock, centre: [lock.centre[0], lock.centre[1] + camFx.bob * lock.halfHeight, lock.centre[2]] as const };
    f = blendFraming(f, bobbed, camFx.follow);
    minFov = lerp(minFov, VERTIGO_FOV.min, camFx.follow);
    maxFov = lerp(maxFov, VERTIGO_FOV.max, camFx.follow);
    shot = { vx: lerp(shot.vx, adj.vx, camFx.follow), vy: lerp(shot.vy, adj.vy, camFx.follow) };
  }
  roll += camFx.roll;

  // The camera listens: kicks punch in, snares rock the frame, a drop throws it. Story keeps its
  // own scripted punch; without the analysis yet, the plain beat punch stands in.
  const moves = playing && settings.react && !story ? heardMoves(clockBeats) : null;
  if (moves) roll += moves.roll * DEG;

  const mix = playing ? autoMix : Number(manual.value);
  lastMix = mix;
  lastHalfHeight = f.halfHeight;

  const mover = def.mover;
  const moverZ = mover ? (settings.train ? trainZAt(setBeats, mover.trip) : mover.trip.stopZ) : null;
  const [x0, x1, y0, y1, z0, z1] = def.bounds;
  const bounds: Bounds =
    mover && moverZ !== null
      ? [x0, x1, y0, y1, Math.min(z0, moverZ - mover.length), Math.max(z1, moverZ + 0.5)]
      : [x0, x1, y0, y1, z0, z1];

  const flatPose = cameraPose({
    mix,
    minFovDeg: minFov,
    maxFovDeg: maxFov,
    halfHeight: f.halfHeight,
    aspect,
    centre: f.centre,
    shot,
    bounds,
  });
  // Story's duet: the whole rig circles the pair once and lands back on the plain pose.
  const orbitIn = story && settings.orbit ? story.orbitIn : 0;
  const pose =
    orbitIn > 0 && story
      ? orbitPose({
          pose: flatPose,
          pivot: f.centre,
          turns: story.orbit,
          weight: orbitIn,
          radius: def.orbitRadius ?? ORBIT_RADIUS,
          clearance: def.orbitClearance,
          halfHeight: f.halfHeight,
          bounds,
        })
      : { ...flatPose, yaw: 0 };
  if (orbitIn > 0) roll *= 1 - (1 - ORBIT_ROLL_KEEP) * orbitIn;

  const blend = paletteBlendAt(b, {
    everyBeats: story ? storyPaletteEvery(settings.paletteEvery) : settings.paletteEvery,
    fadeBeats: story ? STORY_PALETTE_FADE : DEFAULTS.paletteFade,
    start: settings.palette,
  });
  const selectiveColor = PALETTES[blend.from]?.id === 'noir-red';
  view.setColors(blendPalettes(PALETTES[blend.from], PALETTES[blend.to], blend.t));
  view.setMoverZ(moverZ);
  const fwd = orbitForward(pose.yaw);
  const followerDepth = followerP
    ? (followerP.x - pose.position[0]) * fwd[0] + (followerP.z - pose.position[2]) * fwd[2]
    : 0;
  const followerShown =
    followerP && followerDepth > lerp(FOLLOWER_NEAR, FOLLOWER_NEAR_ORBIT, orbitIn) ? followerP : null;
  view.setCast({
    lead: leadP,
    follower: followerShown,
    groundY: def.vertigo.subject[1],
    beats: setBeats,
    eye: { x: pose.position[0], z: pose.position[2], fx: fwd[0], fz: fwd[2] },
    extras: settings.extras,
  });

  // Lens tricks: the punch only runs with the clock, so a paused frame shows the plain framing.
  const punch = !playing ? 1 : story ? storyPunchAt(b, settings.punch) : moves ? moves.punch : punchAt(b, settings.punch);
  // Crash zoom: the crop lands on the dancer (only worked out for an un-turned camera).
  const focus = camFx.zoomPull > 0 && pose.yaw === 0 ? nearPlanePoint([track[0], track[1] + CRASH_CHEST, track[2]], pose.position, pose.near) : null;
  const zoomed = zoomFrustumToward(zoomFrustum(pose.frustum, punch), camFx.zoom, focus, camFx.zoomPull);
  const frustum = moves ? shiftFrustum(zoomed, moves.shakeX, moves.shakeY) : zoomed;
  view.render({ ...pose, frustum }, {
    roll,
    yaw: pose.yaw + panYaw(camFx.pan, frustum, pose.near),
    blurX: camFx.blurX,
    blurRadial: camFx.blurRadial,
    smear: camFx.smear,
    orbit: orbitIn,
    tiltShift: mini,
    noir: blend.noir,
    // The ghost flares with the clock only, like the punch.
    // Story has no beat ghost: it would flash a second image on every beat.
    echo: playing && !story ? noirEchoAt(b, blend.noir) : 0,
    selectiveColor,
    aimZ: f.centre[2],
    beats: setBeats,
    performance: cityFrame(clockBeats, aspect),
    post: story ? { ...settings.post, trails: settings.post.trails * STORY_TRAILS } : settings.post,
  });

  // Update the Story Act Title Card only when the act actually changes.
  if (story) {
    if (lastAct !== story.act) {
      lastAct = story.act;
      actNum.textContent = ROMAN[story.act];
      actTitle.textContent = ACT_TITLES[story.act];
    }
    actCard.classList.remove('hidden');
  } else if (lastAct !== -1) {
    lastAct = -1;
    actCard.classList.add('hidden');
  }

  // Song structure strip for the built-in track or a Strudel song with a form.
  if (song) {
    const at = sectionAt(song.sections, song.beats, clockBeats);
    songBar.show(song.key, song.sections, song.beats);
    if (!songShown) {
      songShown = true;
      layout();
    }
    songBar.update(clockBeats, at.index, `${at.section.name} · bar ${at.bar}/${at.bars}`);
    const text = `Section ${at.index + 1}/${song.sections.length}: ${at.section.name} (bar ${at.bar}/${at.bars})`;
    if (text !== lastSection) {
      lastSection = text;
      synthSectionEl.textContent = text;
    }
  } else if (lastSection !== '') {
    lastSection = '';
    synthSectionEl.textContent = '';
    songBar.hide();
    if (songShown) {
      songShown = false;
      layout();
    }
  }

  const wholeBeat = Math.floor(Math.max(0, b));
  if (playing && wholeBeat !== lastBeat) {
    lastBeat = wholeBeat;
    const strip = document.getElementById('beatStrip');
    if (strip) {
      const idx = ((wholeBeat % 4) + 4) % 4;
      Array.from(strip.children).forEach((el, i) => el.classList.toggle('on', i === idx));
    }
    beatDot.classList.add('on');
    requestAnimationFrame(() => beatDot.classList.remove('on'));
  }
}

let lastInfo = 0;

function frame(now: number): void {
  const rawMs = now - lastFrame;
  const dt = Math.min(0.1, rawMs / 1000);
  lastFrame = now;
  if (gov.tick(rawMs)) layout();
  if (now - lastInfo > 1000) {
    lastInfo = now;
    showQuality();
  }
  if (micEar?.running) {
    micEar.update(now);
    liveSample = musicChoice === 'mic' ? live.step(micEar, now / 1000) : null;
    if (liveSample) followRoom(now);
  }
  if (playing) beats = musicBeats() ?? beats + dt / beatLength(settings.bpm);
  // The room's kicks pull the dance onto its beat.
  if (playing && liveSample && micEar?.onset.BASS && !recording) beats = pullToKick(beats, true);
  // Dev only: QA scripts pin the clock to a beat so a grab shows exactly that moment.
  if (import.meta.env.DEV) {
    const pin = (window as unknown as { __dzPin?: number }).__dzPin;
    if (typeof pin === 'number' && Number.isFinite(pin)) beats = pin;
  }
  renderAt(beats);
  game.frame(beats);
  // Same task as the render: the canvas keeps no drawing buffer, so FAULT has to read it now.
  captureFault();
  recording?.rec.pushFrame();
  (window as unknown as { __dzBeat?: number }).__dzBeat = beats;
  // A song shorter than the clip loops back to its start, so the clip also ends on wall time.
  if (recording && (beats >= recording.endBeat || now >= recording.endAt)) void finishRecording();
  requestAnimationFrame(frame);
}

// ---- Recording ------------------------------------------------------------------------------

/** While recording, every control is locked so the clip keeps the length and tempo it started with. */
function setLocked(locked: boolean): void {
  const topRec = document.getElementById('topRec');
  const topRecLabel = document.getElementById('topRecLabel');
  if (topRec) topRec.dataset.recording = locked ? 'true' : 'false';
  if (topRecLabel) topRecLabel.textContent = locked ? 'REC' : 'Rec';
  document
    .querySelectorAll<HTMLButtonElement | HTMLInputElement | HTMLSelectElement>(
      '.panel button, .panel input, .panel select, .transport button',
    )
    .forEach((el) => {
      el.disabled = locked;
    });
  if (!locked) lockCameraSliders();
  // Recording renders at full size, whatever the governor picked for live preview.
  gov.setRecording(locked);
  syncIdleState();
  layout();
}

function showQuality(): void {
  const pct = Math.round(gov.scale * 100);
  const fps = Math.round(1000 / Math.max(1, gov.frameMs));
  const size = lastBacking.replace('x', ' × ');
  $('qualityInfo').textContent = `Rendering ${size} px (${pct}%) · about ${fps} fps`;
}

async function finishRecording(): Promise<void> {
  if (!recording) return;
  const { rec, name } = recording;
  recording = null;
  try {
    const { blob, ext } = await rec.stop();
    downloadBlob(blob, `${name}.${ext}`);
    setStatus(`Recording saved, ${(blob.size / 1e6).toFixed(1)} MB.`);
  } catch (err) {
    setStatus(errorText(err, 'Recording failed.'), true);
  } finally {
    setLocked(false);
    syncControls();
  }
}

async function startRecord(): Promise<void> {
  if (recording) return;
  try {
    if (!playing) setPlaying(true, false);
    beats = 0;
    lastBeat = -1;
    await playMusicAt(0);
    const withAudio = music.kind() !== 'none' ? music.stream() : null;
    // Full size before the stream starts, so the clip never changes resolution part way in.
    gov.setRecording(true);
    layout();
    const rec = startRecording(canvas, 60, withAudio);
    const seconds = settings.recordBeats * beatLength(settings.bpm);
    recording = {
      rec,
      endBeat: settings.recordBeats,
      endAt: performance.now() + seconds * 1000 + 500,
      name: `dolly-swing-${settings.scene}-${settings.bpm}bpm-${settings.aspect.replace(':', 'x')}`,
    };
    setLocked(true);
    setStatus(`Recording ${settings.recordBeats} beats${withAudio ? ' with music' : ''}...`);
  } catch (err) {
    gov.setRecording(false);
    layout();
    setStatus(errorText(err, 'Could not start recording.'), true);
  }
}

// ---- Controls -------------------------------------------------------------------------------

function setPlaying(next: boolean, withMusic = true): void {
  playing = next;
  if (next) started = true;
  if (!next) {
    setRange(manual, lastMix);
    music.pause();
  } else if (withMusic) {
    void playMusicAt(beats);
  }
  syncIdleState();
  syncControls();
}

/** Moves the picture (and the music, if it is playing) to beat `b`. */
function seekTo(b: number): void {
  beats = b;
  lastBeat = -1;
  lastAct = -1;
  if (playing && music.isPlaying()) void music.play(secondsFor(b));
}

function restart(): void {
  seekTo(0);
}

const metres = (v: number): string => `${v >= 0 ? '+' : ''}${v.toFixed(1)} m`;
const tilt = (v: number): string => `${v >= 0 ? '+' : ''}${Math.round(v * 100)}%`;

/** Camera sliders show `cam`: the user's own values, or the director's live ones while it drives. */
function showCamera(cam: CameraAdjust): void {
  const put = (id: string, value: number, text: string): void => {
    $<HTMLInputElement>(id).value = String(value);
    $(`${id}Out`).textContent = text;
  };
  put('camX', cam.x, metres(cam.x));
  put('camY', cam.y, metres(cam.y));
  put('camZ', cam.z, metres(cam.z));
  put('camFrame', cam.frame, `${Math.round(cam.frame * 100)}%`);
  put('camVx', cam.vx, tilt(cam.vx));
  put('camVy', cam.vy, tilt(cam.vy));
  paintRanges(document.querySelector('.cam-pos') ?? document);
}

/** Slider refresh while the director drives: often enough to look live, not every frame. */
const DIRECTOR_UI_MS = 120;
let lastDirectorUi = 0;
let lastDirectorText = '';

function showDirector(cam: CameraAdjust, dir: DirectorShot): void {
  const now = performance.now();
  if (now - lastDirectorUi < DIRECTOR_UI_MS) return;
  lastDirectorUi = now;
  showCamera(cam);
  const text = `Now shooting: ${dir.treatment.name}. The manual sliders follow the camera; turn the director off to drive yourself.`;
  if (text !== lastDirectorText) {
    lastDirectorText = text;
    $('directorInfo').textContent = text;
  }
}

let lastDanceUi = 0;
let lastDanceText = '';

function showDanceChoreo(c: SongChoreoResult, hasSongSections: boolean, clip: string | null): void {
  const now = performance.now();
  if (now - lastDanceUi < DIRECTOR_UI_MS) return;
  lastDanceUi = now;
  const prefix = hasSongSections ? 'Now dancing' : '32-bar flow';
  const text = `${prefix}: ${c.sectionName} · ${clip ?? c.moveName}.`;
  if (text !== lastDanceText) {
    lastDanceText = text;
    $('danceInfo').textContent = text;
  }
}

/** While the director drives (or a clip records), the camera sliders follow along and take no input. */
function lockCameraSliders(): void {
  const off = settings.director !== 'off' || recording !== null;
  for (const id of ['camX', 'camY', 'camZ', 'camFrame', 'camVx', 'camVy', 'camReset']) {
    ($(id) as HTMLInputElement | HTMLButtonElement).disabled = off;
  }
}

function syncControls(): void {
  const s = settings;
  const cam = camera();
  const def = scene();
  const setRange = (id: string, value: number, text: string): void => {
    $<HTMLInputElement>(id).value = String(value);
    $(`${id}Out`).textContent = text;
  };
  setRange('bpm', s.bpm, String(s.bpm));
  setRange('move', s.moveFraction, `${Math.round(s.moveFraction * 100)}%`);
  setRange('ease', s.easePower, s.easePower.toFixed(1));
  setRange('minFov', s.minFov, `${s.minFov.toFixed(1)}°`);
  setRange('maxFov', s.maxFov, `${s.maxFov}°`);
  setRange('sync', s.syncMs, `${s.syncMs > 0 ? '+' : ''}${s.syncMs} ms`);
  setRange('volume', volume, `${Math.round(volume * 100)}%`);
  $<HTMLSelectElement>('director').value = s.director;
  if (s.director === 'off') {
    showCamera(cam);
    lastDirectorText = '';
    $('directorInfo').textContent =
      'The camera changes angle with the music: low angle, high angle, push in, slide, off-centre vanishing point.';
  }
  lockCameraSliders();
  setRange('vertigoBeats', s.vertigoBeats, `${s.vertigoBeats} beats`);
  setRange('rollDeg', s.rollDeg, s.rollDeg > 0 ? `±${s.rollDeg}°` : 'off');
  setRange('punch', s.punch, s.punch > 0 ? `${Math.round(s.punch * 100)}%` : 'off');
  for (const id of CAM_FX_IDS) $<HTMLInputElement>(`camFx-${id}`).checked = s.camFx[id];
  $<HTMLSelectElement>('camFxEvery').value = String(s.camFxEvery);
  const fxOn = camFxList(s);
  $('camFxInfo').textContent = fxOn.length
    ? `Taking turns: ${fxOn.map((id) => CAM_FX_LABELS[id]).join(', ')}.`
    : 'All off. Turn one on and it fires at the end of every phrase while the music plays.';
  const mini = s.tiltShift[s.scene];
  setRange('tiltShift', mini, mini > 0 ? `${Math.round(mini * 100)}%` : 'off');
  $<HTMLInputElement>('stopMotion').checked = s.stopMotion;
  $('stopMotionWrap').classList.toggle('hidden', mini <= 0);
  const high = Boolean(def.highAngle) && s.highAngle[s.scene];
  $('angleWrap').classList.toggle('hidden', !def.highAngle);
  $('angleEye').setAttribute('aria-pressed', String(!high));
  $('angleHigh').setAttribute('aria-pressed', String(high));

  const isSwing = s.motion === 'swing';
  const isVertigo = s.motion === 'vertigo';
  const isStory = s.motion === 'story';
  $('modeSwing').setAttribute('aria-pressed', String(isSwing));
  $('modeVertigo').setAttribute('aria-pressed', String(isVertigo));
  $('modeStory').setAttribute('aria-pressed', String(isStory));
  $<HTMLInputElement>('partner').checked = s.partner;
  $<HTMLInputElement>('extras').checked = s.extras;
  $('partnerWrap').classList.toggle('hidden', !isStory);
  $<HTMLInputElement>('orbit').checked = s.orbit;
  $('orbitWrap').classList.toggle('hidden', !isStory);
  $('vertigoWrap').classList.toggle('hidden', isSwing);
  $('modeHint').textContent = isStory
    ? 'A 64-beat story in 4 acts: from the wide shot in close on the moving dancer, a shadow catches up for a duet with a zolly roll, then it all fades into the night.'
    : isVertigo
      ? 'The camera tracks the dancer along the set; the subject keeps its size while the background stretches.'
      : 'The original cut: flat to wide perspective on every beat, with the dancer moving through the space.';
  if (!isStory) actCard.classList.add('hidden');

  $('manualOut').textContent = `${Math.round(Number(manual.value) * 100)}%`;
  $<HTMLInputElement>('shots').checked = s.shots;
  const train = $<HTMLInputElement>('train');
  train.checked = s.train;
  train.closest('label')?.classList.toggle('hidden', !def.mover);
  $('moverLabel').textContent = def.mover?.label ?? '';
  $<HTMLSelectElement>('scene').value = s.scene;
  $<HTMLSelectElement>('danceStyle').value = s.danceStyle;
  $<HTMLInputElement>('songDance').checked = s.songDance;
  if (!s.songDance) {
    lastDanceText = '';
    $('danceInfo').textContent = 'Off: repeats one 8-bar routine of the selected style.';
  } else if (isMocapStyle(s.danceStyle)) {
    lastDanceText = '';
    $('danceInfo').textContent = 'Mocap medleys play their captured clips; pick another style to follow the song.';
  } else {
    lastDanceUi = 0;
  }
  $<HTMLSelectElement>('dancer').value = s.dancer;
  $<HTMLSelectElement>('resolution').value = s.resolution;
  $<HTMLSelectElement>('quality').value = s.quality;
  postPanel.sync(s.post);
  signInputs.sync(s.signs);
  $<HTMLSelectElement>('palette').value = String(s.palette);
  const look = currentLook(s);
  for (const b of $('lookGrid').querySelectorAll<HTMLButtonElement>('button')) b.setAttribute('aria-pressed', String(b.dataset.look === look));
  const picked = LOOKS.find((l) => l.id === look);
  $('lookDesc').textContent = picked ? picked.desc : 'Your own mix. Pick a look to start over from one.';
  $<HTMLInputElement>('react').checked = s.react;
  syncReactInfo();
  const every = $<HTMLSelectElement>('paletteEvery');
  every.value = String(s.paletteEvery);
  // Film looks (Noir / Noir Red) hold for good, so the colour cycle has nothing to do.
  every.disabled = isFilm(s.palette);
  document.querySelectorAll<HTMLButtonElement>('#aspectSeg [data-aspect]').forEach((btn) =>
    btn.setAttribute('aria-pressed', String(btn.dataset.aspect === s.aspect)),
  );
  $<HTMLSelectElement>('recordBeats').value = String(s.recordBeats);
  musicSelect.value = musicChoice;
  $('songWrap').classList.toggle('hidden', musicChoice !== 'file');
  $('trackWrap').classList.toggle('hidden', musicChoice !== 'synth');
  $('strudelWrap').classList.toggle('hidden', musicChoice !== 'strudel');
  $('micWrap').classList.toggle('hidden', musicChoice !== 'mic');
  $<HTMLSelectElement>('track').value = s.track;
  $<HTMLSelectElement>('stems').value = s.stems;
  const t = TRACKS[s.track];
  $('trackInfo').textContent = `${t.genre}, ${t.beats / 4} bars, best around ${t.suggestedBpm} BPM.`;
  $('songInfo').textContent = songText;
  $('pick').textContent = songText ? 'Change track' : 'Pick a track';
  $('modeMove').setAttribute('aria-pressed', String(dragMode === 'move'));
  $('modeTurn').setAttribute('aria-pressed', String(dragMode === 'turn'));
  playBtn.dataset.state = playing ? 'playing' : 'paused';
  playBtn.setAttribute('aria-label', playing ? 'Pause' : 'Play');
  $('bpmBadge').textContent = String(s.bpm);
  const topBpm = document.getElementById('topBpm');
  if (topBpm) topBpm.textContent = String(s.bpm);
  const topAspect = document.getElementById('topAspect');
  if (topAspect) topAspect.textContent = s.aspect;
  paintRanges(document);
  manualWrap.classList.toggle('hidden', playing);
  $('bigPlay').classList.toggle('hidden', started || recording !== null);
}

/** Copies a link that opens this setup; falls back to showing the link when the clipboard is blocked. */
async function copyShareLink(): Promise<void> {
  const url = shareUrl(window.location.href, settings);
  const info = $('shareInfo');
  try {
    await navigator.clipboard.writeText(url);
    info.textContent = 'Link copied. Anyone who opens it gets this exact shot.';
  } catch {
    info.textContent = url;
    const range = document.createRange();
    range.selectNodeContents(info);
    window.getSelection()?.removeAllRanges();
    window.getSelection()?.addRange(range);
    setStatus('The browser blocked the clipboard: the link is selected below, copy it by hand.');
  }
}

/** Saves the frame on screen as a binary glTF. */
async function downloadGlb(): Promise<void> {
  const btn = $<HTMLButtonElement>('exportGlb');
  const info = $('glbInfo');
  btn.disabled = true;
  try {
    const glb = await view.exportGlb();
    downloadBlob(new Blob([glb], { type: 'model/gltf-binary' }), glbName(settings.scene, settings.dancer, beats));
    info.textContent = `Saved ${(glb.byteLength / 1048576).toFixed(1)} MB. Colours come out flat (unlit), like on screen.`;
  } catch (err) {
    console.error('glTF export failed', err);
    setStatus('Could not build the 3D file. Try again, or reload the page.');
  } finally {
    btn.disabled = false;
  }
}

function tap(): void {
  const now = performance.now() / 1000;
  taps = [...taps.slice(-7), now];
  const bpm = bpmFromTaps(taps);
  if (bpm === null) return;
  update({ bpm });
  // With a song playing, the tap also marks where the beat falls.
  const pos = music.position();
  if (musicChoice === 'file' && pos !== null) {
    const len = beatLength(settings.bpm);
    const offset = (((pos - settings.syncMs / 1000) % len) + len) % len;
    music.setSongGrid({ bpm: settings.bpm, offset });
  }
  setStatus(`Tapped: ${bpm} BPM`);
}

function bindCamera(): void {
  const camRange = (id: string, key: keyof CameraAdjust): void => {
    $<HTMLInputElement>(id).addEventListener('input', (e) =>
      setCamera({ ...camera(), [key]: Number((e.target as HTMLInputElement).value) }),
    );
  };
  camRange('camX', 'x');
  camRange('camY', 'y');
  camRange('camZ', 'z');
  camRange('camFrame', 'frame');
  camRange('camVx', 'vx');
  camRange('camVy', 'vy');
  $('camReset').addEventListener('click', () => setCamera(NEUTRAL_ADJUST));
  const directorSel = $<HTMLSelectElement>('director');
  directorSel.addEventListener('change', () => {
    const v = directorSel.value as DirectorMode;
    if (DIRECTOR_MODES.includes(v)) update({ director: v });
  });
  const setHigh = (on: boolean) => () => update({ highAngle: { ...settings.highAngle, [settings.scene]: on } });
  $('angleEye').addEventListener('click', setHigh(false));
  $('angleHigh').addEventListener('click', setHigh(true));
  $('modeMove').addEventListener('click', () => {
    dragMode = 'move';
    syncControls();
  });
  $('modeTurn').addEventListener('click', () => {
    dragMode = 'turn';
    syncControls();
  });
  attachCameraControls({
    element: canvas,
    get: () => ({ adjust: camera(), halfHeight: lastHalfHeight }),
    set: setCamera,
    mode: () => dragMode,
    // Dragging would fight the director, so the picture only takes the hand while it is off.
    enabled: () => recording === null && !game.active() && settings.director === 'off',
  });
}

function bindMusic(): void {
  musicSelect.addEventListener('change', () => void chooseMusic(musicSelect.value as MusicChoice));
  const trackSel = $<HTMLSelectElement>('track');
  trackSel.replaceChildren(...TRACK_IDS.map((id) => new Option(TRACKS[id].name, id)));
  trackSel.addEventListener('change', () => {
    if (isTrackId(trackSel.value)) void chooseTrack(trackSel.value);
  });
  const stemsSel = $<HTMLSelectElement>('stems');
  stemsSel.addEventListener('change', () => {
    if (!isStems(stemsSel.value)) return;
    update({ stems: stemsSel.value });
    music.setStems(stemsSel.value);
    setStatus(stemsSel.value === 'beat' ? 'Drums only.' : 'Full mix.');
  });
  musicFile.addEventListener('change', () => {
    const file = musicFile.files?.[0];
    if (file) void loadSong(file);
  });
  $('pick').addEventListener('click', () => musicFile.click());
  $('half').addEventListener('click', () => scaleTempo(0.5));
  $('double').addEventListener('click', () => scaleTempo(2));
  $<HTMLInputElement>('volume').addEventListener('input', (e) => {
    volume = Number((e.target as HTMLInputElement).value);
    music.setVolume(volume);
    syncControls();
  });
  $<HTMLInputElement>('sync').addEventListener('input', (e) => update({ syncMs: Number((e.target as HTMLInputElement).value) }));
}

/** What the MIDI status line says. */
function midiText(m: D4RMidi<MidiTarget>): string {
  if (m.state === 'unsupported') return 'This browser has no Web MIDI. Try Chrome or Edge.';
  if (m.state === 'denied') return 'MIDI is blocked. Allow it in the browser settings.';
  if (m.state === 'off') return `Pads 1-${LOOKS.length} pick the looks, knobs drive the zoom, glow, ink, comic and scene.`;
  if (m.inputs === 0) return 'Connected, but no MIDI device is plugged in.';
  const knobs = Object.entries(m.map).map(([cc, t]) => `CC ${cc} ${MIDI_TARGET_NAMES[t]}`);
  const next = MIDI_TARGETS.find((t) => !Object.values(m.map).includes(t));
  const map = knobs.length ? ` Knobs: ${knobs.join(', ')}.` : '';
  const hint = next ? ` Turn a new knob to give it ${MIDI_TARGET_NAMES[next]}.` : '';
  const last = m.last ? ` Last: ${m.last}.` : '';
  return `${m.inputs === 1 ? 'One device' : `${m.inputs} devices`} on.${map}${hint}${last}`;
}

/** A MIDI controller plays the picture: pads pick the looks, knobs drive zoom, glow, ink, comic and the scene. */
function bindMidi(): void {
  const btn = $<HTMLButtonElement>('midiConnect');
  const forget = $<HTMLButtonElement>('midiForget');
  const info = $('midiInfo');
  const api = window.D4RMidi;
  if (!api) {
    btn.disabled = true;
    forget.disabled = true;
    info.textContent = 'The MIDI module did not load.';
    return;
  }
  // Knobs send many values a frame; only the newest per knob is applied, once a frame.
  const pending = new Map<MidiTarget, number>();
  let queued = false;
  const free = (): boolean => recording === null && !game.active();
  const flush = (): void => {
    queued = false;
    if (free()) for (const [target, value] of pending) update(knobPatch(target, value, settings));
    pending.clear();
  };
  const midi = api.createMidi<MidiTarget>({
    storageKey: 'd4r_midi_dollyzoom_v1',
    targets: MIDI_TARGETS,
    onPad: (pad) => {
      if (free()) update(padPatch(pad, settings));
    },
    onCC: (target, value) => {
      pending.set(target, value);
      if (!queued) {
        queued = true;
        requestAnimationFrame(flush);
      }
    },
    onChange: (m) => {
      info.textContent = midiText(m);
      btn.setAttribute('aria-pressed', String(m.state === 'on'));
      btn.textContent = m.state === 'on' ? 'MIDI on' : 'Connect MIDI';
    },
  });
  info.textContent = midiText(midi);
  btn.addEventListener('click', () => void midi.enable());
  forget.addEventListener('click', () => {
    midi.forget();
    info.textContent = midiText(midi);
  });
}

function bind(): void {
  $('citySet').addEventListener('click', () => {
    if (recording || game.active()) return;
    if (city) { cleanCity(); return; }
    if (playing) setPlaying(false);
    seekTo(0);
    update({scene:'benthanh', dancer:'rat', danceStyle:'rat', motion:'swing', songDance:false,
      palette:PALETTES.findIndex(p=>p.id==='noir-red'), paletteEvery:0, director:'off', highAngle:{...settings.highAngle,benthanh:false}}, false);
    city = createLink();
    $('cityPanel').hidden = false;
    $('citySet').setAttribute('aria-expanded','true');
    $<HTMLAnchorElement>('eyeFeed').href = '/theeye/?conductor='+city.id;
    $<HTMLAnchorElement>('decayFeed').href = '/?conductor='+city.id;
    setPlaying(true);
  });
  $('cityCut').onclick = () => { if (city && !recording) cutBeat = Math.floor(beats)+1; };
  $('cityClean').onclick = () => { if (!recording) cleanCity(); };
  const jump = $<HTMLSelectElement>('cityCue');
  jump.onchange = () => {
    if (city && !recording && jump.value !== '') {
      trackedBeat = cutBeat = -Infinity;
      seekTo(Number(jump.value));
    }
    jump.value = '';
  };
  $('cityLag').oninput = () => {
    $('lagValue').textContent = $<HTMLInputElement>('cityLag').value+' beat';
  };
  const palette = $<HTMLSelectElement>('palette');
  palette.replaceChildren(...PALETTES.map((p, i) => new Option(p.name, String(i))));
  $<HTMLSelectElement>('scene').replaceChildren(...SCENE_IDS.map((id) => new Option(SCENES[id].name, id)));
  $<HTMLSelectElement>('danceStyle').replaceChildren(...DANCE_STYLES.map((st) => new Option(st.name, st.id)));
  $<HTMLSelectElement>('dancer').replaceChildren(...DANCER_IDS.map((id) => new Option(DANCER_NAMES[id], id)));
  $<HTMLSelectElement>('dancer').addEventListener('change', (e) => {
    const id = (e.target as HTMLSelectElement).value;
    if (isDancerId(id)) update({ dancer: id });
  });
  $<HTMLSelectElement>('resolution').addEventListener('change', (e) => {
    const r = (e.target as HTMLSelectElement).value;
    if ((RESOLUTIONS as readonly string[]).includes(r)) update({ resolution: r as Resolution });
  });
  $<HTMLSelectElement>('quality').addEventListener('change', (e) => {
    const q = (e.target as HTMLSelectElement).value;
    if ((QUALITIES as readonly string[]).includes(q)) update({ quality: q as Quality });
  });
  const panelEl = document.querySelector<HTMLElement>('.panel');
  if (panelEl) initTabs(panelEl);
  const onRange = (id: string, key: keyof Settings): void => {
    $<HTMLInputElement>(id).addEventListener('input', (e) => update({ [key]: Number((e.target as HTMLInputElement).value) }));
  };
  onRange('bpm', 'bpm');
  onRange('move', 'moveFraction');
  onRange('ease', 'easePower');
  onRange('minFov', 'minFov');
  onRange('maxFov', 'maxFov');
  manual.addEventListener('input', syncControls);
  onRange('vertigoBeats', 'vertigoBeats');
  onRange('rollDeg', 'rollDeg');
  onRange('punch', 'punch');
  for (const id of CAM_FX_IDS) {
    $<HTMLInputElement>(`camFx-${id}`).addEventListener('change', (e) =>
      update({ camFx: { ...settings.camFx, [id]: (e.target as HTMLInputElement).checked } }),
    );
  }
  $<HTMLSelectElement>('camFxEvery').addEventListener('change', (e) =>
    update({ camFxEvery: Number((e.target as HTMLSelectElement).value) }),
  );
  $<HTMLInputElement>('tiltShift').addEventListener('input', (e) =>
    update({ tiltShift: { ...settings.tiltShift, [settings.scene]: Number((e.target as HTMLInputElement).value) } }),
  );
  const setMotion = (motion: Motion): void => update({ motion });
  $('modeSwing').addEventListener('click', () => setMotion('swing'));
  $('modeVertigo').addEventListener('click', () => setMotion('vertigo'));
  $('modeStory').addEventListener('click', () => setMotion('story'));
  $<HTMLInputElement>('shots').addEventListener('change', (e) => update({ shots: (e.target as HTMLInputElement).checked }));
  $<HTMLInputElement>('train').addEventListener('change', (e) => update({ train: (e.target as HTMLInputElement).checked }));
  $<HTMLInputElement>('orbit').addEventListener('change', (e) =>
    update({ orbit: (e.target as HTMLInputElement).checked }),
  );
  $<HTMLInputElement>('partner').addEventListener('change', (e) =>
    update({ partner: (e.target as HTMLInputElement).checked }),
  );
  $<HTMLInputElement>('extras').addEventListener('change', (e) =>
    update({ extras: (e.target as HTMLInputElement).checked }),
  );
  $<HTMLInputElement>('stopMotion').addEventListener('change', (e) =>
    update({ stopMotion: (e.target as HTMLInputElement).checked }),
  );
  $<HTMLSelectElement>('scene').addEventListener('change', (e) => update({ scene: (e.target as HTMLSelectElement).value as SceneId }));
  $<HTMLSelectElement>('danceStyle').addEventListener('change', (e) =>
    update({ danceStyle: (e.target as HTMLSelectElement).value as DanceStyle }),
  );
  $<HTMLInputElement>('songDance').addEventListener('change', (e) =>
    update({ songDance: (e.target as HTMLInputElement).checked }),
  );
  palette.addEventListener('change', () => update({ palette: Number(palette.value) }));
  $('lookGrid').replaceChildren(
    ...LOOKS.map((look) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.look = look.id;
      b.textContent = look.name;
      b.title = look.desc;
      b.setAttribute('aria-pressed', 'false');
      b.addEventListener('click', () => update(lookPatch(look.id, settings)));
      return b;
    }),
  );
  $<HTMLInputElement>('react').addEventListener('change', (e) => update({ react: (e.target as HTMLInputElement).checked }));
  $<HTMLSelectElement>('paletteEvery').addEventListener('change', (e) => update({ paletteEvery: Number((e.target as HTMLSelectElement).value) }));
  document.querySelectorAll<HTMLButtonElement>('#aspectSeg [data-aspect]').forEach((btn) =>
    btn.addEventListener('click', () => update({ aspect: btn.dataset.aspect as Aspect })),
  );
  $('shareLink').addEventListener('click', () => void copyShareLink());
  $('exportGlb').addEventListener('click', () => void downloadGlb());
  $<HTMLSelectElement>('recordBeats').addEventListener('change', (e) => update({ recordBeats: Number((e.target as HTMLSelectElement).value) }));
  playBtn.addEventListener('click', () => setPlaying(!playing));
  $('bigPlay').addEventListener('click', () => setPlaying(true));
  $('restart').addEventListener('click', restart);
  $('tap').addEventListener('click', tap);
  $('record').addEventListener('click', () => void startRecord());
  const d4rShell = document.getElementById('d4rShell');
  const appMain = document.getElementById('appMain');
  const topPanel = document.getElementById('topPanel');
  const d4rUnhide = document.getElementById('d4rUnhide');
  let panelOpen = true;
  let uiHidden = false;
  const syncIdle = () => {
    idleWatcher?.setEnabled(playing && !uiHidden && !panelOpen && !recording);
  };
  syncIdleState = syncIdle;
  const idleWatcher = window.D4RIdle?.createIdleWatcher({
    delayMs: 4000,
    enabled: false,
    keep: ['.d4r-topbar', '.transport', '.songbar', '.panel'],
    onChange: (isIdle) => d4rShell?.classList.toggle('is-idle', isIdle),
  });
  const syncShellUi = () => {
    appMain?.classList.toggle('panel-hidden', !panelOpen);
    topPanel?.setAttribute('aria-pressed', String(panelOpen));
    d4rShell?.classList.toggle('is-ui-hidden', uiHidden);
    d4rUnhide?.classList.toggle('hidden', !uiHidden);
    syncIdle();
    layout();
  };
  const takeSnapshot = () => {
    renderAt(beats);
    captureFault();
    void snapshotCanvas(
      canvas,
      `d4r-003-dollyzoom-${settings.scene}-${settings.aspect.replace(':', 'x')}.png`,
    ).then((ok) => {
      if (ok) setStatus('Snapshot saved.');
    });
  };
  document.getElementById('topRec')?.addEventListener('click', () => void startRecord());
  document.getElementById('topSnap')?.addEventListener('click', takeSnapshot);
  topPanel?.addEventListener('click', () => { panelOpen = !panelOpen; syncShellUi(); });
  document.getElementById('topHide')?.addEventListener('click', () => { uiHidden = true; syncShellUi(); });
  d4rUnhide?.addEventListener('click', () => { uiHidden = false; syncShellUi(); });
  bindCamera();
  bindMusic();
  bindMidi();
  bindRangeFill(document.querySelector('.panel') ?? document.body);
  window.addEventListener('resize', layout);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && recording) {
      // rAF stops in a hidden tab, so the clip would freeze; cut it short instead of saving a broken one.
      const { rec } = recording;
      recording = null;
      rec.stop().catch(() => undefined);
      setLocked(false);
      setStatus('Recording cancelled because the tab was hidden. Keep the tab open while recording.', true);
    }
  });
  // A mouse click should not park focus on a small toggle, so Space keeps playing and pausing.
  document.addEventListener('click', (e) => {
    if (e.detail === 0) return;
    const hit = (e.target as HTMLElement).closest<HTMLElement>('.seg button, .look-grid button, .songbar-seg, .transport button');
    hit?.blur();
  });
  window.addEventListener('keydown', (e) => {
    if (e.altKey && !e.ctrlKey && !e.metaKey) {
      if (e.code === 'Digit1') { location.href = '/'; return; }
      if (e.code === 'Digit2') { location.href = '/theeye/'; return; }
      if (e.code === 'Digit3') { location.href = '/dollyzoom/'; return; }
    }
    if (e.key === 'Escape' && uiHidden) { uiHidden = false; syncShellUi(); return; }
    if (game.handleKey(e)) return;
    const target = e.target as HTMLElement;
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || recording) return;
    if (target.closest('button, select, input, textarea, a, [popover]')) return;
    if (e.code === 'Space') {
      e.preventDefault();
      setPlaying(!playing);
    } else if (e.code === 'KeyT') {
      tap();
    } else if (e.code === 'KeyD') {
      panelOpen = !panelOpen; syncShellUi();
    } else if (e.code === 'KeyH') {
      uiHidden = !uiHidden; syncShellUi();
    } else if (e.code === 'KeyS') {
      takeSnapshot();
    } else if (e.code === 'KeyV') {
      void startRecord();
    } else if (e.code === 'KeyF') {
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
      else void document.documentElement.requestFullscreen?.().catch(() => {});
    } else if (e.key === '?') {
      (document.getElementById('help') as HTMLElement & { togglePopover?: () => void })?.togglePopover?.();
    }
  });
}

view.setDancer(settings.dancer);
view.setSigns(settings.signs);
view.setScene(scene());
bind();
// The paused opening frame is the telephoto end of the move: the dancer large, the street flat behind.
// Set it before syncControls so the slider and its % label agree from the first frame.
setRange(manual, 0);
syncControls();
layout();
unlockAudioOnce();
// The big play button already says what to do; the status line stays quiet until there is news.
setStatus(sharedSetup ? 'Opened a shared setup.' : '');
requestAnimationFrame((now) => {
  lastFrame = now;
  frame(now);
});
