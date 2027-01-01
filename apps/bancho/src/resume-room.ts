import type { CreateMatchRefereeOptions } from '@osutourney/autoreferee';
import type { OsuMatchFetcher } from '@osutourney/competition';
import { readLobbySettings } from '@osutourney/contracts/lobby-settings';

type Resume = NonNullable<CreateMatchRefereeOptions['resume']>;

function recordOf(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function stringOrUndefined(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

/** The room a lobby already has, with what its referee had saved. Nothing when it never had one. */
export function resumeFromLobby(
  lobby: object,
  match?: object | null,
): Resume | undefined {
  const { externalId, settings: raw } = lobby as { externalId?: unknown; settings?: unknown };
  const settings = readLobbySettings(raw);
  const mpId = typeof externalId === 'string' && externalId
    ? externalId.replace(/^#?mp_?/i, '')
    : stringOrUndefined(settings.osuLobbyId);
  if (!mpId) return undefined;
  const url = stringOrUndefined(settings.mp_url)
    ?? stringOrUndefined(settings.osuLobbyUrl)
    ?? `https://osu.ppy.sh/mp/${mpId}`;
  const snapshot = settings.autoref_snapshot ?? recordOf(recordOf(match).result).autoref;
  return {
    mpId,
    channel: `#mp_${mpId}`,
    url,
    snapshot: snapshot && typeof snapshot === 'object' ? snapshot as Resume['snapshot'] : undefined,
  };
}

/** Bancho closes rooms left empty: joining one of those would leave the bot alone. */
export async function isRoomClosed(fetcher: OsuMatchFetcher | undefined, mpId: string): Promise<boolean> {
  if (!fetcher) return false;
  try {
    const match = recordOf(recordOf(await fetcher.getMatch(mpId)).match);
    return Boolean(match.end_time);
  } catch {
    // osu! does not answer: better the known room than a second one.
    return false;
  }
}
