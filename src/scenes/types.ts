// What a scene module hands the app: geometry, how to frame it, dancer route, lights and an optional mover.
import type { Box, BuiltPart } from '../builder';
import type { Shot } from '../camera-math';
import type { Aspect } from '../config';
import type { PaletteKey } from '../palette';
import type { TrainTrip } from '../timeline';
import type { ExtraSpot } from '../extras';
import type { HeroSpot } from './hero-props';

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
  /** Checkbox label, English. */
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

/** A volumetric shaft of light rendered in the noir look (streetlamps, skylights, rooftop beams). */
export interface LightBeam {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Cone/sheet width at the base, metres. */
  readonly width: number;
  /** Vertical drop from (x, y, z) downward, metres. */
  readonly height: number;
  /** Optional sideways lean in radians, for dramatic diagonal noir shafts. */
  readonly tilt?: number;
  /** Optional crimson tint in Noir Red mode (for neon/signal beams). */
  readonly signal?: boolean;
}

/** Neon tubes on a raceway, a lit box board, a vertical blade sign, or a marquee with chasing bulbs. */
export type SignStyle = 'neon' | 'board' | 'blade' | 'marquee';
/** Which way the sign's face looks: toward the camera (+z), or across the set from a side wall. */
export type SignFace = 'front' | 'left' | 'right';

/** A city sign hung in a scene. Its text comes from one of the four editable sign slots. */
export interface SignSpot {
  /** Centre of the sign face, metres. */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Width along the face and height, metres. */
  readonly w: number;
  readonly h: number;
  /** front = faces +z; left = on a left wall facing +x; right = on a right wall facing -x. */
  readonly face: SignFace;
  readonly style: SignStyle;
  /** Which editable text, 0..3. */
  readonly slot: number;
  /** This one buzzes and drops out now and then, like a failing tube. */
  readonly broken?: boolean;
  /** Fixed wording that belongs to the place (a station roundel, a market gate); the slot text is ignored. */
  readonly text?: string;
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
  /** Where the person stands when paused at beat 0 (and ground height y). */
  readonly vertigo: { readonly subject: readonly [number, number, number] };
  /**
   * Closed loop the dancer travels: [x, z] corners on the ground (at the subject's height), walked
   * in order and back to the first. Every leg must be clear of the set and of the mover's lane.
   */
  readonly route: readonly (readonly [number, number])[];
  /** Lane of the follower: metres to the dancer's left (negative = right), clear all the way round. */
  readonly followerLane: number;
  /** Open to the sky: rain falls here when the noir look is on. */
  readonly openAir?: boolean;
  /** Volumetric light beams revealed in the noir look. */
  readonly lights?: readonly LightBeam[];
  readonly mover?: Mover;
  /** Optional raised camera, picked per scene in the camera panel. */
  readonly highAngle?: HighAngle;
  /** Free space round the dancer's route, metres: Story's 360 orbit keeps the camera inside it. */
  readonly orbitRadius?: number;
  /** Metres in front of the orbit pivot kept uncut; nearer set pieces are cut away. */
  readonly orbitClearance?: number;
  /** City signs whose text the user can edit. */
  readonly signs?: readonly SignSpot[];
  /**
   * Film palettes only: linear brightness multiplier per palette key for this scene's own set and
   * mover (never the dancers or the signs). Tames emitters that blow out under the noir bloom
   * while the colour palettes keep their exact values.
   */
  readonly filmKeys?: Readonly<Partial<Record<PaletteKey, number>>>;
  /** Secondary characters living in the set (src/extras.ts). Each must stand clear of the route. */
  readonly extras?: readonly ExtraSpot[];
  /** Detailed set pieces built into the set (src/scenes/hero-props.ts), clear of the route and camera. */
  readonly heroes?: readonly HeroSpot[];
}
