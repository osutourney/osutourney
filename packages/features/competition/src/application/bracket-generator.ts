import type { AuditWriter } from '@osutourney/audit';
import {
  capacityFromEnabledCodes,
  groupStageTotals,
  losersBracketLayout,
  readGroupStageConfig,
  readGroupStageResult,
} from '@osutourney/contracts';
import {
  bracketNodes,
  brackets,
  divisions,
  editions,
  lobbies,
  matches,
  phases,
  rounds,
  teams,
  type Database,
} from '@osutourney/database';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { resolveBracketEditionId, roundEditionScope } from './edition-scope.js';
import { readQualifierResult } from './qualifier-round.js';
import { isGroupsRound, isQualifierRound } from './round-helpers.js';
import { lobbyNeedsTeams, nodeLobbyName, syncNodeTeams } from '../infrastructure/node-teams.js';
import { DomainError } from '@osutourney/domain-kit';
import { type BracketLobbyMode, asObject, idOf, isBracketRound, isStartedRound, isLoserRound, isGrandFinalRound, resolveBracketCapacity, PLANNER_VERSION, planEditionBracket } from '../domain/bracket-plan.js';
export { type BracketLobbyMode, type BracketRoundRef, type BracketNodePlan, type BracketPlan, isBracketRound, isStartedRound, isLoserRound, resolveBracketCapacity, planEditionBracket } from '../domain/bracket-plan.js';

export type GenerateBracketOptions = {
  /** Restrict generation to a single bracket round. */
  roundId?: number;
  /** Override the pace-derived lobby mode. */
  mode?: BracketLobbyMode;
  /** Rebuild existing generated nodes/lobbies instead of reusing them. */
  force?: boolean;
  /** Set to false to generate only the node tree. */
  createLobbies?: boolean;
  /** Limit generation to the rounds and teams of one division. */
  divisionId?: number;
  /**
   * Idempotent automatic sync: builds the tree even without teams, re-seeds it while
   * nothing has been played or scheduled, creates lobbies and trims the first rounds
   * only once a bracket round has started.
   */
  auto?: boolean;
};

export type GenerateBracketResult = {
  edition_id: number;
  bracket_id: number | null;
  created_nodes: number;
  created_lobbies: number;
  skipped_lobbies: number;
  seeds: number[];
  capacity: number;
  play_in_seeds: number[];
  mode: BracketLobbyMode;
  bracket_type: 'single_elim' | 'double_elim';
  round_ids: number[];
  reused: boolean;
};

export { isQualifierRound };

type TeamRef = { id: number; name: string; seed: number | null };
type LobbyRef = { id: number; round_id: number | null; status?: string; settings: unknown };
type RoundRef = { id: number; name: string };
export type LobbyContext = {
  dbRead: Database;
  dbWrite: Database;
  editionId: number;
  bracketId: number;
  roundMap: Map<number, RoundRef>;
  teamMap: Map<number, TeamRef>;
  lobbies: LobbyRef[];
};

function teamLabel(map: Map<number, TeamRef>, id: number | null): string {
  if (id == null) return 'TBD';
  const team = map.get(id);
  return team ? team.name : `#${id}`;
}

