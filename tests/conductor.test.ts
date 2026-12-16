import { expect, it } from 'vitest';
import { score, wrap } from '../src/conductor/score';

it('repeats on the transport without a stale cut', () => {
  expect(wrap(64)).toBe(0);
  expect(score(64, 16)).toEqual(score(0, -Infinity));
  expect(score(52, -Infinity).portal).toBe(1);
  expect(score(57, -Infinity).overhead).toBe(1);
  expect(score(64, -Infinity).approach).toBe(0);
});
it('hides the cut behind a closed lid and returns to the show', () => {
  expect(score(9.5, 10).reverse).toBe(0);
  expect(score(10, 10).blink).toBe(1);
  expect(score(10, 10).reverse).toBe(1);
  expect(score(14, 10).reverse).toBe(0);
});
