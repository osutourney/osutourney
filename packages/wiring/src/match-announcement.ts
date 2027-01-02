import {
  createCompetitionRepository, listMatchesToAnnounce, readAnnouncementData, type AutopostPorts,
} from '@osutourney/competition';
import type { Database } from '@osutourney/database';
import { announcementKey } from '@osutourney/contracts/match-announcement';
import { createChannelMessages } from '@osutourney/discord-bot';
import { competitionSources } from './competition-sources.js';

/** The results announcement of a match, for the API that asks for it and the worker that posts it. */
export function matchAnnouncementPorts(dbRead: Database, dbWrite: Database, botToken: string): AutopostPorts {
  const discord = createChannelMessages(botToken);
  return {
    recentMatches: (since) => listMatchesToAnnounce(dbRead, since),
    read: (matchId) => readAnnouncementData(dbRead, matchId, competitionSources),
    profile: (discordId) => discord.profile(discordId),
    botProfile: () => discord.profile('@me'),
    saveState: (matchId, notice, state) => createCompetitionRepository(dbRead, dbWrite, competitionSources)
      .mergeMatchResult(matchId, { [announcementKey(notice)]: state }),
  };
}
