// GENERATED from dead4rat-v3/ui-kit/d4r-share.js (f2fdbf61) - DO NOT EDIT BY HAND
/* DEAD4RAT Shared Share-Link Helper (ui-kit/d4r-share.js)
 * UTF-8 safe base64url diff encoding for compact URL hash links (#s=...) shared across all 3 suite apps.
 */
(function (root) {
  'use strict';
  if (!root || root.D4RShare) return;

  function sameValue(a, b) {
    if (Object.is(a, b)) return true;
    if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
    if (Array.isArray(a) || Array.isArray(b)) {
      return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => sameValue(v, b[i]));
    }
    const ka = Object.keys(a);
    const kb = Object.keys(b);
    return ka.length === kb.length && ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && sameValue(a[k], b[k]));
  }

  function toBase64Url(text) {
    const bytes = new TextEncoder().encode(text);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function fromBase64Url(code) {
    const b64 = String(code).trim().replace(/ /g, '+').replace(/-/g, '+').replace(/_/g, '/');
    const pad = '='.repeat((4 - (b64.length % 4)) % 4);
    const bin = atob(b64 + pad);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  function diffObject(current, defaults, ignoreKeys) {
    const ignore = ignoreKeys || [];
    const out = {};
    const keys = Object.keys(current || {});
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      if (ignore.indexOf(k) !== -1) continue;
      if (!sameValue(current[k], defaults[k])) out[k] = current[k];
    }
    return out;
  }

  function encodeParam(payload, paramName) {
    const key = paramName || 's';
    return `${key}=${toBase64Url(JSON.stringify(payload))}`;
  }

  function buildShareUrl(pageUrl, payload, paramName) {
    const base = String(pageUrl).split('#')[0];
    return `${base}#${encodeParam(payload, paramName)}`;
  }

  function decodeParam(hash, paramName) {
    const key = paramName || 's';
    const params = new URLSearchParams(String(hash || '').replace(/^#/, ''));
    const code = params.get(key);
    if (!code) return null;
    try {
      const parsed = JSON.parse(fromBase64Url(code));
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  async function copyText(text) {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch { /* fall through */ }
    return false;
  }

  root.D4RShare = Object.freeze({
    sameValue,
    toBase64Url,
    fromBase64Url,
    diffObject,
    encodeParam,
    buildShareUrl,
    decodeParam,
    copyText,
    version: '1.0.0',
  });
})(typeof globalThis !== 'undefined' ? globalThis : window);
