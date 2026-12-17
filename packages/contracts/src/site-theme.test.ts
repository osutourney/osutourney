import { describe, expect, it } from 'vitest';
import { sanitizeSiteTheme } from './site-theme.js';

describe('sanitizeSiteTheme', () => {
  it('keeps the new shape and typography keys, including null (clear) values', () => {
    const theme = sanitizeSiteTheme({
      sizes: {
        radiusPx: 12,
        radiusCards: 'xl',
        borderWidth: 'thick',
        shadow: 'soft',
        cardStyle: 'glass',
        atmosphere: 'vivid',
        chipStyle: 'bold',
        contentWidth: 'wide',
        radius: null,
      },
      fonts: { bodyWeight: 500, baseSize: 17, headingScale: 1.2, lineHeight: 1.5, letterSpacing: 0.02, bodyFontFile: 'https://cdn/b.woff2', googleBodyFont: null },
      backgroundEffects: { blur: 8, brightness: 0.85, opacity: 0.6, overlay: '#000000', overlayOpacity: 0.35, contrast: null },
    });
    expect(theme.sizes).toMatchObject({
      radiusPx: 12,
      radiusCards: 'xl',
      cardStyle: 'glass',
      atmosphere: 'vivid',
      chipStyle: 'bold',
      radius: null,
    });
    expect(theme.fonts).toMatchObject({ bodyWeight: 500, baseSize: 17, bodyFontFile: 'https://cdn/b.woff2', googleBodyFont: null });
    expect(theme.backgroundEffects).toMatchObject({ blur: 8, brightness: 0.85, opacity: 0.6, overlay: '#000000', contrast: null });
  });

  it('drops a whole group when any value is out of range or unknown', () => {
    expect(sanitizeSiteTheme({ sizes: { radiusPx: 99 } }).sizes).toBeUndefined();
    expect(sanitizeSiteTheme({ sizes: { cardStyle: 'neon' } }).sizes).toBeUndefined();
    expect(sanitizeSiteTheme({ fonts: { baseSize: 40 } }).fonts).toBeUndefined();
    expect(sanitizeSiteTheme({ fonts: { headingFontFile: 'javascript:alert(1)' } }).fonts).toBeUndefined();
    expect(sanitizeSiteTheme({ fonts: { bodyWeight: 450.5 } }).fonts).toBeUndefined();
    expect(sanitizeSiteTheme({ backgroundEffects: { blur: 99 } }).backgroundEffects).toBeUndefined();
    expect(sanitizeSiteTheme({ backgroundEffects: { overlay: 'javascript:alert(1)' } }).backgroundEffects).toBeUndefined();
  });
});
