import { describe, expect, it } from 'vitest';
import { copiedEditionSettings } from './edition-settings.js';

describe('copiedEditionSettings', () => {
  it('takes the rules and none of the run or the server state', () => {
    expect(copiedEditionSettings({
      matchRules: { bestOf: 9 }, rosterRules: { min: 1 }, structure: { groups: 4 },
      irc: { secret: 'x' }, discordSetup: { channel: '1' }, branding: {}, appeals_open: true,
      setupCompletedAt: '2030-01-01', screeningEndsAt: '2030-01-02',
    })).toEqual({ matchRules: { bestOf: 9 }, rosterRules: { min: 1 }, structure: { groups: 4 } });
  });
});
