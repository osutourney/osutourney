import type { AuditWriter } from '@osutourney/audit';
import {
  capacityFromEnabledCodes,
  groupPairings,
  groupsFromMatches,
  groupSlots,
  groupStageTotals,
  isGroupBracket,
  qualifyFromGroups,
  readGroupStageConfig,
  readGroupStageResult,
  refereeRulesFacts,
  splitGroupBypass,
  type FinalizeGroupStageInput,
  type GroupBypassLike,
  type GroupMatchResult,
  type GroupStageResult,
  type GroupStageView,
  type GroupTable,
} from '@osutourney/contracts';
import {
  bracketNodes,
  brackets,
  divisions,
  editions,
  lobbies,
  matches,
  matchScores,
  rounds,
  teams,
  type Database,
} from '@osutourney/database';
import { DomainError } from '@osutourney/domain-kit';
import { asc, eq, inArray, sql } from 'drizzle-orm';
import {
  buildGroupTable,
  drawShape,
  invalidDraw,
  readGroupMatch,
  resolveDraw,
  type GroupMatchRow,
  type GroupNode,
  type GroupScoreRow,
} from '../domain/group-stage.js';
import {
  bracketHasProgress,
  bySeed,
  ensureLobbiesForNode,
  lobbyContext,
  removeBracket,
  type BracketLobbyMode,
} from './bracket-generator.js';
import { readQualifierResult } from './qualifier-round.js';
import { isGroupsRound, isQualifierRound, sameJson } from './round-helpers.js';

type BracketRow = Pick<typeof brackets.$inferSelect, 'id' | 'name' | 'type' | 'state' | 'division_id'>;