export async function ensureLobbiesForNode(
  ctx: LobbyContext,
  node: { id: number; index: number; round_id: number | null; state: unknown },
  fallbackMode: BracketLobbyMode,
): Promise<number> {
  const state = asObject(node.state);
  const mode: BracketLobbyMode = state.mode === 'async' || state.mode === 'sync'
    ? state.mode
    : fallbackMode;
  const home = idOf(state.home_team_id);
  const away = idOf(state.away_team_id);
  // The second grand final only gets a lobby once it is known that it will be played.
  if (state.side === 'grand_reset' && (state.skipped === true || !home || !away)) return 0;
  const nodeLobbies = ctx.lobbies.filter(
    (lobby) => idOf(asObject(lobby.settings).bracket_node_id) === node.id,
  );
  const sides: Array<'home' | 'away' | null> = mode === 'async' ? ['home', 'away'] : [null];
  const roundName = node.round_id ? ctx.roundMap.get(node.round_id)?.name ?? 'Bracket' : 'Bracket';
  const homeLabel = teamLabel(ctx.teamMap, home);
  const awayLabel = teamLabel(ctx.teamMap, away);
  let created = 0;

  // Keep the edition match index on existing lobbies (used in Discord results, never the DB id).
  for (const lobby of nodeLobbies) {
    const settings = asObject(lobby.settings);
    if (settings.match_index === node.index) continue;
    const next = { ...settings, match_index: node.index };
    await ctx.dbWrite.update(lobbies).set({ settings: next }).where(eq(lobbies.id, lobby.id));
    lobby.settings = next;
  }

  // When a sync lobby is switched to async, reuse it as the home-side lobby
  // instead of leaving a third, side-less lobby behind.
  if (mode === 'async') {
    const sideLess = nodeLobbies.find((lobby) => !asObject(lobby.settings).playing_side);
    if (sideLess && !nodeLobbies.some((lobby) => asObject(lobby.settings).playing_side === 'home')) {
      const settings = { ...asObject(sideLess.settings), mode, playing_side: 'home', match_index: node.index };
      await ctx.dbWrite.update(lobbies).set({ settings }).where(eq(lobbies.id, sideLess.id));
      sideLess.settings = settings;
    }
  }

  // Lobbies are created before the teams are known.
  if (nodeLobbies.some((lobby) => lobbyNeedsTeams(lobby.status ?? 'scheduled', lobby.settings, state))) {
    await syncNodeTeams(ctx.dbWrite, node.id);
  }

  for (const side of sides) {
    if (side && nodeLobbies.some((lobby) => asObject(lobby.settings).playing_side === side)) continue;
    if (!side && nodeLobbies.length > 0) continue;

    const settings: Record<string, unknown> = {
      bracket_node_id: node.id,
      bracket_id: ctx.bracketId,
      match_index: node.index,
      mode,
      ...(home ? { home_team_id: home } : {}),
      ...(away ? { away_team_id: away } : {}),
      ...(side ? { playing_side: side } : {}),
      auto_generated: true,
    };
    const inserted = await ctx.dbWrite.insert(lobbies).values({
      edition_id: ctx.editionId,
      round_id: node.round_id ?? null,
      name: nodeLobbyName({ round: roundName, home: homeLabel, away: awayLabel, side }),
      status: 'scheduled',
      settings,
    }).returning();
    const lobby = inserted[0];
    if (!lobby) continue;
    ctx.lobbies.push({ id: lobby.id, round_id: lobby.round_id, settings });
    await ctx.dbWrite.insert(matches).values({
      edition_id: ctx.editionId,
      round_id: node.round_id ?? null,
      bracket_node_id: node.id,
      lobby_id: lobby.id,
      home_team_id: home,
      away_team_id: away,
      status: 'scheduled',
      result: { match_index: node.index },
    });
    created += 1;
  }

  return created;
}

export async function lobbyContext(
  dbRead: Database,
  dbWrite: Database,
  editionId: number,
  bracketId: number,
): Promise<LobbyContext> {
  const [roundRows, teamRows, lobbyRows] = await Promise.all([
    dbRead.select({ id: rounds.id, name: rounds.name }).from(rounds)
      .leftJoin(phases, eq(rounds.phase_id, phases.id))
      .leftJoin(divisions, eq(rounds.division_id, divisions.id))
      .where(roundEditionScope(editionId)),
    dbRead.select({
      id: teams.id, name: teams.name, seed: teams.seed,
    }).from(teams).where(eq(teams.edition_id, editionId)),
    dbRead.select({ id: lobbies.id, round_id: lobbies.round_id, status: lobbies.status, settings: lobbies.settings })
      .from(lobbies).where(eq(lobbies.edition_id, editionId)),
  ]);
  return {
    dbRead,
    dbWrite,
    editionId,
    bracketId,
    roundMap: new Map(roundRows.map((row) => [row.id, row])),
    teamMap: new Map(teamRows.map((row) => [row.id, row])),
    lobbies: lobbyRows,
  };
}

