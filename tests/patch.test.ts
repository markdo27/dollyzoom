import { it, expect } from 'vitest';
import { original, wire, readPatch, eventBeat, decodeBank, presets } from '../src/conductor/patch';
it('allows fan-out, replacement and unplugging without modifying the original', () => {
  const a = wire(wire(original, 'decay', 'left'), 'decay', 'right');
  expect(a.routes).toMatchObject({ left: 'decay', centre: 'eye', right: 'decay' });
  expect(wire(a, null, 'left').routes.left).toBeNull();
  expect(original.routes.left).toBe('eye');
  expect(wire(a, 'eye', 'cut')).toBe(a);
  expect(wire(a, 'blink', 'portal')).toBe(a);
});
it('round trips valid routes only', () => {
  for (const p of presets.values()) expect(readPatch(JSON.parse(JSON.stringify(p)))).toEqual(p);
  const bad = { routes: { ...original.routes, cut: 'eye' }, memory: 0.5 };
  const bank = decodeBank(
    JSON.stringify([
      ['Night', original],
      ['Broken', bad],
      ['Phố Nhìn Lại', original],
      ['NaN', { ...original, memory: 2 }],
    ]),
  );
  expect([...bank]).toEqual([['Night', original]]);
  expect(readPatch({ memory: 0, routes: {} })).toBeNull();
});
it('keeps periodic triggers beat-locked and disconnection silent', () => {
  expect(eventBeat('loop', 31.9, 12)).toBe(16);
  expect(eventBeat('loop', 32, 12)).toBe(32);
  expect(eventBeat('blink', 32, 33)).toBe(33);
  expect(eventBeat(null, 32, 33)).toBe(-Infinity);
});
