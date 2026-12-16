export const sources = { eye: 'The Eye', decay: 'Decay', blink: 'Blink', loop: '16 beats' } as const;
export const targets = {
  left: 'Left',
  centre: 'Centre',
  right: 'Right',
  portal: 'Portal',
  cut: 'Cut',
  punch: 'Punch',
} as const;
export type Source = keyof typeof sources;
export type Target = keyof typeof targets;
export type Patch = { routes: Record<Target, Source | null>; memory: number };
export const original: Patch = {
  routes: { left: 'eye', centre: 'eye', right: 'eye', portal: 'decay', cut: 'blink', punch: null },
  memory: 0.5,
};
export const presets = new Map<string, Patch>([
  ['Phố Nhìn Lại', original],
  [
    'Inside Out',
    {
      routes: { left: 'decay', centre: 'eye', right: 'decay', portal: 'eye', cut: 'blink', punch: 'loop' },
      memory: 1,
    },
  ],
  [
    'Signal Loss',
    {
      routes: { left: null, centre: 'decay', right: null, portal: 'decay', cut: 'loop', punch: 'blink' },
      memory: 0,
    },
  ],
]);
export function compatible(s: Source, t: Target) {
  return (s === 'eye' || s === 'decay') === (t !== 'cut' && t !== 'punch');
}
export function wire(p: Patch, s: Source | null, t: Target): Patch {
  if (s !== null && !compatible(s, t)) return p;
  return { ...p, routes: { ...p.routes, [t]: s } };
}
export function readPatch(input: unknown): Patch | null {
  if (!input || typeof input !== 'object' || !('memory' in input) || !('routes' in input)) return null;
  const { memory, routes } = input;
  if (
    typeof memory !== 'number' ||
    !Number.isInteger(memory * 8) ||
    memory < 0 ||
    memory > 1 ||
    !routes ||
    typeof routes !== 'object'
  )
    return null;
  const copy = { ...original.routes };
  for (const t of Object.keys(targets) as Target[]) {
    const s = (routes as Record<string, unknown>)[t];
    if (s === null) copy[t] = null;
    else if (typeof s === 'string' && Object.hasOwn(sources, s) && compatible(s as Source, t))
      copy[t] = s as Source;
    else return null;
  }
  return { routes: copy, memory };
}
export function eventBeat(s: Source | null, b: number, tracked: number) {
  if (s === 'loop') return Math.floor(b / 16) * 16;
  return s === 'blink' ? tracked : -Infinity;
}
export function decodeBank(json: string) {
  const bank = new Map<string, Patch>();
  const rows: unknown = JSON.parse(json);
  if (!Array.isArray(rows)) throw Error('Expected a preset bank');
  for (const row of rows) {
    if (!Array.isArray(row)) continue;
    const [name, raw] = row;
    const patch = readPatch(raw);
    if (patch && typeof name === 'string' && name.trim() && name.length <= 48 && !presets.has(name.trim()))
      bank.set(name.trim(), patch);
  }
  return bank;
}
