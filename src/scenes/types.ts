// What a scene module hands the app: geometry, how to frame it, and an optional moving vehicle.
import type { Box, BuiltPart } from '../builder';
import type { Shot } from '../camera-math';
import type { Aspect } from '../config';
import type { TrainTrip } from '../timeline';

export interface SceneFraming {
  /** Half height of the window on the aim plane, metres. */
  readonly halfHeight: number;
  /** Centre of the window. Its z is the aim plane: the front cut of the set, which never moves. */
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

/** A raised camera looking down the set, offered as an alternative to the eye-level view. */
export interface HighAngle {
  /** Raises the window centre, metres. */
  readonly lift: number;
  /** Window size multiplier, so the ground stays in the flat view after the lift. */
  readonly frame: number;
  /** Vanishing point height every wide view uses; with the lens shift this puts the eye up high. */
  readonly vy: number;
  /** Sideways swing kept from the scene's shots, 0..1. */
  readonly spread: number;
}

export interface SceneDef {
  readonly id: string;
  readonly name: string;
  /** Axis-aligned extent of the static geometry; the camera clip range is fitted to it. */
  readonly bounds: Box;
  build(): BuiltPart;
  readonly framings: Readonly<Record<Aspect, SceneFraming>>;
  /** Vanishing points of the wide views; the first is straight on. */
  readonly shots: readonly Shot[];
  /** Where the person stands for the vertigo shot: feet position. */
  readonly vertigo: { readonly subject: readonly [number, number, number] };
  readonly mover?: Mover;
  /** Optional raised camera, picked per scene in the camera panel. */
  readonly highAngle?: HighAngle;
}
