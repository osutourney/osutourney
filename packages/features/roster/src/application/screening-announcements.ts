import type { RosterStore } from '../stores.js';
import type { SourceEdition } from '../sources.js';
import type { RosterSources } from '../sources.js';
import type { AuditRecorder } from '@osutourney/audit';
import { noticeLanguage } from '@osutourney/contracts/tournament-language';
import {
  buildDefaultScreeningAnnouncePreview,
  defaultScreeningAnnounceTemplate,
  expandScreeningAnnounceTemplate,
  resolveAnnounceChannelId,
  type ScreeningAnnounceBuildInput,
} from '../domain/screening-announce.js';
import { asJson, RosterError } from '../roster-support.js';
import type { RosterTeams } from './roster-teams.js';
import type { Screenings } from './screenings-service.js';
import { readEditionSettings, type EditionSettingsPatch, type StoredEditionSettings } from '@osutourney/contracts/stored-edition-settings';

/** The message that publishes the result of the screening. */
export class ScreeningAnnouncements {
  constructor(
    private readonly store: RosterStore,
    private readonly audit: AuditRecorder,
    private readonly teams: RosterTeams,
    private readonly screenings: Screenings,
    private readonly sources: RosterSources,
  ) {}

  private async loadScreeningAnnounceContext(
    edition_id: number,
    frontendBaseUrl: string,
  ): Promise<{
    edition: SourceEdition
    tournament_short: string
    settings: StoredEditionSettings
    template: string
    buildInput: ScreeningAnnounceBuildInput
    defaultChannelId: string
  }> {
    const edition = await this.sources.edition(edition_id);
    const tournament = edition && await this.sources.tournament(edition.tournament_id);
    if (!edition || !tournament) throw new RosterError('Edition not found', 'NOT_FOUND');
    const row = { edition, tournament_short: tournament.shortName, tournamentSettings: tournament.settings };

    const language = noticeLanguage(row.tournamentSettings);
    const settings = readEditionSettings(row.edition.settings);
    const notifyMessages = asJson(settings.notify_messages);
    const template = typeof notifyMessages.screening_results === 'string'
      ? notifyMessages.screening_results
      : defaultScreeningAnnounceTemplate(language);

    const playerRows = await this.teams.listPlayers(edition_id);
    const teamRows = await this.teams.listTeamsByEdition(edition_id);
    const screeningRows = await this.screenings.listScreenings(edition_id);
    const userIds = [...new Set(playerRows.map((p) => p.user_id))];
    const userRows = userIds.length === 0 ? [] : await this.sources.users(userIds);
    const usersById = new Map(userRows.map((u) => [u.id, {
      username: u.username,
      discordId: u.discordId,
    }]));

    const link = `${frontendBaseUrl.replace(/\/$/, '')}/${language}/tournaments/${row.edition.tournament_id}/editions/${row.edition.id}/players`;
    const buildInput: ScreeningAnnounceBuildInput = {
      editionName: row.edition.name,
      editionLink: link,
      teamSize: Math.max(1, row.edition.teamSize ?? 1),
      players: playerRows.map((p) => ({
        id: p.id,
        user_id: p.user_id,
        status: p.status,
        team_id: p.team_id,
      })),
      teams: teamRows.map((t) => ({ id: t.id, name: t.name })),
      screenings: screeningRows.map((s) => ({
        player_id: s.player_id,
        status: s.status,
        appealable: s.appealable,
      })),
      usersById,
      freeAgentLabel: language === 'es' ? 'Agente libre' : 'Free Agent',
    };

    return {
      edition: row.edition,
      tournament_short: row.tournament_short,
      settings,
      template,
      buildInput,
      defaultChannelId: resolveAnnounceChannelId(asJson(settings.discordSetup)),
    };
  }

