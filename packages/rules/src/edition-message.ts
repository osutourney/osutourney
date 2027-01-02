/** A message of an edition that no person writes: its template, colour and pictures applied. */
import { resolveEditionBrandColor, resolveEditionBrandMedia } from '@osutourney/contracts/branding';
import { readMessageTemplates, type MessageTemplate, type MessageType } from '@osutourney/contracts/message-templates';
import { renderMessage, resolveMessageTemplate, type TemplateValues } from './message-templates.js';
import { noticeLanguage } from './tournament-language.js';

export type MessageEdition = { status: string; settings: unknown; name: string; shortName?: string | null };
export type MessageTournament = { settings: unknown; logoUrl?: unknown; shortName?: string | null };

export function editionLook(edition: MessageEdition, tournament: MessageTournament) {
  const brand = { status: edition.status, editionSettings: edition.settings, tournament };
  const media = resolveEditionBrandMedia(brand);
  return {
    language: noticeLanguage(tournament.settings),
    color: resolveEditionBrandColor(brand),
    logo: media.icon ?? null,
    banner: media.banner ?? null,
    title: edition.shortName || [tournament.shortName, edition.name].filter(Boolean).join(' '),
  };
}

export function editionTemplate(type: MessageType, edition: MessageEdition, tournament: MessageTournament): MessageTemplate {
  return resolveMessageTemplate(type, noticeLanguage(tournament.settings), readMessageTemplates(edition.settings)[type]);
}

/** `null` when the host turned the message off. */
export function editionMessage(
  type: MessageType, edition: MessageEdition, tournament: MessageTournament, values: TemplateValues,
) {
  const template = editionTemplate(type, edition, tournament);
  if (template.enabled === false) return null;
  const look = editionLook(edition, tournament);
  return renderMessage(template, {
    edition: look.title, editionLogo: { raw: look.logo ?? '' }, editionBanner: { raw: look.banner ?? '' }, ...values,
  }, { color: look.color });
}
