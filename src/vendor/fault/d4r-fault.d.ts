// GENERATED from dead4rat-v3/ui-kit/fault/d4r-fault.d.ts (ecbd2864) - DO NOT EDIT BY HAND
// Types for the DEAD4RAT FAULT layer (d4r-fault.js). The script sets window.D4RFault.

export interface D4RFaultLook {
  readonly id: string;
  readonly name: string;
}

export interface D4RFaultMountOptions {
  /** The app's render canvas (element, selector or getter). */
  source: HTMLCanvasElement | string | (() => HTMLCanvasElement | null);
  /** Top-bar container that gets the FAULT button and look menu. Omit for no controls. */
  actions?: Element | string | (() => Element | null) | null;
  /** Selector of an existing button in `actions` to insert before. Defaults to the first child. */
  before?: string | null;
  /** Run an own rAF loop. Only valid when the source canvas keeps its drawing buffer. */
  auto?: boolean;
}

export interface D4RFaultHandle {
  /** Call right after the app has drawn a frame. No-op while FAULT is off. */
  capture(): void;
  setEnabled(on: boolean): void;
  setLook(id: string): void;
  destroy(): void;
  /** The rendered FAULT overlay canvas while FAULT is on and ready, or null otherwise. */
  readonly canvas: HTMLCanvasElement | null;
  readonly state: { on: boolean; look: string; broken: boolean; scale: number };
}

export interface D4RFaultApi {
  mount(options: D4RFaultMountOptions): D4RFaultHandle;
  /** Returns the active FAULT canvas mounted on `source` (or any active one if omitted). */
  activeCanvas(source?: HTMLCanvasElement | null): HTMLCanvasElement | null;
  readonly looks: readonly D4RFaultLook[];
  readonly version: string;
}

declare global {
  interface Window {
    D4RFault?: D4RFaultApi;
  }
}
