import { describe, expect, it } from 'vitest';
import { DEFAULT_MODULE_VISIBILITY, enabledEditionSections } from './edition-modules.js';

const keys = (...args: Parameters<typeof enabledEditionSections>) => enabledEditionSections(...args).map((section) => section.key);

describe('enabledEditionSections', () => {
  const rules = { viewKey: 'rules', published: true, bbcode: '[h2]Rules[/h2]' } as const;

  it('lists rules and about only when their sheet is published', () => {
    expect(keys(DEFAULT_MODULE_VISIBILITY)).not.toContain('rules');
    expect(keys(DEFAULT_MODULE_VISIBILITY, [{ ...rules, published: false }])).not.toContain('rules');
    expect(keys(DEFAULT_MODULE_VISIBILITY, [rules])).toContain('rules');
    expect(keys(DEFAULT_MODULE_VISIBILITY, [rules])).not.toContain('about');
  });

  it('hides the sections of a module that is off', () => {
    expect(keys({ ...DEFAULT_MODULE_VISIBILITY, stats: false })).not.toContain('stats');
  });
});
