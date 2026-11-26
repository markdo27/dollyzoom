// A simple flat-shaded standing figure for the vertigo shot, facing the camera (+z), feet at the origin.
import { PartBuilder, type BuiltPart } from '../builder';

export function buildPerson(at: readonly [number, number, number]): BuiltPart {
  const p = new PartBuilder();
  // Legs, coat, arms, collar, head and hair: about 1.75 m tall.
  p.box('trainSkirt', [-0.2, -0.03, 0, 0.86, -0.12, 0.08]);
  p.box('trainSkirt', [0.03, 0.2, 0, 0.86, -0.12, 0.08]);
  p.box('dark', [-0.22, -0.02, 0, 0.08, -0.12, 0.14]);
  p.box('dark', [0.02, 0.22, 0, 0.08, -0.12, 0.14]);
  p.box('accent', [-0.27, 0.27, 0.8, 1.46, -0.15, 0.12]);
  p.box('accent', [-0.39, -0.27, 0.86, 1.42, -0.1, 0.08]);
  p.box('accent', [0.27, 0.39, 0.86, 1.42, -0.1, 0.08]);
  p.box('pillar', [-0.38, -0.28, 0.76, 0.86, -0.08, 0.06]);
  p.box('pillar', [0.28, 0.38, 0.76, 0.86, -0.08, 0.06]);
  p.box('sign', [-0.1, 0.1, 1.38, 1.47, -0.05, 0.125], false);
  p.box('pillar', [-0.06, 0.06, 1.46, 1.52, -0.06, 0.06]);
  p.box('pillar', [-0.11, 0.11, 1.52, 1.76, -0.1, 0.11]);
  p.box('slab', [-0.12, 0.12, 1.69, 1.79, -0.12, 0.08]);
  p.box('slab', [-0.12, 0.12, 1.52, 1.79, -0.13, -0.08]);
  const built = p.build();
  built.group.position.set(at[0], at[1], at[2]);
  return built;
}
