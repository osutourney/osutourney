import { describe, expect, it } from 'vitest';
import { groupSiteNav } from './site-nav-groups.js';

describe('groupSiteNav', () => {
  it('orders links inside their group and leaves empty groups out', () => {
    const groups = groupSiteNav([{ key: 'teams' }, { key: 'mappools' }, { key: 'schedule' }, { key: 'page:faq' }]);
    expect(groups.map((group) => [group.key, group.links.map((link) => link.key)])).toEqual([
      ['compete', ['schedule', 'mappools']],
      ['people', ['teams']],
      ['pages', ['page:faq']],
    ]);
    expect(groups[0]!.links.map((link) => link.color)).toEqual(['sky', 'rose']);
  });
});
