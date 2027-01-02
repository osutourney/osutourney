import type { Database } from '@osutourney/database';
import { resolveEditionBrandColor, resolveEditionBrandMedia } from '@osutourney/contracts/branding';
import { readMessageTemplates } from '@osutourney/contracts/message-templates';
import { readEdition, readEditionGuildId } from '@osutourney/edition';
import type { MessageLook } from '@osutourney/notify';
import { readTournament } from '@osutourney/tournament';

/** What an edition's Discord messages look like: its templates, colour, logo and banner. */
export async function messageLook(db: Database, editionId: number): Promise<MessageLook | undefined> {
  const edition = await readEdition(db, editionId);
  const tournament = edition && await readTournament(db, edition.tournament_id);
  if (!edition || !tournament) return undefined;
  const brand = { status: edition.status, editionSettings: edition.settings, tournament };
  const media = resolveEditionBrandMedia(brand);
  return {
    templates: readMessageTemplates(edition.settings),
    color: resolveEditionBrandColor(brand),
    logo: media.icon,
    banner: media.banner,
    guildId: await readEditionGuildId(db, editionId, readTournament),
  };
}
