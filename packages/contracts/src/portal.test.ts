import { describe, expect, it } from 'vitest';
import {
  editionPortalSchema,
  portalBlockSchema,
  portalPageSchema,
} from './portal.js';

describe('portalBlockSchema nesting', () => {
  it('accepts a box with nested leaves', () => {
    const parsed = portalBlockSchema.parse({
      id: 'box-1',
      type: 'box',
      style: {},
      props: { layout: 'row', gap: 12 },
      children: [
        { id: 'h1', type: 'heading', style: {}, props: { text: 'Hi', level: 2 } },
        { id: 't1', type: 'text', style: {}, props: { text: 'Body' } },
      ],
    });
    expect(parsed.type).toBe('box');
    expect(parsed.children).toHaveLength(2);
  });

  it('accepts division_id on embeds', () => {
    const parsed = portalBlockSchema.parse({
      id: 'e1',
      type: 'embed_schedule',
      style: {},
      props: { limit: 10, division_id: '42' },
    });
    expect(parsed.props).toMatchObject({ limit: 10, division_id: 42 });
  });

  it('rejects pages that nest too deep', () => {
    const deep = (depth: number): unknown => {
      if (depth <= 0) return { id: 'leaf', type: 'text', style: {}, props: { text: 'x' } };
      return {
        id: `box-${depth}`,
        type: 'box',
        style: {},
        props: { layout: 'stack' },
        children: [deep(depth - 1)],
      };
    };
    expect(() => portalPageSchema.parse({
      id: 'p1',
      slug: 'home',
      title: 'Home',
      published: true,
      order: 0,
      blocks: [deep(7)],
    })).toThrow();
  });

  it('requires systemKey for system pages', () => {
    expect(() => portalPageSchema.parse({
      id: 'p1',
      slug: 'schedule',
      title: 'Schedule',
      published: true,
      order: 0,
      kind: 'system',
      blocks: [],
    })).toThrow();
  });

  it('accepts optional SEO fields within limits', () => {
    const parsed = portalPageSchema.parse({
      id: 'p1',
      slug: 'rules',
      title: 'Rules',
      published: true,
      order: 0,
      seoTitle: 'Official rules',
      seoDescription: 'Read the tournament rules before you register.',
      seoKeywords: ['rules', 'osu'],
      blocks: [],
    });
    expect(parsed.seoTitle).toBe('Official rules');
    expect(parsed.seoKeywords).toEqual(['rules', 'osu']);
  });

  it('rejects SEO fields that exceed limits', () => {
    expect(() => portalPageSchema.parse({
      id: 'p1',
      slug: 'rules',
      title: 'Rules',
      published: true,
      order: 0,
      seoTitle: 'x'.repeat(71),
      blocks: [],
    })).toThrow();
    expect(() => portalPageSchema.parse({
      id: 'p1',
      slug: 'rules',
      title: 'Rules',
      published: true,
      order: 0,
      seoKeywords: Array.from({ length: 17 }, (_, i) => `tag${i}`),
      blocks: [],
    })).toThrow();
  });

  it('parses a portal with module elements', () => {
    const portal = editionPortalSchema.parse({
      pages: [{
        id: 'home',
        slug: 'home',
        title: 'Home',
        published: true,
        order: 0,
        kind: 'system',
        systemKey: 'home',
        blocks: [
          { id: 'ov', type: 'module_overview', style: {}, props: {} },
          {
            id: 'box',
            type: 'box',
            style: {},
            props: { layout: 'stack' },
            children: [{ id: 'sched', type: 'module_schedule', style: {}, props: {} }],
          },
        ],
      }],
    });
    expect(portal.pages[0]?.blocks[1]?.type).toBe('box');
  });
});
