// GENERATED from dead4rat-v3/ui-kit/fault/d4r-fault.d.ts (d9ca5018) - DO NOT EDIT BY HAND
// Types for the DEAD4RAT FAULT layer (d4r-fault.js). The script sets window.D4RFault.

export interface D4RFaultLook {
  readonly id: string;
  readonly name: string;
  /** 'FAULT' for the patches from FAULT by JAS.BLACK, 'TAPE' for the VHS looks. */
  readonly group: 'FAULT' | 'TAPE';
}

export interface D4RFaultTube {
  readonly id: string;
  readonly name: string;
}

export interface D4RFaultMountOptions {
  /** The app's render canvas (element, selector or getter). */
  source: HTMLCanvasElement | string | (() => HTMLCanvasElement | null);
  /** Top-bar container that gets the FAULT and ADJ buttons. Omit for no controls. */
  actions?: Element | string | (() => Element | null) | null;
  /** Selector of an existing button in `actions` to insert before. Defaults to the first child. */
  before?: string | null;
  /** Run an own rAF loop. Only valid when the source canvas keeps its drawing buffer. */
  auto?: boolean;
}

/** Tabs of the ADJ panel. */
export type D4RFaultTab = 'looks' | 'tube' | 'bend' | 'sync' | 'output' | 'tape';

export interface D4RFaultPreset {
  readonly app: 'FAULT';
  readonly version: number;
  readonly name: string;
  readonly parameters: Readonly<Record<string, number>>;
}

export interface D4RFaultState {
  on: boolean;
  look: string;
  tube: string;
  broken: boolean;
  scale: number;
  /** How many parameters of the current look differ from its preset. */
  edited: number;
  /** Whether the ADJ panel is open. */
  panel: boolean;
}

export interface D4RFaultHandle {
  /** Call right after the app has drawn a frame. No-op while FAULT is off. */
  capture(): void;
  setEnabled(on: boolean): void;
  setLook(id: string): void;
  /** 'd4r', 'own', 'none' or a named tube from D4RFault.tubes. */
  setTube(id: string): void;
  /** Sets one parameter of the current look (clamped). Turns FAULT on. */
  setParam(key: string, value: number): void;
  /** Every parameter as it is rendered now. */
  getParams(): Record<string, number>;
  /** Puts one parameter, or the whole look when omitted, back to its preset. */
  resetParams(key?: string): void;
  /** Loads a FAULT preset or an ntsc-rs preset (JSON text or object). Throws with a readable message. */
  importPreset(json: string | object): { kind: 'fault' | 'ntsc-rs'; name: string };
  exportPreset(): D4RFaultPreset;
  openPanel(tab?: D4RFaultTab): void;
  closePanel(): void;
  destroy(): void;
  /** The rendered FAULT overlay canvas while FAULT is on and ready, or null otherwise. */
  readonly canvas: HTMLCanvasElement | null;
  readonly state: D4RFaultState;
}

export interface D4RFaultApi {
  mount(options: D4RFaultMountOptions): D4RFaultHandle;
  /** Returns the active FAULT canvas mounted on `source` (or any active one if omitted). */
  activeCanvas(source?: HTMLCanvasElement | null): HTMLCanvasElement | null;
  readonly looks: readonly D4RFaultLook[];
  readonly tubes: readonly D4RFaultTube[];
  readonly version: string;
}

declare global {
  interface Window {
    D4RFault?: D4RFaultApi;
  }
}
