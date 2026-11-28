import { describe, expect, it } from 'vitest';
import { decodeShare, encodeShare, shareDiff, shareUrl } from '../src/share-link';
import { DEFAULT_SETTINGS, sanitize } from '../src/settings';

describe('share link', () => {
  it('carries nothing for the default setup', () => {
    expect(shareDiff(DEFAULT_SETTINGS)).toEqual({});
  });

  it('round-trips a changed setup, Vietnamese sign text included', () => {
    const mine = sanitize({ ...DEFAULT_SETTINGS, bpm: 128, signs: ['PHỞ BÒ', 'CHÈ', 'BÁNH MÌ', 'CÀ PHÊ'], stopMotion: true });
    const got = decodeShare(`#${encodeShare(mine)}`, DEFAULT_SETTINGS);
    expect(got).toEqual(mine);
  });

  it('never carries or overwrites per-device settings', () => {
    const sender = sanitize({ ...DEFAULT_SETTINGS, resolution: '540', quality: 'low', syncMs: 120, bpm: 100 });
    expect(Object.keys(shareDiff(sender))).toEqual(['bpm']);
    const receiver = sanitize({ ...DEFAULT_SETTINGS, resolution: '1440', syncMs: 40 });
    const got = decodeShare(`#${encodeShare(sender)}`, receiver);
    expect(got?.bpm).toBe(100);
    expect(got?.resolution).toBe('1440');
    expect(got?.syncMs).toBe(40);
  });

  it('builds the link on the page URL, replacing an old hash', () => {
    const url = shareUrl('https://dollyzoom.vercel.app/#s=old', sanitize({ ...DEFAULT_SETTINGS, bpm: 110 }));
    expect(url.startsWith('https://dollyzoom.vercel.app/#s=')).toBe(true);
    expect(url).not.toContain('old');
  });

  it('returns null for no hash or a damaged one', () => {
    expect(decodeShare('', DEFAULT_SETTINGS)).toBeNull();
    expect(decodeShare('#other=1', DEFAULT_SETTINGS)).toBeNull();
    expect(decodeShare('#s=%%%not-base64', DEFAULT_SETTINGS)).toBeNull();
    expect(decodeShare('#s=WzEsMl0', DEFAULT_SETTINGS)).toBeNull(); // an array, not an object
  });

  it('clamps hostile values through sanitize', () => {
    const code = btoa(JSON.stringify({ bpm: 99999 })).replace(/=+$/, '');
    expect(decodeShare(`#s=${code}`, DEFAULT_SETTINGS)?.bpm).toBeLessThanOrEqual(300);
  });
});
