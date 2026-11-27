import { describe, expect, it } from 'vitest';
import { backingSize, DEFAULT_RESOLUTION, MAX_BACKING_SIDE, previewSize, RESOLUTIONS } from '../src/backing';
import { sanitize } from '../src/settings';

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

describe('preview resolution', () => {
  const wide = { width: 1280, height: 720 };
  const tall = { width: 720, height: 1280 };

  it('a fixed resolution sets the short side and keeps the aspect', () => {
    expect(previewSize(wide, '1080', 2400, 2)).toEqual({ width: 1920, height: 1080 });
    expect(previewSize(wide, '720', 2400, 2)).toEqual({ width: 1280, height: 720 });
    expect(previewSize(tall, '540', 300, 1)).toEqual({ width: 540, height: 960 });
    expect(previewSize({ width: 1080, height: 1080 }, '1440', 500, 1)).toEqual({ width: 1440, height: 1440 });
  });

  it('screen follows the display like backingSize, and 1080p is the default', () => {
    expect(previewSize(wide, 'screen', 1600, 1.5)).toEqual(backingSize(wide, 1600, 1.5));
    expect(DEFAULT_RESOLUTION).toBe('1080');
    expect(RESOLUTIONS).toContain('720');
  });

  it('settings keep a known resolution and fall back on anything else', () => {
    expect(sanitize({ resolution: '720' }).resolution).toBe('720');
    expect(sanitize({ resolution: 4000 }).resolution).toBe('1080');
    expect(sanitize(null).resolution).toBe('1080');
  });
});
