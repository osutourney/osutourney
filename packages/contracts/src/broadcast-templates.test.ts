import { describe, expect, it } from 'vitest';
import {
  formatBroadcastSide,
  renderBroadcastTemplate,
  resolveBroadcastTemplates,
  broadcastTemplateVars,
} from './broadcast-templates.js';

describe('formatBroadcastSide', () => {
  it('prefixes a positive seed', () => {
    expect(formatBroadcastSide('Alpha', 3)).toBe('#3 Alpha');
  });

  it('keeps the plain name without a seed', () => {
    expect(formatBroadcastSide('Alpha')).toBe('Alpha');
    expect(formatBroadcastSide('Alpha', null)).toBe('Alpha');
    expect(formatBroadcastSide('Alpha', 0)).toBe('Alpha');
  });
});

describe('resolveBroadcastTemplates', () => {
  it('lets later sources override per field', () => {
    expect(
      resolveBroadcastTemplates(
        { broadcast: { streamTitle: 'A', announcement: 'Ann A' } },
        { broadcast: { streamTitle: 'B' } },
      ),
    ).toEqual({ streamTitle: 'B', announcement: 'Ann A' });
  });

  it('ignores empty strings', () => {
    expect(
      resolveBroadcastTemplates(
        { streamTitle: 'A' },
        { streamTitle: '   ' },
      ),
    ).toEqual({ streamTitle: 'A' });
  });
});

describe('renderBroadcastTemplate', () => {
  it('fills tokens and drops empty optional segments', () => {
    const vars = broadcastTemplateVars({
      tournament: 'Cup',
      stage: '',
      event: '',
      home: '#1 A',
      away: '#8 B',
    });
    expect(renderBroadcastTemplate('{tournament} | {stage}\n{event}: ({home}) vs ({away})', vars))
      .toBe('Cup\n(#1 A) vs (#8 B)');
  });
});
