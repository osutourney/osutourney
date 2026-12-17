import { describe, expect, it } from 'vitest';
import { validateFontUpload } from './index.js';

function bytes(tag: string, size = 32): Buffer {
  const buffer = Buffer.alloc(size);
  buffer.write(tag, 0, 'latin1');
  return buffer;
}

describe('validateFontUpload', () => {
  it('accepts woff2, woff, otf and ttf files with matching signatures', () => {
    expect(validateFontUpload('Brand.WOFF2', bytes('wOF2'))).toBe('.woff2');
    expect(validateFontUpload('brand.woff', bytes('wOFF'))).toBe('.woff');
    expect(validateFontUpload('brand.otf', bytes('OTTO'))).toBe('.otf');
    expect(validateFontUpload('brand.ttf', Buffer.from([0, 1, 0, 0, ...new Array(28).fill(0)]))).toBe('.ttf');
  });

  it('rejects other extensions', () => {
    expect(() => validateFontUpload('brand.exe', bytes('wOF2'))).toThrow('Unsupported font extension');
    expect(() => validateFontUpload('brand', bytes('wOF2'))).toThrow('Unsupported font extension');
  });

  it('rejects content that does not match the extension', () => {
    expect(() => validateFontUpload('brand.woff2', bytes('wOFF'))).toThrow('does not match');
    expect(() => validateFontUpload('brand.ttf', bytes('<html>'))).toThrow('does not match');
  });

  it('rejects files over 2MB', () => {
    expect(() => validateFontUpload('brand.woff2', bytes('wOF2', 2 * 1024 * 1024 + 1))).toThrow('2MB');
  });
});
