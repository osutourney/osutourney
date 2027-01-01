import { describe, expect, it } from 'vitest';
import { copiedDiscordSetup } from './edition-settings.js';

describe('copiedDiscordSetup', () => {
  it('keeps the layout and forgets what was created for the earlier edition', () => {
    expect(copiedDiscordSetup({
      discordSetup: {
        status: 'applied',
        categories: [{ id: 'main', name: 'Edition', discordCategoryId: '111' }],
        channels: [{ name: 'rules', discordChannelId: '222' }],
        roles: [{ name: 'Player', mode: 'create', discordRoleId: '333' }, { name: 'Staff', mode: 'link', discordRoleId: '444' }],
      },
    })).toEqual({
      categories: [{ id: 'main', name: 'Edition' }],
      // Created again, so with its permissions.
      channels: [{ name: 'rules', syncPermissions: true }],
      roles: [{ name: 'Player', mode: 'create' }, { name: 'Staff', mode: 'link', discordRoleId: '444' }],
    });
  });

  it('copies nothing when there is no layout', () => {
    expect(copiedDiscordSetup({})).toBeUndefined();
  });
});
