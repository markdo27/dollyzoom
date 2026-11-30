// GENERATED from dead4rat-v3/ui-kit/d4r-midi.d.ts (ce3f9f6d) - DO NOT EDIT BY HAND
// Types for the DEAD4RAT shared Web MIDI layer (ui-kit/d4r-midi.js).

export type D4RMidiState = 'off' | 'on' | 'unsupported' | 'denied';

export type D4RMidiMessage =
  | { type: 'pad'; pad: number; velocity: number }
  | { type: 'cc'; cc: number; value: number };

export interface D4RMidiOptions<T extends string = string> {
  /** localStorage key for this app's knob map. */
  storageKey?: string;
  /** What knobs can drive, in auto-assign order. */
  targets?: readonly T[];
  onPad?: (pad: number, velocity: number) => void;
  onCC?: (target: T, value: number) => void;
  onChange?: (midi: D4RMidi<T>) => void;
}

export interface D4RMidi<T extends string = string> {
  readonly state: D4RMidiState;
  readonly inputs: number;
  readonly learn: boolean;
  readonly armed: T | null;
  readonly map: Readonly<Record<string, T>>;
  readonly last: string;
  enable(): Promise<D4RMidiState>;
  handle(data: ArrayLike<number>): void;
  setLearn(on: boolean): void;
  arm(target: T): void;
  forget(): void;
  destroy(): void;
}

export interface D4RMidiApi {
  createMidi<T extends string>(opts?: D4RMidiOptions<T>): D4RMidi<T>;
  parse(data: ArrayLike<number>): D4RMidiMessage | null;
  readonly PAD_COUNT: number;
  readonly version: string;
}

declare global {
  interface Window {
    D4RMidi?: D4RMidiApi;
  }
  var D4RMidi: D4RMidiApi | undefined;
}
