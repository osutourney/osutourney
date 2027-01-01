import type { AuditWriter } from '@osutourney/audit';
import { groupStageTotals, readGroupStageConfig, readGroupStageResult } from '@osutourney/rules/group-stage';
import { capacityFromEnabledCodes, losersBracketLayout } from '@osutourney/rules/round-templates';
import type { CompetitionStore } from '../domain/competition-store.js';
import type { BracketRecord, LobbyRecord } from '../domain/competition-records.js';
import { readQualifierResult } from './qualifier-round.js';
import { isGroupsRound, isQualifierRound } from './round-helpers.js';
import { lobbyNeedsTeams, nodeLobbyName } from '../domain/node-lobbies.js';
import { DomainError } from '@osutourney/domain-kit';
import { type BracketLobbyMode, asObject, idOf, isBracketRound, isStartedRound, isLoserRound, isGrandFinalRound, resolveBracketCapacity, PLANNER_VERSION, planEditionBracket } from '../domain/bracket-plan.js';
import { readLobbySettings, type LobbySettingsPatch } from '@osutourney/contracts/lobby-settings';
import { readEditionSettings } from '@osutourney/contracts/stored-edition-settings';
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
  read: CompetitionStore;
  write: CompetitionStore;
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
    (lobby) => idOf(readLobbySettings(lobby.settings).bracket_node_id) === node.id,
  );
  const sides: Array<'home' | 'away' | null> = mode === 'async' ? ['home', 'away'] : [null];
  const roundName = node.round_id ? ctx.roundMap.get(node.round_id)?.name ?? 'Bracket' : 'Bracket';
  const homeLabel = teamLabel(ctx.teamMap, home);
  const awayLabel = teamLabel(ctx.teamMap, away);
  let created = 0;

  // Keep the edition match index on existing lobbies (used in Discord results, never the DB id).
  for (const lobby of nodeLobbies) {
    if (readLobbySettings(lobby.settings).match_index === node.index) continue;
    const patch: LobbySettingsPatch = { match_index: node.index };
    const next = { ...asObject(lobby.settings), ...patch };
    await ctx.write.updateLobby(lobby.id, { settings: next });
    lobby.settings = next;
  }

  // When a sync lobby is switched to async, reuse it as the home-side lobby
  // instead of leaving a third, side-less lobby behind.
  if (mode === 'async') {
    const sideLess = nodeLobbies.find((lobby) => !readLobbySettings(lobby.settings).playing_side);
    if (sideLess && !nodeLobbies.some((lobby) => readLobbySettings(lobby.settings).playing_side === 'home')) {
      const settings = { ...asObject(sideLess.settings), mode, playing_side: 'home', match_index: node.index };
      await ctx.write.updateLobby(sideLess.id, { settings });
      sideLess.settings = settings;
    }
  }

  // Lobbies are created before the teams are known.
  if (nodeLobbies.some((lobby) => lobbyNeedsTeams(lobby.status ?? 'scheduled', lobby.settings, state))) {
    await ctx.write.syncNodeTeams(node.id);
  }

  for (const side of sides) {
    if (side && nodeLobbies.some((lobby) => readLobbySettings(lobby.settings).playing_side === side)) continue;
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
    const lobby = await ctx.write.insertLobby({
      edition_id: ctx.editionId,
      round_id: node.round_id ?? null,
      name: nodeLobbyName({ round: roundName, home: homeLabel, away: awayLabel, side }),
      status: 'scheduled',
      settings,
    });
    if (!lobby) continue;
    ctx.lobbies.push({ id: lobby.id, round_id: lobby.round_id, settings });
    await ctx.write.insertMatch({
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
  read: CompetitionStore,
  write: CompetitionStore,
  editionId: number,
  bracketId: number,
): Promise<LobbyContext> {
  const [roundRows, teamRows, lobbyRows] = await Promise.all([
    read.listEditionRounds(editionId),
    read.listTeams(editionId),
    read.listEditionLobbies(editionId),
  ]);
  return {
    read,
    write,
    editionId,
    bracketId,
    roundMap: new Map(roundRows.map((row) => [row.id, row])),
    teamMap: new Map(teamRows.map((row) => [row.id, row])),
    lobbies: lobbyRows,
  };
}

/** Edition of a bracket: V1 through the division, legacy data through the phase. */
async function bracketEditionId(store: CompetitionStore, bracket: BracketRecord): Promise<number | null> {
  if (bracket.division_id != null) {
    const division = await store.findDivision(bracket.division_id);
    if (division) return division.edition_id;
  }
  return bracket.phase_id != null ? store.findPhaseEditionId(bracket.phase_id) : null;
}

/** Ensure the lobbies of a single node match its saved sync/async mode. */
export async function ensureBracketNodeLobbies(
  read: CompetitionStore,
  write: CompetitionStore,
  audit: AuditWriter,
  nodeId: number,
  options: { mode?: BracketLobbyMode } = {},
): Promise<{ created: number; node_id: number }> {
  const node = await read.findNode(nodeId);
  if (!node) throw DomainError.notFound('Bracket node not found');
  const bracket = await read.findBracket(node.bracket_id);
  if (!bracket) throw DomainError.notFound('Bracket not found');
  const editionId = await bracketEditionId(read, bracket);
  if (editionId == null) throw DomainError.notFound('Bracket edition not found');

  const ctx = await lobbyContext(read, write, editionId, bracket.id);
  const mode = options.mode ?? (asObject(node.state).mode === 'async' ? 'async' : 'sync');
  if (options.mode) {
    await write.updateNode(node.id, { state: { ...asObject(node.state), mode } });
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
  store: CompetitionStore,
  audit: AuditWriter,
  editionId: number,
  options: GenerateBracketOptions = {},
): Promise<GenerateBracketResult> {
  const entries: Array<Parameters<AuditWriter>[0]> = [];
  const result = await store.withLock('edition-bracket', editionId, (locked) =>
    buildEditionBracket(locked, locked, async (entry) => { entries.push(entry); }, editionId, options));
  for (const entry of entries) await audit(entry);
  return result;
}

async function buildEditionBracket(
  read: CompetitionStore,
  write: CompetitionStore,
  audit: AuditWriter,
  editionId: number,
  options: GenerateBracketOptions,
): Promise<GenerateBracketResult> {
  const edition = await read.findEdition(editionId);
  if (!edition) throw DomainError.notFound('Edition not found');

  const structure = asObject(readEditionSettings(edition.settings).structure);
  const mode: BracketLobbyMode = options.mode
    ?? (structure.pace === 'live' ? 'sync' : 'async');

  const allRounds = await read.listEditionRounds(editionId, 'phase');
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
    ? (await read.findDivision(divisionId)) ?? undefined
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

  const editionTeams = await read.listTeams(editionId);
  // Before assignment finishes a lone division owns every team that has no division yet.
  const editionDivisionCount = options.divisionId == null ? 0 : (await read.listDivisions(editionId)).length;
  const teamRows = options.divisionId == null
    ? editionTeams
    : editionTeams.filter((team) => team.division_id === options.divisionId
      || (team.division_id == null && editionDivisionCount <= 1));
  const teamIds = new Set(teamRows.map((team) => team.id));
  const lobbyRows = await read.listEditionLobbies(editionId);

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
  const bracketSeeds = () => {
    if (groupConfig) return groups?.closed ? stillHere(groups.winners) : [];
    if (ranked.length > 0) return (advancing.length > 0 ? advancing : ranked).map((row) => row.teamId!);
    if (leftoverMode === 'qualifiers' && qualifierRounds.length > 0) return [];
    return [...teamRows].sort(bySeed).map((team) => team.id);
  };
  const seeds = bracketSeeds();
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
  const scopeOfFirstRound = () => {
    if (firstRound.division_id != null) return { division_id: firstRound.division_id };
    if (firstRound.phase_id != null) return { phase_id: firstRound.phase_id };
    throw DomainError.conflict('Bracket round has no division or phase scope');
  };
  const bracketScope = scopeOfFirstRound();

  const existing = await read.findBracketByName(bracketScope, 'Main bracket');

  let force = options.force === true;
  if (options.auto && existing && !force) {
    const current = asObject(existing.state).signature;
    if (current !== signature && !(await bracketHasProgress(read, existing.id, lobbyRows))) force = true;
  }

  // Asked by hand: results are never thrown away. Staff delete the bracket if they mean to.
  if (options.force === true && existing
    && (await bracketHasProgress(read, existing.id, lobbyRows) || await bracketHasResults(read, existing.id))) {
    throw DomainError.conflict('The bracket already has results or scheduled matches');
  }

  if (force && existing) {
    await removeBracket(write, existing.id, lobbyRows, { matches: options.auto === true });
  }

  let bracket = existing && !force ? existing : null;
  if (!bracket) {
    bracket = await write.insertBracket({
      phase_id: firstRound.phase_id ?? null,
      division_id: firstRound.division_id ?? null,
      name: 'Main bracket',
      type: plan.bracket_type,
      state: { auto_generated: true, bracket_type: bracketType, signature },
    });
  }
  if (!bracket) throw new Error('Unable to create bracket');

  const ctx = await lobbyContext(read, write, editionId, bracket.id);
  const existingNodes = await read.listNodes([bracket.id]);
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
      const [created] = await write.insertNodes([{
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
      }]);
      if (created) keyToId.set(node.key, created.id);
    }
    createdNodes = keyToId.size;

    for (const node of plan.nodes) {
      const nodeId = keyToId.get(node.key);
      if (!nodeId) continue;
      await write.updateNode(nodeId, {
        next_node_id: node.next_key ? keyToId.get(node.next_key) ?? null : null,
        loser_next_node_id: node.loser_next_key ? keyToId.get(node.loser_next_key) ?? null : null,
      });
    }

    if (createLobbies) {
      const created = await read.listNodes([bracket.id]);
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
  store: CompetitionStore,
  bracketId: number,
  lobbyRows: ReadonlyArray<{ id: number; settings: unknown }>,
  options: { matches: boolean },
): Promise<void> {
  const nodeIds = (await store.listNodes([bracketId])).map((node) => node.id);
  const own = new Set(nodeIds);
  const stale = lobbyRows.filter((lobby) => {
    const nodeId = idOf(readLobbySettings(lobby.settings).bracket_node_id);
    return nodeId != null && own.has(nodeId);
  });
  await store.deleteLobbies(stale.map((lobby) => lobby.id));
  // Untouched auto matches would otherwise be left orphaned once their nodes are gone.
  if (options.matches) await store.deleteNodeMatches(nodeIds);
  await store.deleteBracket(bracketId);
}

/** A winner decided by hand between two teams; byes do not count. */
async function bracketHasResults(store: CompetitionStore, bracketId: number): Promise<boolean> {
  const nodes = await store.listNodes([bracketId]);
  return nodes.some((node) => {
    const state = asObject(node.state);
    return state.winner_team_id != null && state.home_team_id != null && state.away_team_id != null;
  });
}

/** True once anything on the bracket was played, scheduled or scored: it is no longer safe to re-seed. */
export async function bracketHasProgress(
  store: CompetitionStore,
  bracketId: number,
  lobbyRows: Array<Pick<LobbyRecord, 'settings' | 'status' | 'scheduledAt'>>,
): Promise<boolean> {
  const nodes = await store.listNodes([bracketId]);
  if (nodes.length === 0) return false;
  const ids = new Set(nodes.map((node) => node.id));
  const touched = lobbyRows.some((lobby) => {
    const nodeId = idOf(readLobbySettings(lobby.settings).bracket_node_id);
    return nodeId != null && ids.has(nodeId) && (lobby.status !== 'scheduled' || lobby.scheduledAt != null);
  });
  if (touched) return true;
  const played = await store.listNodeMatches([...ids]);
  return played.some((match) => match.status !== 'scheduled' || match.winner_team_id != null);
}

/**
 * Keeps every division's bracket in step with its rounds and teams. Safe to call
 * as often as needed: it only writes when the planned tree changed.
 */
export async function syncEditionBrackets(
  read: CompetitionStore,
  write: CompetitionStore,
  audit: AuditWriter,
  editionId: number,
): Promise<GenerateBracketResult[]> {
  const bracketRounds = (await read.listEditionRounds(editionId))
    .filter((round) => asObject(round.settings).enabled !== false)
    .filter(isBracketRound);
  if (bracketRounds.length === 0) return [];

  const divisionIds = [...new Set(
    bracketRounds.map((round) => round.division_id).filter((id): id is number => id != null),
  )];
  const results: GenerateBracketResult[] = [];
  if (divisionIds.length === 0) {
    results.push(await generateEditionBracket(write, audit, editionId, { auto: true }));
    return results;
  }
  for (const divisionId of divisionIds) {
    results.push(await generateEditionBracket(write, audit, editionId, { auto: true, divisionId }));
  }
  return results;
}