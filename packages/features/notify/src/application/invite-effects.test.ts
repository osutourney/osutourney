import { describe, expect, it, vi } from 'vitest';
import { handleInviteEffect } from './invite-effects.js';

describe('handleInviteEffect', () => {
  it('links the player to My team in the tournament language', async () => {
    const enqueue = vi.fn();
    await handleInviteEffect({ enqueue }, {
      type: 'roster.team_invited',
      payload: { user_id: 1, discord_id: '42', teamName: 'A', edition: { id: 3, name: 'Cup', tournament_id: 2 }, language: 'en' },
    }, 'https://site.test/');
    expect(enqueue).toHaveBeenCalledWith(expect.objectContaining({
      channel: 'dm:42',
      vars: { teamName: 'A', editionName: 'Cup', inviteUrl: 'https://site.test/en/tournaments/2/editions/3/my-team' },
    }));
  });

  it('sends nothing to someone without Discord', async () => {
    const enqueue = vi.fn();
    await handleInviteEffect({ enqueue }, {
      type: 'product.workspace_invited',
      payload: { user_id: 1, discord_id: null, edition_id: null, editionName: null, teamName: 'A' },
    }, 'https://site.test');
    expect(enqueue).not.toHaveBeenCalled();
  });
});
