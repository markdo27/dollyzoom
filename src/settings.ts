// User settings: defaults, validation of anything read back from localStorage.
import { DEFAULTS, type Aspect } from './config';
import { MAX_BPM, MIN_BPM } from './timeline';
import { PALETTES } from './palette';
import { SCENE_IDS, type SceneId } from './scenes/ids';
import { MAX_PUNCH, MAX_ROLL_DEG } from './lens-fx';
import { CAM_FX_EVERY, CAM_FX_IDS, type CamFxId } from './cam-fx';
import { sanitizeAdjust, type CameraAdjust } from './camera-adjust';
import { DANCE_STYLE_IDS, type DanceStyle } from './dance';
import { DEFAULT_POST, sanitizePost, type PostSettings } from './post-settings';
import { sanitizeSigns } from './sign-text';
import { DANCER_IDS, DEFAULT_DANCER, type DancerId } from './scenes/person';
import { DEFAULT_RESOLUTION, RESOLUTIONS, type Resolution } from './backing';
import { DEFAULT_DIRECTOR, DIRECTOR_MODES, type DirectorMode } from './director';
import { DEFAULT_STEMS, DEFAULT_TRACK, TRACK_IDS, type Stems, type TrackId } from './audio/tracks';

/** Preview render size: auto scales down when frames run long; recording is always full size. */
export type Quality = 'auto' | 'high' | 'low';
export const QUALITIES: readonly Quality[] = ['auto', 'high', 'low'];

export type Motion = 'swing' | 'vertigo' | 'story';
export const MOTIONS: readonly Motion[] = ['swing', 'vertigo', 'story'];

export interface Settings {
  /** Beat swing (flat <-> wide), slow vertigo push-pull, or 4-act story. */
  readonly motion: Motion;
  /** Choreography vibe for the travelling dancer. */
  readonly danceStyle: DanceStyle;
  /** Adapt dance moves to the song's sections (intro, build, main, break, outro) with smooth flow. */
  readonly songDance: boolean;
  /** Which dancer model performs. */
  readonly dancer: DancerId;
  /** Beats per vertigo push and pull. */
  readonly vertigoBeats: number;
  /** Zolly: how far the camera turns about its axis during a vertigo cycle, degrees each way. */
  readonly rollDeg: number;
  /** Zoom punch on every beat, as a crop fraction (0 = off). */
  readonly punch: number;
  /** Eye-candy camera moves that take turns at the end of each phrase. */
  readonly camFx: Readonly<Record<CamFxId, boolean>>;
  /** Bars between two eye-candy moves. */
  readonly camFxEvery: number;
  /** Tilt-shift miniature strength per scene, 0 (off) to 1. */
  readonly tiltShift: Readonly<Record<SceneId, number>>;
  /** With the miniature on, the moving things step at a stop-motion frame rate. */
  readonly stopMotion: boolean;
  /** Story mode: the shadow partner who follows and joins the duet. */
  readonly partner: boolean;
  /** Locals: the secondary characters who live in each scene and react to the dancer. */
  readonly extras: boolean;
  /** Story mode: the camera circles the pair once (360 orbit) during the duet. */
  readonly orbit: boolean;
  /** Raised camera per scene, for scenes that offer one. */
  readonly highAngle: Readonly<Record<SceneId, boolean>>;
  readonly bpm: number;
  readonly moveFraction: number;
  readonly easePower: number;
  readonly minFov: number;
  readonly maxFov: number;
  readonly shots: boolean;
  readonly palette: number;
  readonly paletteEvery: number;
  readonly train: boolean;
  readonly aspect: Aspect;
  readonly recordBeats: number;
  readonly scene: SceneId;
  /** Camera placement per scene. */
  readonly cameras: Readonly<Record<SceneId, CameraAdjust>>;
  /** Auto director: moves the camera through shot treatments with the music, on top of `cameras`. */
  readonly director: DirectorMode;
  /** Shifts the picture against the music, milliseconds (positive = picture later). */
  readonly syncMs: number;
  /** Post Process tab. */
  readonly post: PostSettings;
  /** Text on the four city sign slots. */
  readonly signs: readonly string[];
  /** Live preview resolution (recording always uses the exact output size). */
  readonly resolution: Resolution;
  readonly quality: Quality;
  /** The camera listens to the music: kicks punch in, snares roll, drops throw the frame. */
  readonly react: boolean;
  /** Built-in song, and whether it plays in full or drums only. */
  readonly track: TrackId;
  readonly stems: Stems;
}

