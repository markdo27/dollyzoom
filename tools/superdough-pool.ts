// superdough (Strudel's synth, AGPL-3.0-or-later) keeps one global pool of reusable audio nodes
// (filters, compressors, worklet oscillators) with no note of the audio context they belong to.
// The app renders every Strudel song on a fresh OfflineAudioContext, so a node pooled by one render
// could be handed to the next, and connecting it failed with "cannot connect to an AudioNode
// belonging to a different audio context": that note went silent. This patch makes the pool skip
// nodes from any context but the current one; they are left for the garbage collector.
//
// The patch edits superdough's built file, so it fails the build loudly when an update changes that
// code, rather than shipping the bug again quietly.

/** The file the patch applies to. */
const TARGET = /[\\/]superdough[\\/]dist[\\/]index\.mjs$/;
/** `const pn = () => (ze = new AudioContext(), ze)`: captures the current-context variable. */
const CONTEXT_VAR = /\(\s*(\w+)\s*=\s*new AudioContext\(\)\s*,\s*\1\s*\)/g;
/** `o = n.pop()?.deref(), o != null && Gn(o)`: the pool lookup. */
const POOL_LOOKUP = /(\w+)\s*=\s*(\w+)\.pop\(\)\?\.deref\(\)\s*,\s*\1\s*!=\s*null\s*&&\s*(\w+)\(\1\)/g;

function onlyMatch(code: string, pattern: RegExp, what: string): RegExpMatchArray {
  const found = [...code.matchAll(pattern)];
  if (found.length !== 1) {
    throw new Error(`superdough-pool: expected one ${what} in superdough, found ${found.length}; check tools/superdough-pool.ts against the new version.`);
  }
  return found[0];
}

/** Returns superdough's built code with the pool limited to the current audio context. */
export function patchSuperdoughPool(code: string): string {
  const [, contextVar] = onlyMatch(code, CONTEXT_VAR, 'audio context variable');
  const lookup = onlyMatch(code, POOL_LOOKUP, 'node pool lookup');
  const [whole, node, pool, alive] = lookup;
  const fixed = `${node} = ${pool}.pop()?.deref(), ${node} != null && ${node}.context === ${contextVar} && ${alive}(${node})`;
  const at = lookup.index ?? 0;
  return code.slice(0, at) + fixed + code.slice(at + whole.length);
}

/** Vite and Rolldown plugin: applies the patch in builds and in the dev server's dependency bundle. */
export const superdoughPool = {
  name: 'superdough-pool',
  transform(code: string, id: string): { code: string; map: null } | null {
    if (!TARGET.test(id.split('?')[0])) return null;
    return { code: patchSuperdoughPool(code), map: null };
  },
};
