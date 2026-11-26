// What a scene module hands the app: geometry, how to frame it, and an optional moving vehicle.
import type { Box, BuiltPart } from '../builder';
import type { Shot } from '../camera-math';
import type { Aspect } from '../config';
import type { TrainTrip } from '../timeline';

export interface SceneFraming {
  /** Half height of the flat view on the aim plane, metres. */
  readonly halfHeight: number;
  /** Aim point of the flat view. */
  readonly centre: readonly [number, number, number];
}

export interface Mover {
  /** Built facing +z with its nose at z = 0. */
  build(): BuiltPart;
  readonly trip: TrainTrip;
  /** Length behind the nose, metres (for clip planes). */
  readonly length: number;
  /** Checkbox label, Vietnamese. */
  readonly label: string;
}

export interface SceneDef {
  readonly id: string;
  readonly name: string;
  /** Axis-aligned extent of the static geometry; the camera clip range is fitted to it. */
  readonly bounds: Box;
  build(): BuiltPart;
  readonly framings: Readonly<Record<Aspect, SceneFraming>>;
  /** Wide views visited in turn. */
  readonly shots: readonly Shot[];
  readonly mover?: Mover;
}
