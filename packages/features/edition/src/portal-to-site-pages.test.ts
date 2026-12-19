import { describe, expect, it } from 'vitest';
import {
  legacyRichTextToBbcode, portalBlocksToBbcode, portalToSitePages, slimSiteTheme, slugifyPageSlug,
} from './domain/portal-to-site-pages.js';

describe('legacyRichTextToBbcode', () => {
  it('maps markdown-ish inline syntax', () => {
    expect(legacyRichTextToBbcode('**a** __b__ ~~c~~ *d* `e`')).toBe('[b]a[/b] [u]b[/u] [s]c[/s] [i]d[/i] [code]e[/code]');
  });
  it('maps http links and escapes stray brackets', () => {
    expect(legacyRichTextToBbcode('see [docs](https://x.test/a) [raw]')).toBe('see [url=https://x.test/a]docs[/url] ［raw］');
  });
  it('does not turn javascript: links into tags', () => {
    expect(legacyRichTextToBbcode('[x](javascript:alert(1))')).not.toContain('[url=');
  });
});

describe('portalBlocksToBbcode', () => {
  it('converts content blocks, recurses containers and drops modules', () => {
    const blocks = [
      { type: 'heading', props: { text: 'Rules', level: 1 } },
      { type: 'box', props: {}, children: [
        { type: 'text', props: { text: 'Be **nice**' } },
        { type: 'module_teams', props: {} },
        { type: 'image', props: { src: 'https://img.test/a.png' } },
        { type: 'divider', props: {} },
      ] },
      { type: 'button', props: { label: 'Join', url: 'https://discord.gg/x' } },
      { type: 'button', props: { label: 'Rel', url: '/relative' } },
    ];
    expect(portalBlocksToBbcode(blocks)).toBe(
      '[h1]Rules[/h1]\n\nBe [b]nice[/b]\n\n[img]https://img.test/a.png[/img]\n\n[hr]\n\n[url=https://discord.gg/x]Join[/url]',
    );
  });
});

describe('portalToSitePages', () => {
  it('keeps custom pages in order with unique slugs and skips system/empty pages', () => {
    const result = portalToSitePages({ pages: [
      { kind: 'system', systemKey: 'home', slug: 'home', title: 'Home', blocks: [{ type: 'module_overview', props: {} }] },
      { kind: 'custom', slug: 'FAQ página', title: 'FAQ', order: 2, published: true, blocks: [{ type: 'text', props: { text: 'hi' } }] },
      { kind: 'custom', slug: 'faq-pagina', title: 'FAQ 2', order: 1, blocks: [{ type: 'text', props: { text: 'yo' } }] },
      { kind: 'custom', slug: 'empty', title: 'Empty', blocks: [] },
    ] });
    expect(result.skippedSystem).toBe(1);
    expect(result.skippedEmpty).toBe(1);
    expect(result.pages.map((p) => [p.slug, p.published])).toEqual([['faq-pagina', false], ['faq-pagina-2', true]]);
  });
  it('slugifies accents and falls back', () => {
    expect(slugifyPageSlug('Reglas Ñandú!', 'x')).toBe('reglas-nandu');
    expect(slugifyPageSlug('!!!', 'page-1')).toBe('page-1');
  });
});

describe('slimSiteTheme', () => {
  it('keeps only valid colors and images, folding legacy keys', () => {
    expect(slimSiteTheme({
      primaryColor: '#ff0066',
      colors: { accent: 'rgb(1,2,3)', link: 'not-a-color' },
      fonts: { bodyFont: 'Comic' },
      sizes: { radius: 'full' },
      images: { banner: 'https://i.test/b.png', cover: 'javascript:x' },
    })).toEqual({
      colors: { primary: '#ff0066', accent: 'rgb(1,2,3)' },
      images: { banner: 'https://i.test/b.png' },
    });
  });
});
