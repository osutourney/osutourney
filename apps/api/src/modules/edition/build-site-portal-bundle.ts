import {
  parsePortalBundleSources,
  readMatchMeta,
  type PortalBundleResponse,
  type PortalBundleSource,
} from '@osutourney/contracts';
import type { Database } from '@osutourney/database';
import {
  DrizzleCompetitionRepository,
  DrizzleRoundRepository,
  listLobbies,
  listMatches,
  listRoundsByEdition,
} from '@osutourney/competition';
import type { LadderService } from '@osutourney/ladder';
import type { MappoolService } from '@osutourney/mappool';
import { listSiteStaff, type RosterService } from '@osutourney/roster';

export type PortalBundleDeps = {
  dbRead: Database;
  dbWrite: Database;
  roster: RosterService;
  mappools: MappoolService;
  ladder: LadderService;
};

function wants(sources: Set<PortalBundleSource>, source: PortalBundleSource) {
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
 * Resource shapes match the existing per-resource site lists.
 */
export async function buildSitePortalBundle(
  deps: PortalBundleDeps,
  editionId: number,
  options: { sourcesRaw?: string | null; divisionId?: number } = {},
): Promise<PortalBundleResponse> {
  const sources = parsePortalBundleSources(options.sourcesRaw);
  const sourceSet = new Set(sources);
  const roundsRepo = new DrizzleRoundRepository(deps.dbRead, deps.dbWrite);
  const competition = new DrizzleCompetitionRepository(deps.dbRead, deps.dbWrite);

  const [rounds, matches, teams, staff, ladderBoard, mappools, lobbies] = await Promise.all([
    wants(sourceSet, 'rounds')
      ? listRoundsByEdition(roundsRepo, editionId)
      : Promise.resolve(undefined),
    wants(sourceSet, 'matches')
      ? listMatches(competition, editionId).then((rows) =>
        rows.filter((row) => !readMatchMeta((row as { result?: unknown }).result).hidden))
      : Promise.resolve(undefined),
    wants(sourceSet, 'teams')
      ? deps.roster.listTeamsByEdition(editionId)
      : Promise.resolve(undefined),
    wants(sourceSet, 'staff')
      ? listSiteStaff(deps.dbRead, editionId)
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
      ? { teams: filterByDivision(teams as Array<{ division_id?: number | null }>, divisionId) }
      : {}),
    ...(staff !== undefined ? { staff } : {}),
    ...(ladderBoard !== undefined ? { ladderBoard } : {}),
    ...(mappools !== undefined ? { mappools } : {}),
    ...(lobbies !== undefined ? { lobbies } : {}),
  };
}
