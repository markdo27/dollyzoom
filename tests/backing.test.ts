import { describe, expect, it } from 'vitest';
import { backingSize, MAX_BACKING_SIDE } from '../src/backing';

const HD = { width: 1280, height: 720 };

describe('backingSize', () => {
  it('matches the on-screen device pixels when the canvas is shown larger', () => {
    expect(backingSize(HD, 1232, 1.5)).toEqual({ width: 1848, height: 1040 });
  });

  it('never drops below the output size', () => {
    expect(backingSize(HD, 400, 1)).toEqual(HD);
    expect(backingSize(HD, 0, 2)).toEqual(HD);
    expect(backingSize(HD, Number.NaN, Number.NaN)).toEqual(HD);
  });

  it('caps the long side for very large displays', () => {
    const s = backingSize(HD, 3000, 2);
    expect(s.width).toBe(MAX_BACKING_SIDE);
    expect(s.height).toBe(1440);
  });

  it('keeps the aspect of portrait outputs', () => {
    const s = backingSize({ width: 720, height: 1280 }, 600, 2);
    expect(s).toEqual({ width: 1200, height: 2133 });
  });
});
