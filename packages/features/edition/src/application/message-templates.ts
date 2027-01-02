/** The bot's messages of an edition, as its host restyles them. */
import type { AuditWriter } from '@osutourney/audit';
import { resolveEditionBrandColor, resolveEditionBrandMedia } from '@osutourney/contracts/branding';
import {
  readMessageTemplates, type MessageTemplatesView, type SaveMessageTemplateDto, type TestMessageDto,
} from '@osutourney/contracts/message-templates';
import { DomainError } from '@osutourney/domain-kit';
import { discordChannel, normalizeDiscordSetup } from '@osutourney/rules/discord-setup';
import { renderMessage } from '@osutourney/rules/message-templates';
import { editionLook } from '@osutourney/rules/edition-message';
import { sampleValues } from '@osutourney/rules/message-defaults';
import { previewValues } from '@osutourney/rules/results-message';
import { noticeLanguage } from '@osutourney/rules/tournament-language';
import { readEditionSettings } from '@osutourney/contracts/stored-edition-settings';
import type { EditionRepository } from '../domain/index.js';
import { asObject, mergeEditionSettings } from './shared.js';

const setupChannels = (settings: unknown) => normalizeDiscordSetup(asObject(readEditionSettings(settings).discordSetup))
  .channels?.map((channel) => channel.key).filter((key) => discordChannel(settings, key)) ?? [];

async function editionRow(repo: EditionRepository, id: number) {
  const row = await repo.get(id);
  if (!row) throw DomainError.notFound('Edition not found');
  return row;
}

export async function getMessageTemplates(repo: EditionRepository, id: number): Promise<MessageTemplatesView> {
  const { edition } = await editionRow(repo, id);
  const tournament = await repo.getTournamentBrandSource(edition.tournament_id) ?? {};
  const brand = { status: edition.status, editionSettings: edition.settings, tournament };
  const media = resolveEditionBrandMedia(brand);
  return {
    language: noticeLanguage(tournament.settings),
    color: resolveEditionBrandColor(brand),
    logo: media.icon ?? null,
    banner: media.banner ?? null,
    editionName: String(edition.shortName || edition.name),
    templates: readMessageTemplates(edition.settings),
    channels: setupChannels(edition.settings),
  };
}

export async function saveMessageTemplate(
  repo: EditionRepository, audit: AuditWriter, id: number, input: SaveMessageTemplateDto, actor_id?: string,
) {
  const { edition } = await editionRow(repo, id);
  const templates = { ...readMessageTemplates(edition.settings) };
  if (input.template) templates[input.type] = input.template;
  else delete templates[input.type];
  await mergeEditionSettings(repo, audit, id, { messageTemplates: templates }, actor_id);
  return getMessageTemplates(repo, id);
}

/** Checks the channel, records who asked and leaves the posting to `enqueue`. */
export async function requestTestMessage(
  repo: EditionRepository, audit: AuditWriter, enqueue: (editionId: number, input: TestMessageDto) => Promise<unknown>,
  id: number, input: TestMessageDto, actor_id?: string,
) {
  const { edition } = await editionRow(repo, id);
  if (!discordChannel(edition.settings, input.channel)) throw DomainError.invalid('That channel is not set up', 'NO_CHANNEL');
  await enqueue(id, input);
  await audit({
    actor_id, action: 'edition.message_test', entityType: 'edition', entityId: String(id),
    after: { edition_id: id, type: input.type, channel: input.channel }, metadata: { edition_id: id },
  });
  return { queued: true };
}

/** The template with made-up values; nobody is pinged, whatever its text says. */
export async function publishTestMessage(
  repo: EditionRepository,
  ports: {
    guildId(editionId: number): Promise<string | null | undefined>;
    post(message: { guildId: string; channelId: string } & ReturnType<typeof renderMessage>): Promise<unknown>;
  },
  input: TestMessageDto & { editionId: number },
) {
  const { edition } = await editionRow(repo, input.editionId);
  const tournament = await repo.getTournamentBrandSource(edition.tournament_id) ?? {};
  const look = editionLook(edition, { ...tournament, settings: tournament.settings });
  const channelId = discordChannel(edition.settings, input.channel);
  const guildId = await ports.guildId(input.editionId);
  if (!channelId || !guildId) return;
  const shared = {
    language: look.language, edition: look.title, editionLogo: look.logo, editionBanner: look.banner, color: look.color,
  };
  const values = input.type === 'match_results' ? previewValues(input.template, shared) : {
    ...sampleValues(look.language), edition: look.title,
    editionLogo: { raw: look.logo ?? '' }, editionBanner: { raw: look.banner ?? '' },
  };
  const message = renderMessage(input.template, values, { color: look.color, winnerColor: 0xed4245 }, new Date());
  if (!message.embeds.length && !message.content) return;
  await ports.post({ ...message, allowed_mentions: { parse: [] }, guildId, channelId });
}
