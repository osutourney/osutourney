import { listUsers } from '@osutourney/identity';
import { type BbxLng, type BbxMe } from '@osutourney/contracts/bbx-context';
import { humanizeOptionValue } from '@osutourney/rules/staff-card';
import { statusBadgeType, statusLabelKey } from '@osutourney/rules/status-tone';
import type { Database } from '@osutourney/database';
import { listSitePlayers, type RosterService } from '@osutourney/roster';
import { readUser } from '@osutourney/identity';
import { type Row, str, int, formatWhen, statusBlock, type BbxMapContext } from './bbx-map-shared.js';
import { mapTeamWithPlayers } from './bbx-map-entities.js';

/* ------------------------------------------------------------------- me */

type ScreeningView = {
  status?: unknown;
  appealable?: unknown;
  appealStatus?: unknown;
  canAppeal?: unknown;
  appealsOpen?: unknown;
  messages?: Array<{
    authorRole?: unknown; message?: unknown; createdAt?: unknown; via?: unknown;
    attachments?: Array<{ name?: unknown; url?: unknown; contentType?: unknown; size?: unknown }>;
  }>;
};

export type BbxMeDeps = {
  dbRead: Database;
  roster: Pick<RosterService, 'getMeInEdition' | 'listMyInvites'>;
  appeals?: { getMine(editionId: number, userId: number): Promise<unknown> };
};

/** Site catalog key explaining why no appeal can be sent, as the static screening page did. */
export function screeningClosedKey(screening: { canAppeal: boolean; appealable: boolean; appealsOpen: boolean; appealStatus: string | null }) {
  if (screening.canAppeal) return null;
  if (screening.appealStatus === 'accepted') return 'screening.accepted';
  if (screening.appealable && !screening.appealsOpen && screening.appealStatus !== 'denied') return 'screening.appealsClosed';
  if (screening.appealStatus) return 'screening.closed';
  return 'screening.notAppealable';
}

function fileSize(bytes: number | null): string | null {
  if (bytes == null) return null;
  return bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function mapScreening(raw: unknown, lng: BbxLng) {
  if (!raw || typeof raw !== 'object') return null;
  const view = raw as ScreeningView;
  const status = str(view.status) ?? 'pending';
  const appealStatus = str(view.appealStatus);
  const flags = {
    canAppeal: view.canAppeal === true,
    appealable: view.appealable === true,
    appealsOpen: view.appealsOpen !== false,
    appealStatus,
  };
  return {
    ...statusBlock('screening', status),
    appealStatusTone: statusBadgeType('screening', appealStatus),
    appealStatusLabelKey: statusLabelKey('screening', appealStatus),
    appealStatusLabel: appealStatus && !statusLabelKey('screening', appealStatus) ? humanizeOptionValue(appealStatus) : null,
    ...flags,
    closedLabelKey: screeningClosedKey(flags),
    closedLabel: null,
    messages: (view.messages ?? []).map((message) => ({
      fromStaff: message.authorRole !== 'player',
      body: str(message.message) ?? '',
      at: formatWhen(message.createdAt, lng),
      viaLabelKey: message.via === 'web' || message.via === 'dashboard' ? `screening.via.${message.via}` : null,
      viaLabel: null,
      attachments: (message.attachments ?? [])
        .map((file) => ({
          name: str(file.name) ?? '',
          url: str(file.url) ?? '',
          isImage: str(file.contentType)?.startsWith('image/') === true,
          sizeLabel: fileSize(int(file.size)),
        }))
        .filter((file) => file.url),
    })),
  };
}

/**
 * The signed-in user's relation to the edition (`me`): player, team with its roster and,
 * on the screening view, their screening. Never cached and never with client tokens.
 */
export async function buildBbxMe(
  deps: BbxMeDeps,
  editionId: number,
  userId: number,
  options: { lng: BbxLng; base: string; screening: boolean; invites?: boolean },
): Promise<BbxMe | null> {
  const [user, mine, screening, invites] = await Promise.all([
    readUser(deps.dbRead, userId),
    deps.roster.getMeInEdition(editionId, userId),
    options.screening && deps.appeals ? deps.appeals.getMine(editionId, userId) : Promise.resolve(undefined),
    options.invites ? deps.roster.listMyInvites(editionId, userId) : Promise.resolve(undefined),
  ]);
  if (!user) return null;
  const player = mine.player as Row | null;
  const team = mine.team as Row | null;
  const teamId = int(team?.id);
  const ctx: BbxMapContext = {
    lng: options.lng,
    base: options.base,
    teams: new Map(team && teamId != null ? [[teamId, team]] : []),
    rounds: new Map(),
  };
  const roster = teamId == null ? [] : await listSitePlayers(deps.dbRead, editionId, listUsers) as Row[];
  const playerStatus = str(player?.status) ?? 'registered';
  type Invite = NonNullable<typeof invites>['received'][number];
  const mapInvite = (invite: Invite) => ({
    id: invite.id,
    team: {
      id: invite.team_id,
      name: invite.teamName,
      logoUrl: invite.teamLogoUrl,
      href: `${options.base}/teams/${invite.team_id}`,
    },
    username: invite.username,
    avatarUrl: invite.avatarUrl,
  });
  return {
    userId,
    username: user.username,
    avatarUrl: user.avatarUrl ?? null,
    discordLinked: Boolean(user.discordId),
    playerId: int(player?.id),
    teamId,
    isPlayer: Boolean(player),
    isCaptain: mine.isCaptain === true,
    isEditor: mine.isEditor === true,
    player: player ? { id: int(player.id) ?? 0, ...statusBlock('player', playerStatus) } : null,
    team: team ? mapTeamWithPlayers(team, roster, ctx) : null,
    ...(invites ? {
      invites: {
        canInvite: invites.canInvite,
        canRequest: invites.canRequest,
        requested: invites.requested.map(mapInvite),
        received: invites.received.map(mapInvite),
        requests: invites.requests.map(mapInvite),
        sent: invites.sent.map(mapInvite),
      },
    } : {}),
    ...(options.screening ? { screening: mapScreening(screening, options.lng) } : {}),
  };
}
