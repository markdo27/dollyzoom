// Send effects for the built-in tracks: a small Schroeder/Freeverb style room, a tempo delay and
// a kick-keyed ducker. Tails wrap around the loop end so a looping song never clicks.
import { onePole, type Bus, type Samples } from './dsp';

export interface ReverbOptions {
  /** 0..1 feedback amount (room size). */
  readonly size: number;
  /** 0..1 high-frequency damping inside the tank. */
  readonly damp: number;
  readonly wet: number;
  /** Extra time the tail keeps ringing after the input ends, seconds. */
  readonly tail?: number;
}

const COMBS = [1116, 1188, 1277, 1356] as const;
const ALLPASS = [556, 441] as const;
const SPREAD = 23;

function combBank(sr: number, offset: number): { bufs: Samples[]; lens: number[] } {
  const scale = sr / 44100;
  const lens = COMBS.map((c) => Math.max(8, Math.round((c + offset) * scale)));
  return { bufs: lens.map((n) => new Float32Array(n)), lens };
}

/** Mono send -> stereo reverb added into `out`. */
export function reverbInto(send: Samples, out: Bus, sr: number, o: ReverbOptions): void {
  const len = out.l.length;
  const total = len + Math.round((o.tail ?? 1.5) * sr);
  const left = combBank(sr, 0);
  const right = combBank(sr, SPREAD);
  const apLens = ALLPASS.map((a) => Math.max(4, Math.round((a * sr) / 44100)));
  const apL = apLens.map((n) => new Float32Array(n));
  const apR = apLens.map((n) => new Float32Array(n + SPREAD));
  const combIdxL = [0, 0, 0, 0];
  const combIdxR = [0, 0, 0, 0];
  const lpL = [0, 0, 0, 0];
  const lpR = [0, 0, 0, 0];
  const apIdxL = [0, 0];
  const apIdxR = [0, 0];
  const fb = 0.7 + 0.28 * o.size;
  const d = o.damp * 0.6;
  const wet = o.wet * 0.25;
  for (let i = 0; i < total; i++) {
    const x = i < len ? send[i] * 0.5 : 0;
    let sl = 0;
    let sr2 = 0;
    for (let k = 0; k < 4; k++) {
      const bl = left.bufs[k];
      const yl = bl[combIdxL[k]];
      lpL[k] = yl * (1 - d) + lpL[k] * d;
      bl[combIdxL[k]] = x + lpL[k] * fb;
      combIdxL[k] = combIdxL[k] + 1 === left.lens[k] ? 0 : combIdxL[k] + 1;
      sl += yl;
      const br = right.bufs[k];
      const yr = br[combIdxR[k]];
      lpR[k] = yr * (1 - d) + lpR[k] * d;
      br[combIdxR[k]] = x + lpR[k] * fb;
      combIdxR[k] = combIdxR[k] + 1 === right.lens[k] ? 0 : combIdxR[k] + 1;
      sr2 += yr;
    }
    for (let k = 0; k < 2; k++) {
      const bl = apL[k];
      const vl = bl[apIdxL[k]];
      bl[apIdxL[k]] = sl + vl * 0.5;
      sl = vl - sl;
      apIdxL[k] = apIdxL[k] + 1 === bl.length ? 0 : apIdxL[k] + 1;
      const br = apR[k];
      const vr = br[apIdxR[k]];
      br[apIdxR[k]] = sr2 + vr * 0.5;
      sr2 = vr - sr2;
      apIdxR[k] = apIdxR[k] + 1 === br.length ? 0 : apIdxR[k] + 1;
    }
    const idx = i % len;
    out.l[idx] += sl * wet;
    out.r[idx] += sr2 * wet;
  }
}

export interface DelayOptions {
  readonly seconds: number;
  readonly feedback: number;
  readonly wet: number;
  /** Low-pass in the feedback path, Hz (darker repeats). */
  readonly tone: number;
  /** Ping-pong: repeats alternate left and right. */
  readonly pingPong?: boolean;
  readonly tail?: number;
}

/** Mono send -> stereo tempo delay added into `out`. */
export function delayInto(send: Samples, out: Bus, sr: number, o: DelayOptions): void {
  const len = out.l.length;
  const n = Math.max(1, Math.round(o.seconds * sr));
  const total = len + Math.round((o.tail ?? 3) * sr);
  const bufL = new Float32Array(n);
  const bufR = new Float32Array(n);
  const a = onePole(o.tone, sr);
  let lpL = 0;
  let lpR = 0;
  let j = 0;
  for (let i = 0; i < total; i++) {
    const x = i < len ? send[i] : 0;
    const yl = bufL[j];
    const yr = bufR[j];
    lpL = a * lpL + (1 - a) * yl;
    lpR = a * lpR + (1 - a) * yr;
    if (o.pingPong) {
      bufL[j] = x + lpR * o.feedback;
      bufR[j] = lpL * o.feedback;
    } else {
      bufL[j] = x + lpL * o.feedback;
      bufR[j] = x + lpR * o.feedback;
    }
    j = j + 1 === n ? 0 : j + 1;
    const idx = i % len;
    out.l[idx] += yl * o.wet;
    out.r[idx] += yr * o.wet;
  }
}

/**
 * Sidechain-style ducking keyed to the beat grid: gain dips by `depth` on every beat and recovers
 * over `release` seconds. `active(beat)` picks which beats pump.
 */
export function duckBus(
  bus: Bus,
  sr: number,
  beatSec: number,
  depth: number,
  release: number,
  active: (beat: number) => boolean,
): void {
  const len = bus.l.length;
  const beatSamples = beatSec * sr;
  const k = 1 / (release * sr);
  const attack = 0.003 * sr; // a few ms dive so the gain change never clicks
  for (let i = 0; i < len; i++) {
    const pos = i / beatSamples;
    const beat = Math.floor(pos);
    if (!active(beat)) continue;
    const since = (pos - beat) * beatSamples;
    const u = Math.min(1, since * k);
    const dive = since < attack ? since / attack : 1;
    const g = 1 - depth * dive * (1 - u * u * (3 - 2 * u));
    bus.l[i] *= g;
    bus.r[i] *= g;
  }
}