/** Ensure the lobbies of a single node match its saved sync/async mode. */
export async function ensureBracketNodeLobbies(
  dbRead: Database,
  dbWrite: Database,
  audit: AuditWriter,
  nodeId: number,
  options: { mode?: BracketLobbyMode } = {},
): Promise<{ created: number; node_id: number }> {
  const node = (await dbRead.select().from(bracketNodes).where(eq(bracketNodes.id, nodeId)).limit(1))[0];
  if (!node) throw DomainError.notFound('Bracket node not found');
  const bracket = (await dbRead.select().from(brackets).where(eq(brackets.id, node.bracket_id)).limit(1))[0];
  if (!bracket) throw DomainError.notFound('Bracket not found');
  const editionId = await resolveBracketEditionId(dbRead, bracket);
  if (editionId == null) throw DomainError.notFound('Bracket edition not found');

  const ctx = await lobbyContext(dbRead, dbWrite, editionId, bracket.id);
  const mode = options.mode ?? (asObject(node.state).mode === 'async' ? 'async' : 'sync');
  if (options.mode) {
    await dbWrite.update(bracketNodes)
      .set({ state: { ...asObject(node.state), mode } })
      .where(eq(bracketNodes.id, node.id));
  }
  const created = await ensureLobbiesForNode(ctx, node, mode);
  await audit({
    action: 'bracket-node.ensure-lobbies',
    entityType: 'bracket-node',
    entityId: String(nodeId),
    after: { created, mode },
  });
  return { created, node_id: nodeId };
}

/**
 * Generate the automatic bracket for an edition once a bracket round starts.
 * Seeds come from the closed group stage, else from the final qualifier round
 * standings, otherwise from the registered teams' manual seed. Nodes are linked so the existing
 * advance/forfeit flow works unchanged.
 *
 * One run at a time per edition, all or nothing: the worker and staff may start it together, and
 * two runs would each build their own tree.
 */
