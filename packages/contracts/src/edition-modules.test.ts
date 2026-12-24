import { describe, expect, it } from 'vitest';
import { DEFAULT_MODULE_VISIBILITY, enabledEditionSections } from './edition-modules.js';

const keys = (...args: Parameters<typeof enabledEditionSections>) => enabledEditionSections(...args).map((section) => section.key);

describe('enabledEditionSections', () => {
  const about = { viewKey: 'about', published: true, bbcode: '[h2]About[/h2]' } as const;

  it('lists about only when its sheet is published', () => {
    expect(keys(DEFAULT_MODULE_VISIBILITY)).not.toContain('about');
    expect(keys(DEFAULT_MODULE_VISIBILITY, [{ ...about, published: false }])).not.toContain('about');
    expect(keys(DEFAULT_MODULE_VISIBILITY, [about])).toContain('about');
  });

  it('always lists rules: the default sheet explains the format', () => {
    expect(keys(DEFAULT_MODULE_VISIBILITY)).toContain('rules');
  });

  it('hides the sections of a module that is off', () => {
    expect(keys({ ...DEFAULT_MODULE_VISIBILITY, stats: false })).not.toContain('stats');
  });
});
