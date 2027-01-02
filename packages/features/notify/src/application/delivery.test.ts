import { notificationTemplateKindSchema } from '@osutourney/contracts/platform-features';
import type { DbPair } from '@osutourney/database';
import { describe, expect, it } from 'vitest';
import {
  buildDiscordMessageBody, buildNotificationTemplate, buildNotifyJobPayload,
  createNotificationStore, deliveryPatch, jobRunPatch, mergeTemplatePayload, parseDeliveryTarget, NotifyService,
} from '../index.js';

const textOf = (built: Record<string, unknown>) => {
  const embed = (built.embeds as Array<Record<string, unknown>> | undefined)?.[0];
  return [built.content, embed?.title, embed?.description, ...((embed?.fields as Array<{ value: string }>) ?? []).map((field) => field.value), (embed?.footer as { text?: string })?.text]
    .filter(Boolean).join('\n');
};

describe('notify delivery helpers', () => {
  it('builds a job payload with event, notification, and job run ids', () => {
    const n = 1;
    const j = 2;
    const e = 3;
    const job = buildNotifyJobPayload(n, j, e);
    expect(job).toEqual({ event_id: e, notification_id: n, job_run_id: j });
  });

  it('parses channel, dm, and webhook delivery targets', () => {
    expect(parseDeliveryTarget('https://discord.com/api/webhooks/1/x')).toEqual({
      mode: 'webhook', url: 'https://discord.com/api/webhooks/1/x',
    });
    expect(parseDeliveryTarget('dm:12345')).toEqual({ mode: 'dm', discordUserId: '12345' });
    expect(parseDeliveryTarget('channel:999')).toEqual({ mode: 'channel', channelId: '999' });
    expect(parseDeliveryTarget('999')).toEqual({ mode: 'channel', channelId: '999' });
  });

  it('renders Nest-aligned templates', () => {
    expect(textOf(buildNotificationTemplate('staff_apply', { editionName: 'OWC', name: 'Bob' })))
      .toContain('Bob');
    expect(textOf(buildNotificationTemplate('staff_decision', { editionName: 'OWC', accepted: true })))
      .toContain('accepted');
    expect(textOf(buildNotificationTemplate('staff_decision', { editionName: 'OWC', accepted: false })))
      .toContain('rejected');
    expect(textOf(buildNotificationTemplate('team_invite', { editionName: 'OWC', teamName: 'Alpha' })))
      .toContain('Alpha');
    expect(textOf(buildNotificationTemplate('team_member_added', { editionName: 'OWC', teamName: 'Alpha' })))
      .toContain('Alpha');
    expect(textOf(buildNotificationTemplate('team_member_verify', {
      editionName: 'OWC', teamName: 'Alpha', verifyUrl: 'https://example/verify',
    }))).toContain('https://example/verify');
    expect(textOf(buildNotificationTemplate('registrations_closed', { editionName: 'OWC', kind: 'staff' })))
      .toContain('Staff registrations');
    expect(textOf(buildNotificationTemplate('lifecycle', { editionName: 'OWC', status: 'active' })))
      .toContain('active');
    expect(textOf(buildNotificationTemplate('scores_locked', { editionName: 'OWC', lobbyIndex: '2' })))
      .toContain('lobby #2');
    expect(buildNotificationTemplate('lobby_reminder', {
      editionName: 'OWC', matchup: 'A vs B', minutes: '10', when: 'soon', lobbyIndex: '3',
    }).embeds).toBeTruthy();
    expect(textOf(buildNotificationTemplate('lobby_reschedule', {
      editionName: 'OWC', matchup: 'A vs B', when: 'tomorrow',
    }))).toContain('tomorrow');
    expect(textOf(buildNotificationTemplate('rounds_omitted', {
      editionName: 'OWC', roundLabels: ['QF', 'SF'],
    }))).toContain('QF, SF');
    expect(textOf(buildNotificationTemplate('generic', { content: 'hello' }))).toBe('hello');
    expect(buildNotificationTemplate('lifecycle', {}, 'en', { templates: { lifecycle: { enabled: false } } }))
      .toMatchObject({ disabled: true });
  });

  it('merges template output into enqueue payload', () => {
    const merged = mergeTemplatePayload({ foo: 1 }, 'lifecycle', { editionName: 'OWC', status: 'active' });
    expect(merged.type).toBe('lifecycle');
    expect(textOf(merged)).toContain('active');
    expect(merged.foo).toBe(1);
  });

  it('maps payload shapes into Discord message bodies', () => {
    expect(buildDiscordMessageBody({ content: 'hello' })).toEqual({ content: 'hello', allowed_mentions: { parse: [] } });
    expect(buildDiscordMessageBody({ message: 'hi' })).toEqual({ content: 'hi', allowed_mentions: { parse: [] } });
    expect(buildDiscordMessageBody({ type: 'lobby.reminder', summary: 'starts soon' }))
      .toEqual({ content: 'starts soon', allowed_mentions: { parse: [] } });
    expect(buildDiscordMessageBody({ embeds: [{ title: 't' }] })).toEqual({ embeds: [{ title: 't' }], allowed_mentions: { parse: [] } });
  });

  it('builds sent and failed patches', () => {
    const at = new Date('2026-01-01T00:00:00.000Z');
    expect(deliveryPatch('sent', 'discord', at)).toMatchObject({ status: 'sent', sentAt: at, deliveryNote: 'discord' });
    expect(deliveryPatch('failed', 'boom', at)).toMatchObject({ status: 'failed', deliveryNote: 'boom' });
    expect(jobRunPatch('completed', 'discord', at)).toMatchObject({ status: 'completed' });
    expect(jobRunPatch('failed', 'boom', at)).toMatchObject({ status: 'failed', error: 'boom' });
  });
});

