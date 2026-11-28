// A share link carries the setup in the URL hash (#s=...), so a friend opens the same shot.
// Only what differs from the defaults goes in, and nothing about this machine (preview
// resolution, quality, audio latency), so links stay short and fit any screen.
import { sameValue } from './same-value';
import { DEFAULT_SETTINGS, sanitize, type Settings } from './settings';

export const SHARE_PARAM = 's';

/** Per-device keys a link never carries; the receiver keeps their own. */
const LOCAL_KEYS: readonly (keyof Settings)[] = ['resolution', 'quality', 'syncMs', 'recordBeats'];


function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  bytes.forEach((b) => {
    bin += String.fromCharCode(b);
  });
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(code: string): string {
  const b64 = code.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

/** The settings that differ from the defaults, minus the per-device ones. */
export function shareDiff(s: Settings): Partial<Settings> {
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(s) as (keyof Settings)[]) {
    if (LOCAL_KEYS.includes(key)) continue;
    if (!sameValue(s[key], DEFAULT_SETTINGS[key])) out[key] = s[key];
  }
  return out as Partial<Settings>;
}

/** The hash fragment (without '#') for these settings. */
export function encodeShare(s: Settings): string {
  return `${SHARE_PARAM}=${toBase64Url(JSON.stringify(shareDiff(s)))}`;
}

/** The full link for these settings on top of a page URL. */
export function shareUrl(pageUrl: string, s: Settings): string {
  const base = pageUrl.split('#')[0];
  return `${base}#${encodeShare(s)}`;
}

/**
 * Reads a shared setup from a hash like '#s=...'. Returns null when there is none or it is
 * damaged. The receiver's own per-device settings are kept; everything else starts from the
 * defaults so the shot matches what was shared.
 */
export function decodeShare(hash: string, local: Settings): Settings | null {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const code = params.get(SHARE_PARAM);
  if (!code) return null;
  try {
    const raw: unknown = JSON.parse(fromBase64Url(code));
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const keep = Object.fromEntries(LOCAL_KEYS.map((k) => [k, local[k]]));
    const shared = Object.fromEntries(Object.entries(raw).filter(([k]) => !LOCAL_KEYS.includes(k as keyof Settings)));
    return sanitize({ ...DEFAULT_SETTINGS, ...shared, ...keep });
  } catch {
    return null;
  }
}
