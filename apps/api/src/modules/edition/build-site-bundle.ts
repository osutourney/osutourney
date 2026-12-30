import { listUsers } from '@osutourney/identity';
import { competitionSources } from '@osutourney/wiring';
import {
  parseSiteBundleSources,
  type SiteBundleResponse,
  type SiteBundleSource,
} from '@osutourney/contracts/site-view-bundles';
import { publicRow } from '../../public-row.js';
import type { Database } from '@osutourney/database';
import {
  createCompetitionRepository,
  createRoundRepository,
  listLobbies,
  listMatches,
  listRoundsByEdition,
} from '@osutourney/competition';
import type { LadderService } from '@osutourney/ladder';
import type { MappoolService } from '@osutourney/mappool';
import { listSiteStaff, type RosterService } from '@osutourney/roster';
import { inActiveRounds, publicMatches, publicRounds } from '../competition/site-rounds.js';

export type SiteBundleDeps = {
  dbRead: Database;
  dbWrite: Database;
  roster: RosterService;
  mappools: MappoolService;
  ladder: LadderService;
};

function wants(sources: Set<SiteBundleSource>, source: SiteBundleSource) {
  return sources.has(source);
}

function filterByDivision<T extends { division_id?: number | null; divisionId?: number | null }>(
  rows: T[],
  divisionId?: number,
): T[] {
  if (divisionId == null) return rows;
  return rows.filter((row) => {
    const id = row.division_id ?? row.divisionId ?? null;
    return id == null || Number(id) === divisionId;
  });
}

/**
 * Public site view REST: one round-trip for the portal home / embeds.
 * Resource shapes match the existing per-resource site lists. Rounds turned off, and what is
 * played in them, are left out.
 */
export async function buildSiteBundle(
  deps: SiteBundleDeps,
  editionId: number,
  options: { sourcesRaw?: string | null; divisionId?: number } = {},
): Promise<SiteBundleResponse> {
  const sources = parseSiteBundleSources(options.sourcesRaw);
  const sourceSet = new Set(sources);
  const roundsRepo = createRoundRepository(deps.dbRead, deps.dbWrite, competitionSources);
  const competition = createCompetitionRepository(deps.dbRead, deps.dbWrite, competitionSources);

  const [allRounds, allMatches, teams, staff, ladderBoard, mappools, allLobbies] = await Promise.all([
    wants(sourceSet, 'rounds') || wants(sourceSet, 'matches') || wants(sourceSet, 'lobbies')
      ? listRoundsByEdition(roundsRepo, editionId)
      : Promise.resolve([]),
    wants(sourceSet, 'matches')
      ? listMatches(competition, editionId)
      : Promise.resolve(undefined),
    wants(sourceSet, 'teams')
      ? deps.roster.listTeamsByEdition(editionId)
      : Promise.resolve(undefined),
    wants(sourceSet, 'staff')
      ? listSiteStaff(deps.dbRead, editionId, listUsers)
      : Promise.resolve(undefined),
    wants(sourceSet, 'ladder')
      ? deps.ladder.listLadderBoard(editionId)
      : Promise.resolve(undefined),
    wants(sourceSet, 'mappools')
      ? deps.mappools.list(editionId, { publishedOnly: true, includeBeatmaps: true })
      : Promise.resolve(undefined),
    wants(sourceSet, 'lobbies')
      ? listLobbies(competition, editionId)
      : Promise.resolve(undefined),
  ]);

  const rounds = wants(sourceSet, 'rounds') ? publicRounds(allRounds) : undefined;
  const matches = allMatches && publicMatches(allMatches, allRounds);
  const lobbies = allLobbies && inActiveRounds(allLobbies, allRounds);
  const divisionId = options.divisionId;
  return {
    edition_id: editionId,
    sources,
    ...(rounds !== undefined
      ? { rounds: filterByDivision(rounds as Array<{ division_id?: number | null }>, divisionId) }
      : {}),
    ...(matches !== undefined
      ? { matches: filterByDivision(matches as Array<{ division_id?: number | null }>, divisionId) }
      : {}),
    ...(teams !== undefined
      ? { teams: filterByDivision(teams as Array<{ division_id?: number | null }>, divisionId).map(publicRow) }
      : {}),
    ...(staff !== undefined ? { staff } : {}),
    ...(ladderBoard !== undefined ? { ladderBoard } : {}),
    ...(mappools !== undefined ? { mappools } : {}),
    ...(lobbies !== undefined ? { lobbies } : {}),
  };
}
