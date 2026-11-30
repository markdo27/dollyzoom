// A share link carries the setup in the URL hash (#s=...), powered by shared ui-kit/d4r-share.js.
// Only what differs from the defaults goes in, and nothing about this machine (preview
// resolution, quality, audio latency), so links stay short and fit any screen.
import './vendor/d4r-share.js';
import { DEFAULT_SETTINGS, sanitize, type Settings } from './settings';

export const SHARE_PARAM = 's';

/** Per-device keys a link never carries; the receiver keeps their own. */
const LOCAL_KEYS: readonly (keyof Settings)[] = ['resolution', 'quality', 'syncMs', 'recordBeats'];

function api() {
  if (!globalThis.D4RShare) throw new Error('D4RShare module not loaded.');
  return globalThis.D4RShare;
}

/** The settings that differ from the defaults, minus the per-device ones. */
export function shareDiff(s: Settings): Partial<Settings> {
  return api().diffObject(s, DEFAULT_SETTINGS, LOCAL_KEYS);
}

/** The hash fragment (without '#') for these settings. */
export function encodeShare(s: Settings): string {
  return api().encodeParam(shareDiff(s), SHARE_PARAM);
}

/** The full link for these settings on top of a page URL. */
export function shareUrl(pageUrl: string, s: Settings): string {
  return api().buildShareUrl(pageUrl, shareDiff(s), SHARE_PARAM);
}

/**
 * Reads a shared setup from a hash like '#s=...'. Returns null when there is none or it is
 * damaged. The receiver's own per-device settings are kept; everything else starts from the
 * defaults so the shot matches what was shared.
 */
export function decodeShare(hash: string, local: Settings): Settings | null {
  const raw = api().decodeParam(hash, SHARE_PARAM);
  if (!raw) return null;
  const keep = Object.fromEntries(LOCAL_KEYS.map((k) => [k, local[k]]));
  const shared = Object.fromEntries(Object.entries(raw).filter(([k]) => !LOCAL_KEYS.includes(k as keyof Settings)));
  return sanitize({ ...DEFAULT_SETTINGS, ...shared, ...keep });
}
