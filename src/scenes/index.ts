// Scene registry. Order of SCENE_IDS is the order in the picker.
import { alley } from './alley';
import { corridor } from './corridor';
import { cybercity } from './cybercity';
import { benthanh } from './benthanh';
import { market } from './market';
import { rooftop } from './rooftop';
import { station } from './station';
import { street } from './street';
import { tube } from './tube';
import { workshop } from './workshop';
import { SCENE_IDS, type SceneId } from './ids';
import type { SceneDef } from './types';

export const SCENES: Readonly<Record<SceneId, SceneDef>> = {
  station,
  corridor,
  street,
  rooftop,
  alley,
  cybercity,
  market,
  tube,
  benthanh,
  workshop,
};

export { SCENE_IDS, type SceneId };
export type { SceneDef, SceneFraming, Mover, LightBeam } from './types';
