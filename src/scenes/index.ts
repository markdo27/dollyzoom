// Scene registry. Order of SCENE_IDS is the order in the picker.
import { corridor } from './corridor';
import { rooftop } from './rooftop';
import { station } from './station';
import { street } from './street';
import { SCENE_IDS, type SceneId } from './ids';
import type { SceneDef } from './types';

export const SCENES: Readonly<Record<SceneId, SceneDef>> = { station, corridor, street, rooftop };

export { SCENE_IDS, type SceneId };
export type { SceneDef, SceneFraming, Mover, LightBeam } from './types';
