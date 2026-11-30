// Range sliders draw their filled part from a CSS variable, so the track reads as "how much"
// at a glance. Native ranges have no cross-browser filled track, hence this small helper.

/** Writes the slider's position (0..100) into --p for the CSS track gradient. */
export function paintRange(input: HTMLInputElement): void {
  const min = Number(input.min || 0);
  const max = Number(input.max || 100);
  const span = max - min;
  const p = span > 0 ? ((Number(input.value) - min) / span) * 100 : 0;
  input.style.setProperty('--p', `${Math.min(100, Math.max(0, p)).toFixed(2)}%`);
}

/** Sets a slider from code and repaints its fill, so the track never lags the value. */
export function setRange(input: HTMLInputElement, value: number | string): void {
  input.value = String(value);
  paintRange(input);
}

/** Repaints every slider under `root`, after values were set from code. */
export function paintRanges(root: ParentNode): void {
  root.querySelectorAll<HTMLInputElement>('input[type="range"]').forEach(paintRange);
}

/** Keeps sliders under `root` painted while the user drags them. */
export function bindRangeFill(root: HTMLElement): void {
  root.addEventListener('input', (e) => {
    const t = e.target;
    if (t instanceof HTMLInputElement && t.type === 'range') paintRange(t);
  });
  paintRanges(root);
}
