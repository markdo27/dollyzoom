// Mastering for the built-in tracks: soft-clip glue, loudness matching and a -1 dBFS peak ceiling.
//
// A track is delivered as two layers that add up to the full mix sample for sample:
//   beat = drums and percussion only, at exactly the gain they have in the full mix
//   rest = full - beat (bass, harmony, lead and their effects)
// Playing both layers in sync gives the full song; muting `rest` gives the beat stem, so the
// player can switch full <-> beat at any moment without a second render.
import type { RawLayers } from './track-types';

export interface StereoData {
  readonly left: Float32Array<ArrayBuffer>;
  readonly right: Float32Array<ArrayBuffer>;
}

export interface TrackLayers {
  readonly beat: StereoData;
  readonly rest: StereoData;
}

/** -1 dBFS. */
export const PEAK_CEILING = 10 ** (-1 / 20);
/** Gated, low-cut weighted RMS every track is matched to (about -18.4 dB on this scale). */
export const TARGET_LOUDNESS = 0.12;

const BLOCK_SECONDS = 0.4;
const ABS_GATE = 10 ** (-50 / 20);
const REL_GATE_DB = -10;
const WEIGHT_HZ = 120;

/** Gated loudness of 400 ms block energies (LUFS-like: -50 dB absolute, -10 dB relative gate). */
export function blockLoudness(blocks: readonly number[]): number {
  const loud = blocks.filter((e) => e > ABS_GATE * ABS_GATE);
  if (loud.length === 0) return 0;
  const mean = loud.reduce((a, b) => a + b, 0) / loud.length;
  const rel = mean * 10 ** (REL_GATE_DB / 10);
  const gated = loud.filter((e) => e > rel);
  const m = gated.reduce((a, b) => a + b, 0) / Math.max(1, gated.length);
  return Math.sqrt(m);
}

/** Streaming loudness meter: low-cut mono sum, 400 ms block energies, gated at the end. */
export class LoudnessMeter {
  private readonly block: number;
  private readonly hpA: number;
  private readonly blocks: number[] = [];
  private prevIn = 0;
  private hp = 0;
  private acc = 0;
  private count = 0;

  constructor(sampleRate: number) {
    this.block = Math.max(1, Math.round(BLOCK_SECONDS * sampleRate));
    this.hpA = Math.exp((-2 * Math.PI * WEIGHT_HZ) / sampleRate);
  }

  push(l: number, r: number): void {
    const mono = 0.5 * (l + r);
    this.hp = this.hpA * (this.hp + mono - this.prevIn);
    this.prevIn = mono;
    this.acc += this.hp * this.hp;
    if (++this.count === this.block) {
      this.blocks.push(this.acc / this.count);
      this.acc = 0;
      this.count = 0;
    }
  }

  value(): number {
    const tail = this.count > this.block / 4 ? [this.acc / this.count] : [];
    return blockLoudness([...this.blocks, ...tail]);
  }
}

/** Loudness of a finished stereo buffer, on the same scale as TARGET_LOUDNESS. */
export function measureLoudness(left: Float32Array, right: Float32Array, sampleRate: number): number {
  const m = new LoudnessMeter(sampleRate);
  for (let i = 0; i < left.length; i++) m.push(left[i], right[i]);
  return m.value();
}

/** Masters raw layers in place and returns them as beat/rest layers (no new big buffers). */
export function masterLayers(raw: RawLayers, drive: number, sampleRate: number): TrackLayers {
  const dl = raw.drums.l;
  const dr = raw.drums.r;
  const ml = raw.music.l;
  const mr = raw.music.r;
  const n = dl.length;
  const meter = new LoudnessMeter(sampleRate);
  let peakFull = 0;
  let peakBeat = 0;

  // Pass 1: glue both mixes (full into the music bus, beat into the drum bus), measure.
  for (let i = 0; i < n; i++) {
    const fl = Math.tanh((ml[i] + dl[i]) * drive);
    const fr = Math.tanh((mr[i] + dr[i]) * drive);
    const bl = Math.tanh(dl[i] * drive);
    const br = Math.tanh(dr[i] * drive);
    ml[i] = fl;
    mr[i] = fr;
    dl[i] = bl;
    dr[i] = br;
    const af = Math.max(Math.abs(fl), Math.abs(fr));
    if (af > peakFull) peakFull = af;
    const ab = Math.max(Math.abs(bl), Math.abs(br));
    if (ab > peakBeat) peakBeat = ab;
    meter.push(fl, fr);
  }

  const loud = meter.value();
  const g = peakFull > 0 ? Math.min(loud > 0 ? TARGET_LOUDNESS / loud : 1, PEAK_CEILING / peakFull) : 1;
  // Same gain as the full mix keeps the drums level; only a rare cancellation peak can lower it.
  const gb = peakBeat > 0 ? Math.min(g, PEAK_CEILING / peakBeat) : g;

  // Pass 2: scale, and turn the full mix into the residual layer.
  for (let i = 0; i < n; i++) {
    const bl = dl[i] * gb;
    const br = dr[i] * gb;
    dl[i] = bl;
    dr[i] = br;
    ml[i] = ml[i] * g - bl;
    mr[i] = mr[i] * g - br;
  }
  return { beat: { left: dl, right: dr }, rest: { left: ml, right: mr } };
}
