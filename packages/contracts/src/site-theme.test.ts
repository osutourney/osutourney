import { describe, expect, it } from 'vitest';
import { sanitizeSiteTheme } from './site-theme.js';

describe('sanitizeSiteTheme', () => {
  it('keeps palette colours (null = inherit), images, base colours and module toggles', () => {
    const theme = sanitizeSiteTheme({
      colors: { primary: '#e0457b', accent: null },
      images: { banner: 'https://cdn.example.com/b.webp', icon: null },
      primaryColor: '#22d3ee',
      settings: { modules: { brackets: true, stats: false, junk: 'yes' } },
    });
    expect(theme).toEqual({
      colors: { primary: '#e0457b', accent: null },
      images: { banner: 'https://cdn.example.com/b.webp', icon: null },
      primaryColor: '#22d3ee',
      settings: { modules: { brackets: true, stats: false } },
    });
  });

  it('drops fonts, shape and background effects: the base theme owns them now', () => {
    const theme = sanitizeSiteTheme({
      sizes: { radiusPx: 12, cardStyle: 'glass' },
      fonts: { bodyWeight: 500, baseSize: 17 },
      backgroundEffects: { blur: 8 },
      colors: { primary: '#e0457b' },
    });
    expect(theme).toEqual({ colors: { primary: '#e0457b' } });
  });

  it('drops a whole group when any value is invalid or unknown', () => {
    expect(sanitizeSiteTheme({ colors: { primary: 'javascript:alert(1)' } }).colors).toBeUndefined();
    expect(sanitizeSiteTheme({ colors: { neon: '#fff' } }).colors).toBeUndefined();
    expect(sanitizeSiteTheme({ images: { banner: 'javascript:alert(1)' } }).images).toBeUndefined();
    expect(sanitizeSiteTheme({ images: {} }).images).toBeUndefined();
    expect(sanitizeSiteTheme({ primaryColor: 'url(x)' }).primaryColor).toBeUndefined();
  });
});
