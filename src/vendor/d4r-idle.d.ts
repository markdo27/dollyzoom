// GENERATED from dead4rat-v3/ui-kit/d4r-idle.d.ts (629c3a7d) - DO NOT EDIT BY HAND
// Types for the DEAD4RAT shared idle watcher (ui-kit/d4r-idle.js).

export type D4RIdleKeepTarget = Element | string | (() => Element | null) | null | undefined;

export interface D4RIdleOptions {
  delayMs?: number;
  enabled?: boolean;
  keep?: D4RIdleKeepTarget | readonly D4RIdleKeepTarget[];
  onChange?: (idle: boolean) => void;
}

export interface D4RIdleWatcher {
  setEnabled(enabled: boolean): void;
  wake(): void;
  destroy(): void;
  readonly idle: boolean;
}

export interface D4RIdleApi {
  createIdleWatcher(opts?: D4RIdleOptions): D4RIdleWatcher;
  readonly version: string;
}

declare global {
  interface Window {
    D4RIdle?: D4RIdleApi;
  }
  var D4RIdle: D4RIdleApi | undefined;
}