const num = (v: unknown, lo: number, hi: number, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;

/** The street is the scene that reads as a toy town; the others start without it. */
const TILT_SHIFT_DEFAULTS: Readonly<Record<SceneId, number>> = {
  street: 0.7,
  corridor: 0,
  station: 0,
  rooftop: 0,
  alley: 0,
  cybercity: 0,
  market: 0,
  tube: 0,
  benthanh: 0,
  workshop: 0,
};

function sanitizeTiltShift(raw: unknown): Record<SceneId, number> {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return Object.fromEntries(
    SCENE_IDS.map((id) => [id, Math.round(num(r[id], 0, 1, TILT_SHIFT_DEFAULTS[id]) * 100) / 100]),
  ) as Record<SceneId, number>;
}

function sanitizeCamFx(raw: unknown): Record<CamFxId, boolean> {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return Object.fromEntries(CAM_FX_IDS.map((id) => [id, r[id] === true])) as Record<CamFxId, boolean>;
}

function sanitizeHighAngle(raw: unknown): Record<SceneId, boolean> {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return Object.fromEntries(SCENE_IDS.map((id) => [id, r[id] === true])) as Record<SceneId, boolean>;
}

export const DEFAULT_SETTINGS: Settings = {
  motion: 'swing',
  danceStyle: 'cool',
  songDance: true,
  dancer: DEFAULT_DANCER,
  vertigoBeats: 8,
  rollDeg: 25,
  punch: 0.12,
  camFx: sanitizeCamFx(null),
  camFxEvery: 2,
  tiltShift: sanitizeTiltShift(null),
  stopMotion: false,
  partner: true,
  extras: true,
  orbit: true,
  highAngle: sanitizeHighAngle(null),
  bpm: DEFAULTS.bpm,
  moveFraction: DEFAULTS.moveFraction,
  easePower: DEFAULTS.easePower,
  minFov: DEFAULTS.minFov,
  maxFov: DEFAULTS.maxFov,
  shots: true,
  palette: 0,
  paletteEvery: DEFAULTS.paletteEvery,
  train: true,
  aspect: '16:9',
  recordBeats: DEFAULTS.recordBeats,
  scene: 'street',
  cameras: sanitizeCameras(null),
  director: DEFAULT_DIRECTOR,
  syncMs: 0,
  post: DEFAULT_POST,
  signs: sanitizeSigns(null),
  resolution: DEFAULT_RESOLUTION,
  quality: 'auto',
  react: true,
  track: DEFAULT_TRACK,
  stems: DEFAULT_STEMS,
};

function sanitizeCameras(raw: unknown): Record<SceneId, CameraAdjust> {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return Object.fromEntries(SCENE_IDS.map((id) => [id, sanitizeAdjust(r[id])])) as Record<SceneId, CameraAdjust>;
}

const ASPECTS: readonly Aspect[] = ['16:9', '9:16', '1:1'];
const PALETTE_STEPS = [0, 4, 8, 16];
const RECORD_STEPS = [8, 16, 32, 64, 128];

const oneOf = <T>(v: unknown, allowed: readonly T[], fallback: T): T =>
  allowed.includes(v as T) ? (v as T) : fallback;

/** Accepts anything (parsed JSON, null, garbage) and returns a valid Settings. */
export function sanitize(raw: unknown): Settings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_SETTINGS;
  const minFov = num(r.minFov, 0.5, 20, d.minFov);
  return {
    motion: oneOf(r.motion, MOTIONS, d.motion),
    danceStyle: oneOf(r.danceStyle, DANCE_STYLE_IDS, d.danceStyle),
    songDance: typeof r.songDance === 'boolean' ? r.songDance : d.songDance,
    dancer: oneOf(r.dancer, DANCER_IDS, d.dancer),
    vertigoBeats: Math.round(num(r.vertigoBeats, 4, 32, d.vertigoBeats) / 2) * 2,
    rollDeg: Math.round(num(r.rollDeg, 0, MAX_ROLL_DEG, d.rollDeg)),
    punch: Math.round(num(r.punch, 0, MAX_PUNCH, d.punch) * 100) / 100,
    camFx: sanitizeCamFx(r.camFx),
    camFxEvery: oneOf(r.camFxEvery, CAM_FX_EVERY, d.camFxEvery),
    tiltShift: sanitizeTiltShift(r.tiltShift),
    stopMotion: typeof r.stopMotion === 'boolean' ? r.stopMotion : d.stopMotion,
    partner: typeof r.partner === 'boolean' ? r.partner : d.partner,
    extras: typeof r.extras === 'boolean' ? r.extras : d.extras,
    orbit: typeof r.orbit === 'boolean' ? r.orbit : d.orbit,
    highAngle: sanitizeHighAngle(r.highAngle),
    // Two decimals: a detected song tempo like 123.47 must not drift by rounding.
    bpm: Math.round(num(r.bpm, MIN_BPM, MAX_BPM, d.bpm) * 100) / 100,
    moveFraction: num(r.moveFraction, 0.2, 1, d.moveFraction),
    easePower: num(r.easePower, 1, 8, d.easePower),
    minFov,
    maxFov: num(r.maxFov, Math.max(30, minFov + 1), 115, d.maxFov),
    shots: typeof r.shots === 'boolean' ? r.shots : d.shots,
    palette: Math.round(num(r.palette, 0, PALETTES.length - 1, d.palette)),
    paletteEvery: oneOf(r.paletteEvery, PALETTE_STEPS, d.paletteEvery),
    train: typeof r.train === 'boolean' ? r.train : d.train,
    aspect: oneOf(r.aspect, ASPECTS, d.aspect),
    recordBeats: oneOf(r.recordBeats, RECORD_STEPS, d.recordBeats),
    scene: oneOf(r.scene, SCENE_IDS, d.scene),
    cameras: sanitizeCameras(r.cameras),
    director: oneOf(r.director, DIRECTOR_MODES, d.director),
    syncMs: Math.round(num(r.syncMs, -300, 300, d.syncMs)),
    post: sanitizePost(r.post),
    signs: sanitizeSigns(r.signs),
    resolution: oneOf(r.resolution, RESOLUTIONS, d.resolution),
    quality: oneOf(r.quality, QUALITIES, d.quality),
    react: typeof r.react === 'boolean' ? r.react : d.react,
    track: oneOf(r.track, TRACK_IDS, d.track),
    stems: oneOf(r.stems, ['full', 'beat'] as const, d.stems),
  };
}

