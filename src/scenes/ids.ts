// Scene ids live apart from the scene modules so settings can validate them without loading three.js.
export const SCENE_IDS = ['station', 'corridor', 'street', 'rooftop', 'alley', 'cybercity', 'market', 'tube', 'benthanh', 'workshop'] as const;
export type SceneId = (typeof SCENE_IDS)[number];
