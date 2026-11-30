// GENERATED from dead4rat-v3/ui-kit/d4r-share.d.ts (0d4769cd) - DO NOT EDIT BY HAND
// Types for the DEAD4RAT shared share-link helper (ui-kit/d4r-share.js).

export interface D4RShareApi {
  sameValue(a: unknown, b: unknown): boolean;
  toBase64Url(text: string): string;
  fromBase64Url(code: string): string;
  diffObject<T extends object>(current: T, defaults: T, ignoreKeys?: readonly (keyof T)[]): Partial<T>;
  encodeParam(payload: unknown, paramName?: string): string;
  buildShareUrl(pageUrl: string, payload: unknown, paramName?: string): string;
  decodeParam(hash: string, paramName?: string): Record<string, unknown> | null;
  copyText(text: string): Promise<boolean>;
  readonly version: string;
}

declare global {
  interface Window {
    D4RShare?: D4RShareApi;
  }
  var D4RShare: D4RShareApi | undefined;
}