export async function generateEditionBracket(
  dbWrite: Database,
  audit: AuditWriter,
  editionId: number,
  options: GenerateBracketOptions = {},
): Promise<GenerateBracketResult> {
  const entries: Array<Parameters<AuditWriter>[0]> = [];
  const result = await dbWrite.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('edition-bracket'), ${editionId}::int)`);
    const db = tx as unknown as Database;
    return buildEditionBracket(db, db, async (entry) => { entries.push(entry); }, editionId, options);
  });
  for (const entry of entries) await audit(entry);
  return result;
}

async function buildEditionBracket(
  dbRead: Database,
  dbWrite: Database,
  audit: AuditWriter,
  editionId: number,
  options: GenerateBracketOptions,
): Promise<GenerateBracketResult> {
  const edition = (await dbRead.select().from(editions).where(eq(editions.id, editionId)).limit(1))[0];
  if (!edition) throw DomainError.notFound('Edition not found');

  const structure = asObject(asObject(edition.settings).structure);
  const mode: BracketLobbyMode = options.mode
    ?? (structure.pace === 'live' ? 'sync' : 'async');

  const roundRows = await dbRead.select({ round: rounds })
    .from(rounds)
    .leftJoin(phases, eq(rounds.phase_id, phases.id))
    .leftJoin(divisions, eq(rounds.division_id, divisions.id))
    .where(roundEditionScope(editionId))
    .orderBy(asc(phases.index), asc(rounds.index));
  const allRounds = roundRows.map((row) => row.round);
  // `round_id` is only the trigger; build the whole tree once so every later
  // bracket round already has its nodes and lobbies (old workflow parity).
  const bracketRounds = allRounds
    .filter((round) => options.divisionId == null || round.division_id === options.divisionId)
    .filter((round) => asObject(round.settings).enabled !== false)
    .filter(isBracketRound);

  if (bracketRounds.length === 0) throw DomainError.invalid('No enabled bracket rounds in this edition');
  const started = bracketRounds.some(isStartedRound);
  const createLobbies = options.createLobbies !== false && (!options.auto || started);

  const firstRound = bracketRounds[0]!;
  const divisionId = options.divisionId ?? firstRound.division_id ?? null;
  const division = divisionId != null
    ? (await dbRead.select().from(divisions).where(eq(divisions.id, divisionId)).limit(1))[0]
    : undefined;
  const divSettings = asObject(division?.settings);
  // Division settings win; edition.structure is the legacy fallback.
  const bracketType = divSettings.bracketType === 'double' || structure.bracketType === 'double'
    ? 'double'
    : 'single';
  const grandFinalReset = bracketType === 'double' && divSettings.grandFinalReset === true;
  const leftoverMode: 'qualifiers' | 'bracket_nodes' =
    divSettings.leftoverMode === 'bracket_nodes' || structure.leftoverMode === 'bracket_nodes'
      ? 'bracket_nodes'
      : 'qualifiers';
  const capacityHint = division?.capacity
    ?? capacityFromEnabledCodes(
      Array.isArray(divSettings.enabledRoundCodes)
        ? divSettings.enabledRoundCodes.map((code) => String(code))
        : [],
    );

  const editionTeams = await dbRead.select({
    id: teams.id, name: teams.name, seed: teams.seed, division_id: teams.division_id,
  }).from(teams).where(eq(teams.edition_id, editionId));
  // Before assignment finishes a lone division owns every team that has no division yet.
  const editionDivisionCount = options.divisionId == null ? 0 : (await dbRead.select({ id: divisions.id })
    .from(divisions).where(eq(divisions.edition_id, editionId))).length;
  const teamRows = options.divisionId == null
    ? editionTeams
    : editionTeams.filter((team) => team.division_id === options.divisionId
      || (team.division_id == null && editionDivisionCount <= 1));
  const teamIds = new Set(teamRows.map((team) => team.id));
  const lobbyRows = await dbRead.select({
    id: lobbies.id, round_id: lobbies.round_id, settings: lobbies.settings, status: lobbies.status,
    scheduledAt: lobbies.scheduledAt,
  }).from(lobbies).where(eq(lobbies.edition_id, editionId));

  const qualifierRounds = allRounds.filter((round) =>
    (options.divisionId == null || round.division_id === options.divisionId)
    && asObject(round.settings).enabled !== false
    && isQualifierRound(round));
  // Seeds exist only once the whole round is final, never lobby by lobby.
  const qualifier = qualifierRounds
    .map((round) => readQualifierResult(round.settings))
    .filter((result) => result?.final)
    .at(-1);
  const ranked = (qualifier?.standings ?? [])
    .flatMap((row) => row.teamId != null && teamIds.has(row.teamId) ? [row] : []);
  const advancing = ranked.filter((row) => row.advances);
  // A configured group stage is the only way into the bracket: TBD until staff close it.
  const groupRound = allRounds.find((round) =>
    divisionId != null && round.division_id === divisionId
    && asObject(round.settings).enabled !== false
    && isGroupsRound(round));
  const groupConfig = groupRound ? readGroupStageConfig(divSettings) : null;
  const groups = groupConfig ? readGroupStageResult(groupRound!.settings) : null;
  const stillHere = (ids: number[] | undefined) => (ids ?? []).filter((id) => teamIds.has(id));
  const losersSeeds = groups?.closed ? stillHere(groups.losers) : [];
  const losersEntrants = groupConfig ? groupStageTotals(groupConfig, bracketType === 'double').losers : 0;
  // With leftoverMode=qualifiers, standings are the source of truth — keep a TBD
  // skeleton until the round is final instead of planting the full roster.
  const seeds = groupConfig
    ? (groups?.closed ? stillHere(groups.winners) : [])
    : ranked.length > 0
      ? (advancing.length > 0 ? advancing : ranked).map((row) => row.teamId!)
      : (leftoverMode === 'qualifiers' && qualifierRounds.length > 0)
        ? []
        : [...teamRows].sort(bySeed).map((team) => team.id);
  // The tree is a skeleton while teams are missing: empty slots read as TBD.
  const planRounds = options.auto && started
    ? trimBracketRounds(bracketRounds, seeds.length, bracketType, losersSeeds.length || losersEntrants)
    : bracketRounds;
  const plan = planEditionBracket({
    rounds: planRounds,
    seeds,
    bracketType,
    leftoverMode,
    capacityHint,
    losersSeeds,
    losersEntrants,
    grandFinalReset,
  });
  const signature = JSON.stringify({
    rounds: planRounds.map((round) => round.id),
    seeds: plan.seeds,
    started,
    bracketType,
    leftoverMode,
    capacity: plan.capacity,
    ...(grandFinalReset ? { grandFinalReset } : {}),
    ...(groupConfig ? { losersSeeds, losersEntrants } : {}),
    // Full single-elimination trees did not change, so they keep their old signature.
    ...(bracketType === 'double' || plan.seeds.length < plan.capacity ? { planner: PLANNER_VERSION } : {}),
  });
  const bracketScope = firstRound.division_id != null
    ? eq(brackets.division_id, firstRound.division_id)
    : firstRound.phase_id != null
      ? eq(brackets.phase_id, firstRound.phase_id)
      : undefined;
  if (!bracketScope) throw DomainError.conflict('Bracket round has no division or phase scope');

  const existing = (await dbRead.select().from(brackets)
    .where(and(bracketScope, eq(brackets.name, 'Main bracket')))
    .limit(1))[0];

  let force = options.force === true;
  if (options.auto && existing && !force) {
    const current = asObject(existing.state).signature;
    if (current !== signature && !(await bracketHasProgress(dbRead, existing.id, lobbyRows))) force = true;
  }

  if (force && existing) {
    await removeBracket(dbWrite, existing.id, lobbyRows, { matches: options.auto === true });
  }

  let bracket = existing && !force ? existing : undefined;
  if (!bracket) {
    bracket = (await dbWrite.insert(brackets).values({
      phase_id: firstRound.phase_id ?? null,
      division_id: firstRound.division_id ?? null,
      name: 'Main bracket',
      type: plan.bracket_type,
      state: { auto_generated: true, bracket_type: bracketType, signature },
    }).returning())[0];
  }
  if (!bracket) throw new Error('Unable to create bracket');

  const ctx = await lobbyContext(dbRead, dbWrite, editionId, bracket.id);
  const existingNodes = await dbRead.select().from(bracketNodes)
    .where(eq(bracketNodes.bracket_id, bracket.id))
    .orderBy(asc(bracketNodes.index));
  let createdNodes = 0;
  let createdLobbies = 0;

  if (existingNodes.length > 0 && !force) {
    for (const node of existingNodes) {
      if (!createLobbies) continue;
      createdLobbies += await ensureLobbiesForNode(ctx, node, mode);
    }
  } else {
    const keyToId = new Map<string, number>();
    let index = 0;
    for (const node of plan.nodes) {
      const created = (await dbWrite.insert(bracketNodes).values({
        bracket_id: bracket.id,
        round_id: node.round_id,
        index: index++,
        state: {
          home_team_id: node.home_team_id,
          away_team_id: node.away_team_id,
          winner_team_id: node.winner_team_id,
          mode,
          side: node.side,
          auto_generated: true,
          ...(node.play_in ? { play_in: true } : {}),
          ...(node.next_slot ? { next_slot: node.next_slot } : {}),
          ...(node.loser_next_slot ? { loser_next_slot: node.loser_next_slot } : {}),
        },
      }).returning())[0];
      if (created) keyToId.set(node.key, created.id);
    }
    createdNodes = keyToId.size;

    for (const node of plan.nodes) {
      const nodeId = keyToId.get(node.key);
      if (!nodeId) continue;
      await dbWrite.update(bracketNodes).set({
        next_node_id: node.next_key ? keyToId.get(node.next_key) ?? null : null,
        loser_next_node_id: node.loser_next_key ? keyToId.get(node.loser_next_key) ?? null : null,
      }).where(eq(bracketNodes.id, nodeId));
    }

    if (createLobbies) {
      const created = await dbRead.select().from(bracketNodes)
        .where(eq(bracketNodes.bracket_id, bracket.id))
        .orderBy(asc(bracketNodes.index));
      for (const node of created) {
        createdLobbies += await ensureLobbiesForNode(ctx, node, mode);
      }
    }
  }

  const result: GenerateBracketResult = {
    edition_id: editionId,
    bracket_id: bracket.id,
    created_nodes: createdNodes,
    created_lobbies: createdLobbies,
    skipped_lobbies: !createLobbies ? 0 : Math.max(0, plan.nodes.length * (mode === 'async' ? 2 : 1) - createdLobbies),
    seeds: plan.seeds,
    capacity: plan.capacity,
    play_in_seeds: plan.play_in_seeds,
    mode,
    bracket_type: plan.bracket_type,
    round_ids: bracketRounds.map((round) => round.id),
    reused: existingNodes.length > 0 && !force,
  };
  if (options.auto && result.reused && createdNodes === 0 && createdLobbies === 0) return result;
  await audit({
    action: 'bracket.generate',
    entityType: 'bracket',
    entityId: String(bracket.id),
    after: result,
  });
  return result;
}

/**
 * Drops the first winner-side bracket rounds a field is too small to fill (16 rounds
 * for 6 teams become the quarterfinals onward). Explicit losers rounds stay attached
 * after the remaining winner rounds and never inflate the capacity math.
 */
export function trimBracketRounds<T extends { index: number; name?: string; settings?: unknown }>(
  rounds: T[],
  teamCount: number,
  bracketType: string,
  /** Teams that start in losers: they add rounds before the first drop. */
  losersEntrants = 0,
): T[] {
  const sorted = [...rounds].sort((a, b) => a.index - b.index);
  if (teamCount < 2) return sorted;
  const double = bracketType === 'double' || bracketType === 'double_elim';
  const hasExplicitLosers = sorted.some((round) => isLoserRound(round));
  if (hasExplicitLosers) {
    const winners = sorted.filter((round) => !isLoserRound(round));
    const losers = sorted.filter((round) => isLoserRound(round));
    if (winners.length === 0) return sorted;
    let winnerList = winners;
    while (winnerList.length > 1) {
      const currentCap = resolveBracketCapacity({ winnerRounds: winnerList });
      // Drop the leading round only while the field still fits in the next size down.
      if (teamCount > currentCap / 2) break;
      winnerList = winnerList.slice(1);
    }
    const ladderCount = winnerList.filter((round) => !isGrandFinalRound(round)).length || winnerList.length;
    // Trimming removes the first winners stages, so the losers rounds that remain are the last ones.
    const needed = losersBracketLayout(ladderCount, losersEntrants).length;
    const loserKeep = double && needed > 0 ? losers.slice(-needed) : [];
    return [...winnerList, ...loserKeep];
  }
  // Undifferentiated lists (no `side: losers`): keep the historical half-split for double.
  const winnerRoundsOf = (count: number) => (double ? Math.max(1, Math.ceil(count / 2)) : count);
  let list = sorted;
  while (list.length > 1 && teamCount <= 2 ** (winnerRoundsOf(list.length) - 1)) list = list.slice(1);
  return list;
}

/** Registered teams in seed order; the ones without a seed go last, by name. */
export function bySeed(
  a: { id: number; name: string; seed: number | null },
  b: { id: number; name: string; seed: number | null },
): number {
  return (a.seed ?? Number.MAX_SAFE_INTEGER) - (b.seed ?? Number.MAX_SAFE_INTEGER)
    || a.name.localeCompare(b.name)
    || a.id - b.id;
}

/** Deletes a generated bracket with its lobbies and, optionally, its untouched matches. */
export async function removeBracket(
  db: Database,
  bracketId: number,
  lobbyRows: ReadonlyArray<{ id: number; settings: unknown }>,
  options: { matches: boolean },
): Promise<void> {
  const nodeIds = (await db.select({ id: bracketNodes.id }).from(bracketNodes)
    .where(eq(bracketNodes.bracket_id, bracketId))).map((node) => node.id);
  const own = new Set(nodeIds);
  const stale = lobbyRows.filter((lobby) => {
    const nodeId = idOf(asObject(lobby.settings).bracket_node_id);
    return nodeId != null && own.has(nodeId);
  });
  if (stale.length) await db.delete(lobbies).where(inArray(lobbies.id, stale.map((lobby) => lobby.id)));
  // Untouched auto matches would otherwise be left orphaned once their nodes are gone.
  if (options.matches && nodeIds.length) {
    await db.delete(matches).where(inArray(matches.bracket_node_id, nodeIds));
  }
  await db.delete(brackets).where(eq(brackets.id, bracketId));
}

/** True once anything on the bracket was played, scheduled or scored: it is no longer safe to re-seed. */
export async function bracketHasProgress(
  dbRead: Database,
  bracketId: number,
  lobbyRows: Array<{ settings: unknown; status: string; scheduledAt: Date | null }>,
): Promise<boolean> {
  const nodes = await dbRead.select({ id: bracketNodes.id }).from(bracketNodes)
    .where(eq(bracketNodes.bracket_id, bracketId));
  if (nodes.length === 0) return false;
  const ids = new Set(nodes.map((node) => node.id));
  const touched = lobbyRows.some((lobby) => {
    const nodeId = idOf(asObject(lobby.settings).bracket_node_id);
    return nodeId != null && ids.has(nodeId) && (lobby.status !== 'scheduled' || lobby.scheduledAt != null);
  });
  if (touched) return true;
  const played = await dbRead.select({ status: matches.status, winner: matches.winner_team_id })
    .from(matches).where(inArray(matches.bracket_node_id, [...ids]));
  return played.some((match) => match.status !== 'scheduled' || match.winner != null);
}

/**
 * Keeps every division's bracket in step with its rounds and teams. Safe to call
 * as often as needed: it only writes when the planned tree changed.
 */
export async function syncEditionBrackets(
  dbRead: Database,
  dbWrite: Database,
  audit: AuditWriter,
  editionId: number,
): Promise<GenerateBracketResult[]> {
  const roundRows = await dbRead.select({ round: rounds })
    .from(rounds)
    .leftJoin(phases, eq(rounds.phase_id, phases.id))
    .leftJoin(divisions, eq(rounds.division_id, divisions.id))
    .where(roundEditionScope(editionId));
  const bracketRounds = roundRows
    .map((row) => row.round)
    .filter((round) => asObject(round.settings).enabled !== false)
    .filter(isBracketRound);
  if (bracketRounds.length === 0) return [];

  const divisionIds = [...new Set(
    bracketRounds.map((round) => round.division_id).filter((id): id is number => id != null),
  )];
  const results: GenerateBracketResult[] = [];
  if (divisionIds.length === 0) {
    results.push(await generateEditionBracket(dbWrite, audit, editionId, { auto: true }));
    return results;
  }
  for (const divisionId of divisionIds) {
    results.push(await generateEditionBracket(dbWrite, audit, editionId, { auto: true, divisionId }));
  }
  return results;
}