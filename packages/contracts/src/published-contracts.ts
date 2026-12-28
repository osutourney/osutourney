/** What other processes and languages may rely on. `pnpm contracts:generate` publishes it. */
import type { z } from 'zod';
import { banchoIrcAccountCommandSchema, ircWarmupJobSchema } from './bancho-irc.js';
import {
  bracketNodeViewSchema, bracketViewSchema, lobbyViewSchema, matchListItemViewSchema,
  matchScoreViewSchema, matchViewSchema, roundViewSchema,
} from './competition-views.js';
import { banchoIrcCommandSchema, banchoLobbyCommandSchema, competitionImportJobSchema } from './competition.js';
import {
  divisionListItemViewSchema, editionDetailViewSchema, editionListItemViewSchema,
  mappoolDetailViewSchema, mappoolListItemViewSchema, beatmapListItemViewSchema,
  publicPlayerViewSchema, publicStaffViewSchema,
  playerListItemViewSchema, playerViewSchema, staffListItemViewSchema, teamListItemViewSchema,
  teamViewSchema, tournamentViewSchema,
} from './entity-views.js';
import { mappoolPackJobSchema, refreshStarRatingsJobSchema } from './features.js';
import {
  lifecycleJobSchema, realtimeEnvelopeSchema, rosterAutoScreenJobSchema,
  rosterRefreshStatsJobSchema,
} from './index.js';
import { notificationJobSchema } from './platform-features.js';
import { teamDraftTurnJobSchema } from './team-draft.js';

export type PublishedEndpoint = {
  path: string;
  /** Query parameter that scopes a list. */
  query?: string;
  /** Name of a schema in `views`. */
  view: string;
  /**
   * `one` object, `maybe` (empty body when there is none), `array`, or `list` (an array, or
   * `{ items, meta }` when `page` is asked for).
   */
  shape: 'one' | 'maybe' | 'array' | 'list';
};

/** Called lazily: `index.ts` and this module import each other's schemas. */
export function publishedContracts(): {
  views: Record<string, z.ZodTypeAny>;
  messages: Record<string, z.ZodTypeAny>;
  endpoints: PublishedEndpoint[];
} {
  const competition = '/dashboard/competition';
  return {
    views: {
      Tournament: tournamentViewSchema,
      EditionListItem: editionListItemViewSchema,
      EditionDetail: editionDetailViewSchema,
      DivisionListItem: divisionListItemViewSchema,
      Team: teamViewSchema,
      TeamListItem: teamListItemViewSchema,
      Player: playerViewSchema,
      PlayerListItem: playerListItemViewSchema,
      StaffListItem: staffListItemViewSchema,
      Round: roundViewSchema,
      Bracket: bracketViewSchema,
      BracketNode: bracketNodeViewSchema,
      Lobby: lobbyViewSchema,
      Match: matchViewSchema,
      MatchListItem: matchListItemViewSchema,
      MatchScore: matchScoreViewSchema,
      PublicPlayer: publicPlayerViewSchema,
      PublicStaff: publicStaffViewSchema,
      MappoolListItem: mappoolListItemViewSchema,
      MappoolDetail: mappoolDetailViewSchema,
      BeatmapListItem: beatmapListItemViewSchema,
    },
    messages: {
      RealtimeEnvelope: realtimeEnvelopeSchema,
      LifecycleJob: lifecycleJobSchema,
      NotificationJob: notificationJobSchema,
      RosterAutoScreenJob: rosterAutoScreenJobSchema,
      RosterRefreshStatsJob: rosterRefreshStatsJobSchema,
      TeamDraftTurnJob: teamDraftTurnJobSchema,
      CompetitionImportJob: competitionImportJobSchema,
      MappoolPackJob: mappoolPackJobSchema,
      RefreshStarRatingsJob: refreshStarRatingsJobSchema,
      IrcWarmupJob: ircWarmupJobSchema,
      BanchoLobbyCommand: banchoLobbyCommandSchema,
      BanchoIrcCommand: banchoIrcCommandSchema,
      BanchoIrcAccountCommand: banchoIrcAccountCommandSchema,
    },
    endpoints: [
      { path: '/mappools', query: 'edition_id', view: 'MappoolListItem', shape: 'list' },
      { path: '/mappools/{id}', view: 'MappoolDetail', shape: 'one' },
      { path: '/mappools/{id}/beatmaps', view: 'BeatmapListItem', shape: 'list' },
      { path: '/site/editions', query: 'tournamentId', view: 'EditionListItem', shape: 'list' },
      { path: '/site/editions/{id}', view: 'EditionDetail', shape: 'one' },
      { path: '/site/editions/{editionId}/teams', view: 'TeamListItem', shape: 'list' },
      { path: '/site/editions/{editionId}/players', view: 'PublicPlayer', shape: 'list' },
      { path: '/site/editions/{editionId}/staff', view: 'PublicStaff', shape: 'list' },
      { path: '/site/editions/{editionId}/mappools', view: 'MappoolListItem', shape: 'list' },
      { path: '/site/teams/{id}', view: 'Team', shape: 'one' },
      { path: '/site/players/{id}', view: 'Player', shape: 'one' },
      { path: '/site/mappools/{id}', view: 'MappoolDetail', shape: 'one' },
      { path: '/site/mappools/{id}/beatmaps', view: 'BeatmapListItem', shape: 'list' },
      { path: '/site/competition/matches/{id}', view: 'Match', shape: 'one' },
      { path: '/dashboard/tournaments/{id}', view: 'Tournament', shape: 'one' },
      { path: '/dashboard/editions', query: 'tournamentId', view: 'EditionListItem', shape: 'list' },
      { path: '/dashboard/editions/{id}', view: 'EditionDetail', shape: 'one' },
      { path: '/dashboard/editions/{editionId}/divisions', view: 'DivisionListItem', shape: 'array' },
      { path: '/dashboard/teams', query: 'edition_id', view: 'TeamListItem', shape: 'list' },
      { path: '/dashboard/teams/{id}', view: 'Team', shape: 'one' },
      { path: '/dashboard/players', query: 'edition_id', view: 'PlayerListItem', shape: 'list' },
      { path: '/dashboard/players/{id}', view: 'Player', shape: 'one' },
      { path: '/dashboard/staff-members', query: 'edition_id', view: 'StaffListItem', shape: 'list' },
      { path: `${competition}/rounds`, query: 'editionId', view: 'Round', shape: 'list' },
      { path: `${competition}/brackets`, query: 'divisionId', view: 'Bracket', shape: 'array' },
      { path: `${competition}/brackets/{id}/nodes`, view: 'BracketNode', shape: 'array' },
      { path: `${competition}/lobbies`, query: 'editionId', view: 'Lobby', shape: 'list' },
      { path: `${competition}/lobbies/{id}`, view: 'Lobby', shape: 'one' },
      { path: `${competition}/lobbies/{id}/match`, view: 'Match', shape: 'maybe' },
      { path: `${competition}/matches`, query: 'editionId', view: 'MatchListItem', shape: 'list' },
      { path: `${competition}/matches/{id}`, view: 'Match', shape: 'one' },
      { path: `${competition}/matches/{id}/match-scores`, view: 'MatchScore', shape: 'array' },
    ],
  };
}