describe('language of the notices', () => {
  const kinds = notificationTemplateKindSchema.options;
  const vars = { editionName: 'OWC', teamName: 'Alpha', name: 'Bob', status: 'active', guild_id: '1' };

  it('writes every template in both languages', () => {
    for (const kind of kinds) {
      const [en, es] = (['en', 'es'] as const).map((language) => textOf(buildNotificationTemplate(kind, vars, language)));
      expect(es, kind).toBeTruthy();
      expect(es, kind).not.toBe(en);
    }
  });

  it('shows dates as Discord timestamps', () => {
    const when = '2026-01-02T03:04:05.000Z';
    expect(textOf(buildNotificationTemplate('lobby_reschedule', { ...vars, matchup: 'A vs B', when }, 'es')))
      .toContain('<t:1767323045:F>');
    expect(textOf(buildNotificationTemplate('billing_grace', { guild_id: '1', graceUntil: when }, 'en')))
      .toContain('<t:1767323045:F>');
    expect(textOf(buildNotificationTemplate('lobby_reschedule', { ...vars, when: '18:00' }, 'en'))).toContain('18:00 UTC');
  });

  it.each([
    [{ edition_id: 5 }, [{ settings: { language: 'en' } }], 'You were invited'],
    [{ edition_id: 5 }, [{ settings: { language: null } }], 'Te invitaron'],
    [{ edition_id: 5 }, [], 'Te invitaron'],
    [{ vars: { guild_id: '9' } }, [{ settings: { language: 'en' } }], 'You were invited'],
    [{}, [{ settings: { language: 'en' } }], 'Te invitaron'],
  ])('uses the one of the tournament (%#)', async (input, rows, expected) => {
    const inserted: Array<Record<string, unknown>> = [];
    const db = {
      insert: () => ({ values: (values: Record<string, unknown>) => {
        inserted.push(values);
        return { returning: async () => [{ id: 1, ...values }] };
      } }),
      update: () => ({ set: () => ({ where: async () => undefined }) }),
    };
    const read = async () => rows[0]?.settings;
    const service = new NotifyService(
      createNotificationStore({ dbRead: db, dbWrite: db } as unknown as DbPair), { add: async () => undefined },
      { ofEdition: read, ofGuild: read },
    );
    await service.enqueue({ channel: 'dm:1', payload: {}, template: 'team_invite', ...input });
    expect(textOf(inserted[0]!.payload as Record<string, unknown>)).toContain(expected);
  });
});

describe('who a notification can ping', () => {
  it('never everyone or here, whatever the payload looks like', () => {
    for (const payload of [
      { content: '@everyone' }, { message: '@here' }, { text: '@everyone' }, { type: 'x', summary: '@here' },
      { other: '@everyone' }, { content: 'x', allowed_mentions: { parse: ['everyone'] } },
    ]) {
      expect(buildDiscordMessageBody(payload).allowed_mentions).toEqual({ parse: [] });
    }
  });

  it('keeps the roles a template lists, without the everyone role of the server', () => {
    const built = buildNotificationTemplate('registrations_closed', {}, 'en', {
      guildId: '5', templates: { registrations_closed: { content: '<@&5> <@&9>' } },
    });
    expect(buildDiscordMessageBody(built).allowed_mentions).toEqual({ parse: [], roles: ['9'] });
  });
});