const KEY = 'dollyzoom.settings.v2';
/** v1 had a slow move and turned the camera; its timing and camera placement no longer apply. */
const OLD_KEY = 'dollyzoom.settings.v1';

/**
 * Saved settings carry this revision. Revision 3 turned off the stop-motion and the palette cycle
 * that used to start on, and renamed the fourth sign; older saves get those three new defaults
 * once, then keep whatever the user picks.
 */
export const SETTINGS_REV = 3;
const OLD_FOURTH_SIGN = 'DRUGS';

/** Brings a save from before SETTINGS_REV up to the current defaults. */
export function migrate(raw: Record<string, unknown>): Record<string, unknown> {
  if (raw.rev === SETTINGS_REV) return raw;
  const signs = Array.isArray(raw.signs)
    ? raw.signs.map((t, i) => (i === 3 && t === OLD_FOURTH_SIGN ? DEFAULT_SETTINGS.signs[3] : t))
    : raw.signs;
  return { ...raw, stopMotion: DEFAULT_SETTINGS.stopMotion, paletteEvery: DEFAULT_SETTINGS.paletteEvery, signs, rev: SETTINGS_REV };
}

export function loadSettings(storage: Pick<Storage, 'getItem'>): Settings {
  try {
    const text = storage.getItem(KEY);
    if (text) return sanitize(migrate(JSON.parse(text) as Record<string, unknown>));
    const old = storage.getItem(OLD_KEY);
    if (!old) return DEFAULT_SETTINGS;
    const { moveFraction: _move, cameras: _cams, ...rest } = JSON.parse(old) as Record<string, unknown>;
    return sanitize(migrate(rest));
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(storage: Pick<Storage, 'setItem'>, s: Settings): void {
  try {
    storage.setItem(KEY, JSON.stringify({ ...s, rev: SETTINGS_REV }));
  } catch (err) {
    // Private mode or full storage: the app still works, settings just won't persist.
    console.warn('Could not save settings', err);
  }
}
