import type { InviteEffect } from '@osutourney/contracts/outbox';
import type { NotifyService } from './notify-service.js';

/** Sends the DM of a recorded invitation. */
export async function handleInviteEffect(
  notify: Pick<NotifyService, 'enqueue'>,
  effect: InviteEffect,
  frontendUrl: string,
): Promise<void> {
  if (effect.type === 'roster.team_invited') {
    const { user_id, discord_id, teamName, edition, language } = effect.payload;
    const site = frontendUrl.replace(/\/+$/, '');
    await notify.enqueue({
      channel: `dm:${discord_id}`,
      edition_id: edition.id,
      user_id,
      template: 'team_invite',
      payload: {},
      vars: {
        teamName,
        editionName: edition.name,
        inviteUrl: `${site}/${language}/tournaments/${edition.tournament_id}/editions/${edition.id}/my-team`,
      },
    });
    return;
  }
  const { user_id, discord_id, edition_id, editionName, teamName, inviteUrl } = effect.payload;
  if (!discord_id) return;
  await notify.enqueue({
    channel: `dm:${discord_id}`,
    edition_id: edition_id ?? undefined,
    user_id,
    template: 'team_invite',
    payload: {},
    vars: { teamName, editionName: editionName ?? 'Team sheet', inviteUrl },
  });
}
