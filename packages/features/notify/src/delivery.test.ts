import { describe, expect, it } from 'vitest';
import {
  buildDiscordMessageBody, buildNotificationTemplate, buildNotifyJobPayload,
  deliveryPatch, jobRunPatch, mergeTemplatePayload, parseDeliveryTarget,
} from './index.js';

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
    expect(buildNotificationTemplate('staff_apply', { editionName: 'OWC', name: 'Bob' }).content)
      .toContain('Bob');
    expect(buildNotificationTemplate('staff_decision', { editionName: 'OWC', accepted: true }).content)
      .toContain('accepted');
    expect(buildNotificationTemplate('staff_decision', { editionName: 'OWC', accepted: false }).content)
      .toContain('rejected');
    expect(buildNotificationTemplate('team_invite', { editionName: 'OWC', teamName: 'Alpha' }).content)
      .toContain('Alpha');
    expect(buildNotificationTemplate('team_member_added', { editionName: 'OWC', teamName: 'Alpha' }).content)
      .toContain('Alpha');
    expect(buildNotificationTemplate('team_member_verify', {
      editionName: 'OWC', teamName: 'Alpha', verifyUrl: 'https://example/verify',
    }).content).toContain('https://example/verify');
    expect(buildNotificationTemplate('registrations_closed', { editionName: 'OWC', kind: 'staff' }).content)
      .toContain('staff registrations');
    expect(buildNotificationTemplate('lifecycle', { editionName: 'OWC', status: 'active' }).content)
      .toContain('active');
    expect(buildNotificationTemplate('scores_locked', { editionName: 'OWC', lobbyIndex: '2' }).content)
      .toContain('lobby #2');
    expect(buildNotificationTemplate('lobby_reminder', {
      editionName: 'OWC', matchup: 'A vs B', minutes: '10', when: 'soon', lobbyIndex: '3',
    }).embeds).toBeTruthy();
    expect(buildNotificationTemplate('lobby_reschedule', {
      editionName: 'OWC', matchup: 'A vs B', when: 'tomorrow',
    }).content).toContain('tomorrow');
    expect(buildNotificationTemplate('rounds_omitted', {
      editionName: 'OWC', roundLabels: ['QF', 'SF'],
    }).content).toContain('QF, SF');
    expect(buildNotificationTemplate('generic', { content: 'hello' }).content).toBe('hello');
  });

  it('merges template output into enqueue payload', () => {
    const merged = mergeTemplatePayload({ foo: 1 }, 'lifecycle', { editionName: 'OWC', status: 'active' });
    expect(merged.type).toBe('lifecycle');
    expect(merged.content).toContain('active');
    expect(merged.foo).toBe(1);
  });

  it('maps payload shapes into Discord message bodies', () => {
    expect(buildDiscordMessageBody({ content: 'hello' })).toEqual({ content: 'hello' });
    expect(buildDiscordMessageBody({ message: 'hi' })).toEqual({ content: 'hi' });
    expect(buildDiscordMessageBody({ type: 'lobby.reminder', summary: 'starts soon' }))
      .toEqual({ content: 'starts soon' });
    expect(buildDiscordMessageBody({ embeds: [{ title: 't' }] })).toEqual({ embeds: [{ title: 't' }] });
  });

  it('builds sent and failed patches', () => {
    const at = new Date('2026-01-01T00:00:00.000Z');
    expect(deliveryPatch('sent', 'discord', at)).toMatchObject({ status: 'sent', sentAt: at, deliveryNote: 'discord' });
    expect(deliveryPatch('failed', 'boom', at)).toMatchObject({ status: 'failed', deliveryNote: 'boom' });
    expect(jobRunPatch('completed', 'discord', at)).toMatchObject({ status: 'completed' });
    expect(jobRunPatch('failed', 'boom', at)).toMatchObject({ status: 'failed', error: 'boom' });
  });
});
