import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { patchSuperdoughPool, superdoughPool } from '../tools/superdough-pool';

const require = createRequire(import.meta.url);
const superdoughFile = join(dirname(require.resolve('superdough/package.json')), 'dist', 'index.mjs');

describe('superdough pool patch', () => {
  it('limits the installed superdough pool to the current audio context', () => {
    const code = readFileSync(superdoughFile, 'utf8');
    const patched = patchSuperdoughPool(code);
    expect(patched).not.toBe(code);
    expect(patched).toMatch(/(\w+) != null && \1\.context === \w+ && \w+\(\1\)/);
    expect(patched.length - code.length).toBeLessThan(40);
  });

  it('fails loudly when superdough changes shape', () => {
    expect(() => patchSuperdoughPool('export const x = 1;')).toThrow(/superdough-pool/);
  });

  it('patches only superdough', () => {
    expect(superdoughPool.transform('const a = 1;', '/x/node_modules/three/build/three.module.js')).toBeNull();
    const code = 'const p = () => (ze = new AudioContext(), ze); o = n.pop()?.deref(), o != null && Gn(o)';
    const out = superdoughPool.transform(code, '/x/node_modules/superdough/dist/index.mjs?v=1');
    expect(out?.code).toContain('o != null && o.context === ze && Gn(o)');
  });
});
