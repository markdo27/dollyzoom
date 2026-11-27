// Canvas backing size: the frame is drawn at the pixels it covers on screen, not stretched up
// from the export size, so lines and signs stay crisp on a large or high-DPI display.

/** Longest side the live preview renders at; past this the GPU cost outweighs what the eye sees. */
export const MAX_BACKING_SIDE = 2560;

export interface Size {
  readonly width: number;
  readonly height: number;
}

/**
 * Pixels to render for an output of `out` shown at `cssWidth` CSS px on a `dpr` display.
 * Never below the output size, never above MAX_BACKING_SIDE on the long side (unless the output
 * itself is bigger), and always the output's aspect ratio.
 */
export function backingSize(out: Size, cssWidth: number, dpr: number): Size {
  const shown = Number.isFinite(cssWidth) && cssWidth > 0 ? cssWidth : 0;
  const ratio = Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
  const want = (shown * ratio) / out.width;
  const long = Math.max(out.width, out.height);
  const cap = Math.max(1, MAX_BACKING_SIDE / long);
  const k = Math.min(cap, Math.max(1, want));
  return { width: Math.round(out.width * k), height: Math.round(out.height * k) };
}
