// What a MIDI controller plays in Dolly Swing: the 8 pads pick the 8 looks, the knobs drive the
// zoom, glow, ink and comic, and one knob sweeps through the scenes.
import { ADJUST_LIMITS } from './camera-adjust';
import { LOOKS, lookPatch } from './look-presets';
import { SCENE_IDS } from './scenes/ids';
import type { Settings } from './settings';

/** Knob targets, in the order the shared MIDI layer hands them to the first knobs turned. */
export const MIDI_TARGETS = ['zoom', 'bloom', 'ink', 'comic', 'scene'] as const;
export type MidiTarget = (typeof MIDI_TARGETS)[number];

export const MIDI_TARGET_NAMES: Readonly<Record<MidiTarget, string>> = {
  zoom: 'Zoom',
  bloom: 'Glow',
  ink: 'Ink',
  comic: 'Comic',
  scene: 'Scene',
};

const clamp01 = (x: number): number => (Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : 0);

/**
 * Knob 0..1 to the camera frame: the middle of the knob is the scene's own framing (1), turning
 * right zooms in, left zooms out, evenly on a log scale.
 */
export function zoomFrame(v: number): number {
  const [lo, hi] = ADJUST_LIMITS.frame;
  const t = clamp01(v);
  const f = t < 0.5 ? hi ** ((0.5 - t) * 2) : lo ** ((t - 0.5) * 2);
  return Math.round(f * 1000) / 1000;
}

/** The settings patch one knob turn makes. */
export function knobPatch(target: MidiTarget, value: number, s: Settings): Partial<Settings> {
  const v = clamp01(value);
  switch (target) {
    case 'zoom': {
      const cam = s.cameras[s.scene];
      return { cameras: { ...s.cameras, [s.scene]: { ...cam, frame: zoomFrame(v) } } };
    }
    case 'bloom':
      return { post: { ...s.post, bloom: Math.round(v * 2 * 100) / 100 } };
    case 'ink':
      return { post: { ...s.post, ink: Math.round(v * 100) / 100 } };
    case 'comic':
      return { post: { ...s.post, comic: Math.round(v * 100) / 100 } };
    case 'scene': {
      const scene = SCENE_IDS[Math.round(v * (SCENE_IDS.length - 1))];
      return scene === s.scene ? {} : { scene };
    }
  }
}

/** The settings patch one pad hit makes: pad n picks look n. */
export function padPatch(pad: number, s: Settings): Partial<Settings> {
  const look = LOOKS[pad];
  return look ? lookPatch(look.id, s) : {};
}
