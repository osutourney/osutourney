import { describe, expect, it } from 'vitest';
import { sitePageInputSchema } from './site-pages.js';

describe('sitePageInputSchema', () => {
  it('accepts a custom BBCode page', () => {
    expect(sitePageInputSchema.safeParse({ slug: 'rules-faq', title: 'FAQ', bbcode: '[b]hi[/b]' }).success).toBe(true);
  });
  it('lets a view page keep the static view with null bbcode', () => {
    expect(sitePageInputSchema.safeParse({ slug: 'teams', title: 'Teams', viewKey: 'teams' }).success).toBe(true);
  });
  it('rejects a custom page without bbcode', () => {
    expect(sitePageInputSchema.safeParse({ slug: 'empty', title: 'Empty' }).success).toBe(false);
  });
  it('rejects non-kebab slugs and oversize source', () => {
    expect(sitePageInputSchema.safeParse({ slug: 'Bad Slug', title: 'x', bbcode: 'a' }).success).toBe(false);
    expect(sitePageInputSchema.safeParse({ slug: 'big', title: 'x', bbcode: 'a'.repeat(70000) }).success).toBe(false);
  });
});