  async getScreeningAnnounceTemplate(edition_id: number, opts: { frontendBaseUrl: string }) {
    const ctx = await this.loadScreeningAnnounceContext(edition_id, opts.frontendBaseUrl);
    const { summary, preview } = buildDefaultScreeningAnnouncePreview(ctx.buildInput, ctx.template);
    return {
      template: ctx.template,
      preview,
      default_channel_id: ctx.defaultChannelId || undefined,
      team_size: summary.team_size,
      appealable: summary.appealable,
      non_appealable: summary.non_appealable,
      summary,
      sent_at: typeof ctx.settings.screening_results_sent_at === 'string'
        ? ctx.settings.screening_results_sent_at
        : undefined,
      message_id: typeof ctx.settings.screening_results_message_id === 'string'
        ? ctx.settings.screening_results_message_id
        : undefined,
      appeals_open: ctx.settings.appeals_open === true,
      vars: [
        'edition.name', 'accepted.count', 'screened.count', 'team.count', 'player.total',
        'edition.link', 'appealable.list', 'non_appealable.list', 'appealable.mentions', 'non_appealable.mentions',
      ],
    };
  }

  async announceScreeningResults(
    edition_id: number,
    input: {
      message?: string
      resend?: boolean
      dry_run?: boolean
      channel_id?: string
      delivery?: 'bot' | 'manual'
    },
    opts: {
      frontendBaseUrl: string;
      saveAnnouncement: (editionId: number, settings: EditionSettingsPatch) => PromiseLike<unknown>;
      postMessage?: (channelId: string, content: string) => Promise<string | undefined>;
    },
  ) {
    const ctx = await this.loadScreeningAnnounceContext(edition_id, opts.frontendBaseUrl);
    const settings = ctx.settings;
    const sentAt = typeof settings.screening_results_sent_at === 'string'
      ? settings.screening_results_sent_at
      : undefined;
    if (sentAt && !input.resend && !input.dry_run) {
      return {
        already_sent: true,
        sent_at: sentAt,
        message_id: typeof settings.screening_results_message_id === 'string'
          ? settings.screening_results_message_id
          : undefined,
      };
    }

    const source = typeof input.message === 'string' && input.message.trim()
      ? input.message
      : ctx.template;
    const built = buildDefaultScreeningAnnouncePreview(ctx.buildInput, ctx.template);
    const summary = built.summary;
    // Expand leftover placeholders; already-resolved Discord bodies pass through unchanged.
    const finalPreview = expandScreeningAnnounceTemplate(source, summary, {
      editionName: ctx.buildInput.editionName,
      editionLink: ctx.buildInput.editionLink,
    });

    const delivery = input.delivery ?? 'bot';
    const channelId = resolveAnnounceChannelId(
      asJson(settings.discordSetup),
      input.channel_id,
    );

    if (input.dry_run) {
      return {
        preview: finalPreview,
        summary,
        channel_id: channelId || undefined,
        default_channel_id: ctx.defaultChannelId || undefined,
        team_size: summary.team_size,
        appealable: summary.appealable,
        non_appealable: summary.non_appealable,
        appeals_open: false,
      };
    }

    const notifyMessages = { ...settings.notify_messages };
    if (input.message?.trim()) {
      // Persist the editable body the host confirmed (expanded Discord text).
      notifyMessages.screening_results = input.message;
    }

    let messageId: string | undefined;
    if (delivery === 'bot') {
      if (!channelId) {
        throw new RosterError('Select a Discord channel to announce with the bot', 'CHANNEL_REQUIRED');
      }
      if (!opts.postMessage) {
        throw new RosterError('Discord bot is not configured', 'DISCORD_BOT_UNAVAILABLE');
      }
      messageId = await opts.postMessage(channelId, finalPreview);
      if (!messageId) {
        throw new RosterError('Discord failed to post the announcement', 'DISCORD_POST_FAILED');
      }
    }

    const nowIso = new Date().toISOString();
    const announced: EditionSettingsPatch = {
      notify_messages: notifyMessages,
      appeals_open: true,
      screening_results_sent_at: nowIso,
      ...(messageId ? { screening_results_message_id: messageId } : {}),
    };
    await opts.saveAnnouncement(edition_id, announced);

    await this.audit({
      action: 'screening.announce',
      entityType: 'edition',
      entityId: String(edition_id),
      after: {
        channel_id: delivery === 'bot' ? channelId : undefined,
        delivery,
        message_id: messageId,
        summary,
      },
      metadata: { edition_id },
    });

    return {
      sent_at: nowIso,
      message_id: messageId,
      preview: finalPreview,
      summary,
      appeals_open: true,
      channel_id: delivery === 'bot' ? (channelId || undefined) : undefined,
      delivery,
    };
  }
}