function asObject(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

const isEnabled = (round: { settings: unknown }) => asObject(round.settings).enabled !== false;
const isDouble = (divisionSettings: Record<string, unknown>, editionSettings: unknown) =>
  divisionSettings.bracketType === 'double'
  || asObject(asObject(editionSettings).structure).bracketType === 'double';

/** Maps a team needs to win a match of the round; what a forfeit is worth by default. */
function mapsToWin(roundSettings: unknown, editionSettings: unknown): number {
  const facts = refereeRulesFacts({ roundSettings, editionSettings });
  return facts.firstTo ?? (facts.bestOf != null ? Math.ceil(facts.bestOf / 2) : 0);
}

const matchColumns = {
  id: matches.id,
  bracket_node_id: matches.bracket_node_id,
  home_team_id: matches.home_team_id,
  away_team_id: matches.away_team_id,
  winner_team_id: matches.winner_team_id,
  status: matches.status,
  result: matches.result,
};

async function loadScores(db: Database, rows: GroupMatchRow[]): Promise<GroupScoreRow[]> {
  // The maps are only needed when the match has a winner but no stored series score.
  const ids = rows
    .filter((row) => typeof asObject(row.result).home_score !== 'number')
    .map((row) => row.id);
  if (ids.length === 0) return [];
  return db.select({
    match_id: matchScores.match_id, team_id: matchScores.team_id, won: matchScores.won, details: matchScores.details,
  }).from(matchScores).where(inArray(matchScores.match_id, ids));
}

/**
 * Ranked table of every group bracket. The dashboard, the public site and the closing of
 * the stage all read this one.
 */
export async function loadGroupTables(db: Database, rows: readonly BracketRow[]): Promise<GroupTable[]> {
  const groupRows = rows.filter((row) => isGroupBracket(row));
  if (groupRows.length === 0) return [];
  const divisionIds = [...new Set(groupRows.flatMap((row) => row.division_id == null ? [] : [row.division_id]))];
  const [nodeRows, divisionRows] = await Promise.all([
    db.select({
      id: bracketNodes.id, bracket_id: bracketNodes.bracket_id, round_id: bracketNodes.round_id, state: bracketNodes.state,
    }).from(bracketNodes)
      .where(inArray(bracketNodes.bracket_id, groupRows.map((row) => row.id)))
      .orderBy(asc(bracketNodes.index)),
    divisionIds.length
      ? db.select({ id: divisions.id, settings: divisions.settings, edition_settings: editions.settings })
        .from(divisions).innerJoin(editions, eq(editions.id, divisions.edition_id))
        .where(inArray(divisions.id, divisionIds))
      : [],
  ]);
  const roundIds = [...new Set(nodeRows.flatMap((node) => node.round_id == null ? [] : [node.round_id]))];
  const [matchRows, roundRows] = await Promise.all([
    nodeRows.length
      ? db.select(matchColumns).from(matches).where(inArray(matches.bracket_node_id, nodeRows.map((node) => node.id)))
      : [],
    roundIds.length
      ? db.select({ id: rounds.id, settings: rounds.settings }).from(rounds).where(inArray(rounds.id, roundIds))
      : [],
  ]);
  const scores = await loadScores(db, matchRows);

  return groupRows.map((bracket) => {
    const state = asObject(bracket.state);
    const division = divisionRows.find((row) => row.id === bracket.division_id);
    const config = state.auto_generated === true ? readGroupStageConfig(division?.settings) : null;
    const results = nodeRows.filter((node) => node.bracket_id === bracket.id).flatMap((node) => {
      const round = roundRows.find((row) => row.id === node.round_id);
      const result = readGroupMatch({
        node: node as GroupNode,
        matches: matchRows.filter((match) => match.bracket_node_id === node.id),
        scores,
        forfeitMaps: config?.forfeitMaps ?? mapsToWin(round?.settings, division?.edition_settings),
      });
      return result ? [result] : [];
    });
    return buildGroupTable({
      bracketId: bracket.id,
      name: bracket.name,
      pool: typeof state.pool === 'number' ? state.pool : 0,
      teamIds: Array.isArray(state.team_ids)
        ? state.team_ids as number[]
        : [...new Set(results.flatMap((match) => [match.home, match.away]))],
      matches: results,
      config,
      double: isDouble(asObject(division?.settings), division?.edition_settings),
      tieOrder: Array.isArray(state.tie_order) ? state.tie_order as number[] : null,
    });
  });
}

/** Everything about one group round, read in one go. */
async function loadGroupRound(db: Database, roundId: number) {
  const [row] = await db.select({ round: rounds, division: divisions, edition: editions })
    .from(rounds)
    .innerJoin(divisions, eq(divisions.id, rounds.division_id))
    .innerJoin(editions, eq(editions.id, divisions.edition_id))
    .where(eq(rounds.id, roundId)).limit(1);
  if (!row) throw DomainError.notFound('Round not found');
  if (!isGroupsRound(row.round)) throw DomainError.invalid('This is not a group stage round');
  const { round, division, edition } = row;

  const [siblings, teamRows, editionDivisions, bracketRows] = await Promise.all([
    db.select({ id: rounds.id, name: rounds.name, settings: rounds.settings }).from(rounds)
      .where(eq(rounds.division_id, division.id)).orderBy(asc(rounds.index)),
    db.select({ id: teams.id, name: teams.name, seed: teams.seed, division_id: teams.division_id })
      .from(teams).where(eq(teams.edition_id, edition.id)),
    db.select({ id: divisions.id }).from(divisions).where(eq(divisions.edition_id, edition.id)),
    db.select().from(brackets).where(eq(brackets.division_id, division.id)).orderBy(asc(brackets.id)),
  ]);

  const settings = asObject(division.settings);
  const structure = asObject(asObject(edition.settings).structure);
  const config = readGroupStageConfig(settings);
  // Before assignment finishes a lone division owns every team that has no division yet.
  const ownTeams = teamRows.filter((team) => team.division_id === division.id
    || (team.division_id == null && editionDivisions.length <= 1));
  const qualifierRounds = siblings.filter((other) => isEnabled(other) && isQualifierRound(other));
  const qualifier = qualifierRounds
    .map((other) => readQualifierResult(other.settings))
    .filter((result) => result?.final)
    .at(-1);
  const own = new Set(ownTeams.map((team) => team.id));
  const seeds = qualifierRounds.length > 0
    ? (qualifier?.standings ?? []).flatMap((entry) =>
        entry.advances && entry.teamId != null && own.has(entry.teamId) ? [entry.teamId] : [])
    : [...ownTeams].sort(bySeed).map((team) => team.id);
  const split = splitGroupBypass(seeds, structure.groupBypass as GroupBypassLike | undefined);
  const double = isDouble(settings, edition.settings);

  return {
    round,
    division,
    edition,
    config,
    double,
    stored: readGroupStageResult(round.settings),
    ready: qualifierRounds.length === 0 || qualifier != null,
    seeds,
    bypass: split.bypass,
    entrants: config ? split.entrants.slice(0, groupStageTotals(config, double).teams) : split.entrants,
    groups: bracketRows.filter((bracket) => {
      const state = asObject(bracket.state);
      return bracket.type === 'group' && state.auto_generated === true && state.round_id === round.id;
    }),
    handmade: bracketRows.filter((bracket) =>
      isGroupBracket(bracket) && asObject(bracket.state).auto_generated !== true),
    main: bracketRows.find((bracket) => bracket.name === 'Main bracket' && !isGroupBracket(bracket)),
    mode: (structure.pace === 'live' ? 'sync' : 'async') as BracketLobbyMode,
    capacity: capacityFromEnabledCodes(siblings.filter(isEnabled)
      .map((other) => String(asObject(other.settings).code ?? ''))) ?? division.capacity,
    playIn: settings.leftoverMode === 'bracket_nodes' || structure.leftoverMode === 'bracket_nodes',
  };
}
type GroupRound = Awaited<ReturnType<typeof loadGroupRound>>;

/** Scheduled, played or decided matches: from here the draw is final. */
async function groupsStarted(db: Database, state: GroupRound): Promise<boolean> {
  if (state.groups.length === 0) return false;
  const ids = state.groups.map((group) => group.id);
  const nodes = await db.select({ state: bracketNodes.state }).from(bracketNodes)
    .where(inArray(bracketNodes.bracket_id, ids));
  if (nodes.some((node) => asObject(node.state).winner_team_id != null)) return true;
  const lobbyRows = await editionLobbies(db, state.edition.id);
  for (const id of ids) if (await bracketHasProgress(db, id, lobbyRows)) return true;
  return false;
}

function editionLobbies(db: Database, editionId: number) {
  return db.select({
    id: lobbies.id, settings: lobbies.settings, status: lobbies.status, scheduledAt: lobbies.scheduledAt,
  }).from(lobbies).where(eq(lobbies.edition_id, editionId));
}

async function saveResult(db: Database, roundId: number, groupStage: GroupStageResult) {
  // Merge in SQL so a rule edit saved at the same time is not lost.
  await db.update(rounds).set({
    settings: sql`coalesce(${rounds.settings}, '{}'::jsonb) || ${JSON.stringify({ groupStage })}::jsonb`,
    updatedAt: new Date(),
  }).where(eq(rounds.id, roundId));
}

const groupState = (state: GroupRound, draw: number[][]) => groupSlots(state.config!).map((slot) => ({
  name: slot.name,
  state: {
    auto_generated: true,
    round_id: state.round.id,
    group_index: slot.index,
    pool: slot.poolIndex,
    team_ids: draw[slot.index] ?? [],
  },
}));

/** True when the groups in the database are the ones of `draw`. */
function groupsMatch(state: GroupRound, draw: number[][]): boolean {
  const wanted = groupState(state, draw);
  return wanted.length === state.groups.length && wanted.every((group) => {
    const current = state.groups.find((row) => asObject(row.state).group_index === group.state.group_index);
    if (!current || current.name !== group.name) return false;
    const { tie_order: _tieOrder, ...rest } = asObject(current.state);
    return sameJson(rest, group.state);
  });
}

/** Replaces the groups of the round with the ones of `draw`, their matches and lobbies. */
async function writeGroups(db: Database, state: GroupRound, draw: number[][]): Promise<void> {
  const lobbyRows = await editionLobbies(db, state.edition.id);
  for (const group of state.groups) await removeBracket(db, group.id, lobbyRows, { matches: true });
  await saveResult(db, state.round.id, {
    draw, shape: drawShape(state.config!), closed: false, bypass: [], winners: [], losers: [],
  });

  for (const group of groupState(state, draw)) {
    const [bracket] = await db.insert(brackets).values({
      division_id: state.division.id, name: group.name, type: 'group', state: group.state,
    }).returning();
    if (!bracket) throw new Error('Unable to create group');
    const pairings = groupPairings(group.state.team_ids);
    if (pairings.length === 0) continue;
    const nodes = await db.insert(bracketNodes).values(pairings.map((pairing, index) => ({
      bracket_id: bracket.id,
      round_id: state.round.id,
      index,
      state: {
        home_team_id: pairing.home,
        away_team_id: pairing.away,
        winner_team_id: null,
        matchday: pairing.matchday,
        mode: state.mode,
        side: 'group',
        auto_generated: true,
      },
    }))).returning();
    // The teams are known from the start, so they can schedule their matches right away.
    const ctx = await lobbyContext(db, db, state.edition.id, bracket.id);
    for (const node of nodes.sort((a, b) => a.index - b.index)) await ensureLobbiesForNode(ctx, node, state.mode);
  }
}

/** Runs `work` alone for the round: two draws at once would create every group twice. */
async function withRoundLock<T>(dbWrite: Database, roundId: number, work: (db: Database) => Promise<T>): Promise<T> {
  return dbWrite.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('group-stage'), ${roundId}::int)`);
    return work(tx as unknown as Database);
  });
}

/**
 * Draws the groups of an edition once its seeds are final and keeps them in step with the
 * setup until something is scheduled or played. Only writes when something changed.
 */
export async function syncGroupStages(
  dbRead: Database,
  dbWrite: Database,
  audit: AuditWriter,
  editionId: number,
): Promise<{ changed: number }> {
  const roundRows = (await dbRead.select({ round: rounds, division: divisions })
    .from(rounds).innerJoin(divisions, eq(divisions.id, rounds.division_id))
    .where(eq(divisions.edition_id, editionId)))
    .filter(({ round, division }) => isEnabled(round) && isGroupsRound(round) && readGroupStageConfig(division.settings));

  let changed = 0;
  for (const { round } of roundRows) {
    const pendingDraw = (state: GroupRound): number[][] | null => {
      if (!state.config || !state.ready || state.stored?.closed) return null;
      // Without qualifiers teams keep registering until the edition starts.
      if (!state.stored && state.edition.status !== 'active') return null;
      const draw = resolveDraw({ config: state.config, entrants: state.entrants, stored: state.stored });
      return draw && !groupsMatch(state, draw) ? draw : null;
    };
    if (!pendingDraw(await loadGroupRound(dbRead, round.id))) continue;
    const written = await withRoundLock(dbWrite, round.id, async (db) => {
      const state = await loadGroupRound(db, round.id);
      const draw = pendingDraw(state);
      if (!draw || await groupsStarted(db, state)) return null;
      await writeGroups(db, state, draw);
      return draw;
    });
    if (!written) continue;
    changed += 1;
    await audit({
      action: 'round.groups-draw',
      entityType: 'round',
      entityId: String(round.id),
      after: { draw: written },
      metadata: { edition_id: editionId },
    });
  }
  return { changed };
}

/** Staff draws the groups again, or saves the ones they made by hand. */
export async function setGroupDraw(
  dbWrite: Database,
  audit: AuditWriter,
  roundId: number,
  input: { groups?: number[][] },
  actor?: string,
): Promise<{ edition_id: number }> {
  const { editionId, draw } = await withRoundLock(dbWrite, roundId, async (db) => {
    const state = await loadGroupRound(db, roundId);
    if (!state.config) throw DomainError.invalid('Set up the groups of the division first', 'groups_not_configured');
    if (!state.ready) throw DomainError.conflict('Qualifiers are not final yet', 'groups_not_ready');
    if (state.stored?.closed) throw DomainError.conflict('The group stage is closed', 'groups_closed');
    if (await groupsStarted(db, state)) {
      throw DomainError.conflict('Group matches are already scheduled or played', 'groups_started');
    }
    if (input.groups) {
      const problem = invalidDraw(state.config, state.entrants, input.groups);
      if (problem) throw DomainError.invalid(problem, 'groups_invalid_draw');
    }
    const next = input.groups ?? resolveDraw({ config: state.config, entrants: state.entrants, stored: null });
    if (!next) throw DomainError.invalid('There are not enough teams for these groups', 'groups_not_enough_teams');
    await writeGroups(db, state, next);
    return { editionId: state.edition.id, draw: next };
  });
  await audit({
    actor_id: actor,
    action: 'round.groups-draw',
    entityType: 'round',
    entityId: String(roundId),
    after: { draw, manual: input.groups != null },
    metadata: { edition_id: editionId },
  });
  return { edition_id: editionId };
}

/** Tables of the round, falling back to matches staff created without groups. */
async function roundTables(db: Database, state: GroupRound): Promise<GroupTable[]> {
  if (state.groups.length > 0) return loadGroupTables(db, state.groups);
  if (state.handmade.length > 0) return loadGroupTables(db, state.handmade);
  const matchRows = await db.select(matchColumns).from(matches).where(eq(matches.round_id, state.round.id));
  const scores = await loadScores(db, matchRows);
  const forfeitMaps = mapsToWin(state.round.settings, state.edition.settings);
  const results = matchRows.flatMap((match): GroupMatchResult[] => {
    const result = readGroupMatch({ matches: [match], scores, forfeitMaps });
    return result ? [result] : [];
  });
  return groupsFromMatches(results).map((teamIds, index) => buildGroupTable({
    bracketId: null,
    name: `Group ${index < 26 ? String.fromCharCode(65 + index) : index + 1}`,
    pool: 0,
    teamIds,
    matches: results.filter((match) => teamIds.includes(match.home)),
    config: null,
    double: state.double,
  }));
}

function qualified(state: GroupRound, tables: GroupTable[]) {
  if (!state.config || state.groups.length === 0) return { winners: [], losers: [] };
  const byIndex: GroupTable[] = [];
  state.groups.forEach((group, i) => {
    byIndex[Number(asObject(group.state).group_index)] = tables[i]!;
  });
  return qualifyFromGroups({
    config: state.config,
    tables: groupSlots(state.config).map((slot) => byIndex[slot.index]?.rows ?? []),
    bypass: state.bypass,
    seeds: state.seeds,
    double: state.double,
  });
}

/** Staff view of a group round: draw, tables, ties and who would qualify right now. */
export async function getGroupStage(db: Database, roundId: number): Promise<GroupStageView> {
  const state = await loadGroupRound(db, roundId);
  const [tables, started] = await Promise.all([roundTables(db, state), groupsStarted(db, state)]);
  const closed = state.stored?.closed === true;
  const live = closed ? state.stored! : qualified(state, tables);
  const order = new Map(state.groups.map((group) => [group.id, Number(asObject(group.state).group_index)]));
  return {
    round_id: roundId,
    division_id: state.division.id,
    config: state.config,
    double: state.double,
    ready: state.ready,
    closed,
    started,
    entrants: state.entrants,
    bypass: closed ? state.stored!.bypass : state.bypass,
    groups: tables.sort((a, b) => (order.get(a.bracket_id ?? 0) ?? 0) - (order.get(b.bracket_id ?? 0) ?? 0)),
    winners: live.winners,
    losers: live.losers,
  };
}

/**
 * Staff closes the group stage: ties are settled with the order they gave and the
 * qualified teams seed both sides of the bracket. Reopening is only possible while the
 * bracket is untouched. Callers refresh the competition afterwards.
 */
export async function finalizeGroupStage(
  dbWrite: Database,
  audit: AuditWriter,
  roundId: number,
  input: FinalizeGroupStageInput,
  actor?: string,
): Promise<{ edition_id: number }> {
  const { editionId, result } = await withRoundLock(dbWrite, roundId, async (db) => {
    const state = await loadGroupRound(db, roundId);
    if (!state.config || !state.stored || state.groups.length === 0) {
      throw DomainError.conflict('The groups are not drawn yet', 'groups_not_drawn');
    }
    if (!input.closed) {
      if (state.main && await bracketHasProgress(db, state.main.id, await editionLobbies(db, state.edition.id))) {
        throw DomainError.conflict('Bracket matches are already scheduled or played', 'bracket_started');
      }
      const reopened: GroupStageResult = { ...state.stored, closed: false, bypass: [], winners: [], losers: [] };
      await saveResult(db, roundId, reopened);
      return { editionId: state.edition.id, result: reopened };
    }

    for (const tie of input.ties) {
      const group = state.groups.find((row) => row.id === tie.bracket_id);
      const members = asObject(group?.state).team_ids as number[] | undefined;
      if (!group || new Set(tie.team_ids).size !== tie.team_ids.length || tie.team_ids.some((id) => !members?.includes(id))) {
        throw DomainError.invalid('The tie order has teams of another group', 'groups_invalid_tie');
      }
      group.state = { ...asObject(group.state), tie_order: tie.team_ids };
      await db.update(brackets).set({ state: group.state, updatedAt: new Date() }).where(eq(brackets.id, group.id));
    }
    const tables = await loadGroupTables(db, state.groups);
    if (!input.allowPending && tables.some((table) => table.pending > 0)) {
      throw DomainError.conflict('Some group matches have no result', 'groups_pending');
    }
    if (tables.some((table) => table.ties.length > 0)) {
      throw DomainError.conflict('Some ties decide who qualifies: set their order first', 'groups_tied');
    }
    const seeds = qualified(state, tables);
    if (state.capacity != null && seeds.winners.length > state.capacity && !state.playIn) {
      throw DomainError.conflict(
        `${seeds.winners.length} teams go to winners but the bracket has ${state.capacity} places`,
        'groups_overflow',
      );
    }
    const closed: GroupStageResult = { ...state.stored, closed: true, bypass: state.bypass, ...seeds };
    await saveResult(db, roundId, closed);
    return { editionId: state.edition.id, result: closed };
  });
  await audit({
    actor_id: actor,
    action: input.closed ? 'round.groups-close' : 'round.groups-reopen',
    entityType: 'round',
    entityId: String(roundId),
    after: result,
    metadata: { edition_id: editionId },
  });
  return { edition_id: editionId };
}
