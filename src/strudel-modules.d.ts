// The Strudel packages ship plain JavaScript. These are the few parts this app calls.

declare module '@strudel/core' {
  export interface StrudelHap {
    readonly whole: { readonly begin: { valueOf(): number } } | undefined;
    readonly duration: { valueOf(): number };
    readonly value: Record<string, unknown>;
    hasOnset(): boolean;
    ensureObjectValue(): void;
  }
  export interface StrudelPattern {
    queryArc(begin: number, end: number, controls?: Record<string, unknown>): StrudelHap[];
  }
  export function evalScope(...modules: unknown[]): Promise<unknown[]>;
}

declare module '@strudel/mini' {
  export function miniAllStrings(): void;
}

declare module '@strudel/tonal' {}

declare module '@strudel/transpiler' {
  export function evaluate(code: string): Promise<{ pattern: unknown }>;
}

declare module '@strudel/webaudio' {
  export function registerSynthSounds(): Promise<void> | void;
  export function setAudioContext(ctx: BaseAudioContext | null): BaseAudioContext | null;
  export function setSuperdoughAudioController(controller: null): null;
  export function initAudio(options?: { maxPolyphony?: number; disableWorklets?: boolean }): Promise<void>;
  export function resetGlobalEffects(): void;
  export function superdough(value: Record<string, unknown>, t: number, duration: number, cps: number, cycle: number): Promise<void>;
}
