import { describe, expect, it } from 'vitest';
import { buildNotificationTemplate } from './templates.js';
describe('staff shift notices', () => {
  const vars = { event: 'vacancy', shiftId: 7, role: 'referee', matchup: 'Q1', editionName: 'Cup', at: 0 };
  it('offers the place with a button the bot understands', () => {
    const built = buildNotificationTemplate('staff_shift', vars, 'es');
    expect(JSON.stringify(built.components)).toContain('shift:take:7');
  });
});
