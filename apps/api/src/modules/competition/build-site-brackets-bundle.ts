import type { BracketsBundleResponse } from '@osutourney/contracts';
import {
  brackets as bracketsTable,
  bracketNodes,
  type Database,
} from '@osutourney/database';
import {
  DrizzleCompetitionRepository,
  DrizzleRoundRepository,
  listMatches,
  listRoundsByEdition,
  loadGroupTables,
  createCompetitionStore,
} from '@osutourney/competition';
import type { RosterService } from '@osutourney/roster';
import { asc, inArray } from 'drizzle-orm';
import { inActiveRounds, publicMatches, publicRounds } from './site-rounds.js';

export type BracketsBundleDeps = {
  dbRead: Database;
  dbWrite: Database;
  roster: RosterService;
};

/**
 * Public brackets page aggregate: kills the serial per-division brackets waterfall
 * and the follow-up nodes round-trip by loading everything in parallel.
 */
export async function buildSiteBracketsBundle(
  deps: BracketsBundleDeps,
  editionId: number,
): Promise<BracketsBundleResponse> {
  const roundsRepo = new DrizzleRoundRepository(deps.dbRead, deps.dbWrite);
  const competition = new DrizzleCompetitionRepository(deps.dbRead, deps.dbWrite);

  const [allRounds, teams, allMatches] = await Promise.all([
    listRoundsByEdition(roundsRepo, editionId),
    deps.roster.listTeamsByEdition(editionId),
    listMatches(competition, editionId),
  ]);
  const rounds = publicRounds(allRounds);
  const matches = publicMatches(allMatches, allRounds);

  const divisionIds = [
    ...new Set(
      (rounds as Array<{ division_id?: number | null }>)
        .map((row) => row.division_id)
        .filter((id): id is number => id != null && Number(id) > 0)
        .map(Number),
    ),
  ];

  const allBrackets = divisionIds.length
    ? await deps.dbRead
      .select()
      .from(bracketsTable)
      .where(inArray(bracketsTable.division_id, divisionIds))
      .orderBy(asc(bracketsTable.createdAt))
    : [];

  const groupTables = await loadGroupTables(createCompetitionStore(deps.dbRead), allBrackets);
  const allIds = allBrackets.map((row) => row.id);
  const allNodes = allIds.length
    ? await deps.dbRead
      .select()
      .from(bracketNodes)
      .where(inArray(bracketNodes.bracket_id, allIds))
      .orderBy(asc(bracketNodes.index))
    : [];

  const nodes = inActiveRounds(allNodes, allRounds);
  // A bracket played only in rounds that are off is not public yet; an empty one still shows.
  const shown = new Set(nodes.map((node) => node.bracket_id));
  const withNodes = new Set(allNodes.map((node) => node.bracket_id));
  const brackets = allBrackets.filter((row) => shown.has(row.id) || !withNodes.has(row.id));
  const bracketIds = brackets.map((row) => row.id);

  const nodesByBracketId: Record<string, unknown[]> = {};
  for (const id of bracketIds) nodesByBracketId[String(id)] = [];
  for (const node of nodes) {
    const key = String(node.bracket_id);
    const list = nodesByBracketId[key] ?? (nodesByBracketId[key] = []);
    list.push(node);
  }

  return {
    edition_id: editionId,
    rounds,
    teams,
    matches,
    brackets,
    nodesByBracketId,
    groupTables: groupTables.filter((table) => bracketIds.includes(table.bracket_id!)),
  };
}
