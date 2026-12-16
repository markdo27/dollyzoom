export const wrap = (b: number) => ((b % 64) + 64) % 64;
export function fade(a: number, z: number, b: number) {
  const x = Math.min(1, Math.max(0, (b - a) / (z - a)));
  return x * x * (3 - 2 * x);
}
export function score(beat: number, cut: number) {
  const b = wrap(beat);
  const local = beat - cut;
  const blink = Math.max(1 - fade(0.08, 0.44, Math.abs(local)), 1 - fade(0.05, 0.42, Math.abs(b - 63.5)));
  const reverse = local >= 0 && local < 4 ? 1 - fade(3, 4, local) : 0;
  return {
    b,
    blink,
    reverse,
    phase: b < 16 ? 'STREET' : b < 32 ? 'WITNESS' : b < 48 ? 'GAZE' : b < 56 ? 'DECAY' : 'RETURN',
    approach: fade(40, 51, b) * (1 - fade(55, 57, b)),
    portal: fade(48, 51, b) * (1 - fade(55, 56, b)),
    overhead: fade(54, 56, b) * (1 - fade(57, 64, b)),
    title: fade(31, 33, b) * (1 - fade(39, 41, b)),
  };
}
