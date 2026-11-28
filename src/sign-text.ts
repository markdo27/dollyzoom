// Editable city signage text: the four sign slots every scene hangs its boards on.
// Kept free of three.js so settings and tests can use it.

export const SIGN_SLOTS = 4;
export const SIGN_MAX_CHARS = 16;

/** Defaults read as a mixed night street: a hotel, a noodle bar, a club and a pharmacy (nhà thuốc). */
export const DEFAULT_SIGNS: readonly string[] = ['HOTEL', 'PHỞ 24H', 'CLUB ACID', 'NHÀ THUỐC'];

/** Strips control characters and angle brackets, collapses spaces, caps the length. */
export function sanitizeSignText(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const clean = raw
    // Tabs and line breaks become spaces first, so two words on separate lines stay two words.
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return Array.from(clean).slice(0, SIGN_MAX_CHARS).join('');
}

/** Always SIGN_SLOTS entries. An empty string is allowed and leaves that board dark. */
export function sanitizeSigns(raw: unknown): string[] {
  const list = Array.isArray(raw) ? raw : [];
  return Array.from({ length: SIGN_SLOTS }, (_, i) => sanitizeSignText(list[i], DEFAULT_SIGNS[i]));
}
