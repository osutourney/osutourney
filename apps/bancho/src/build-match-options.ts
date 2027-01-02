import { listUsers } from '@osutourney/identity';
import { readTournament } from '@osutourney/tournament';
import {
  classicDraftPreset,
  matchRulesSchema,
  type CreateMatchRefereeOptions,
  type MatchRules,
  type PlayerRef,
  type TeamRef,
} from '@osutourney/autoreferee';
import { gamemodeIndex } from '@osutourney/rules/beatmap-stats';
import {
  draftOrderSchema,
  editionMatchRulesSchema,
  roundDraftSettingsSchema,
  rollOutcomeSchema,
  roundMatchSettingsSchema,
  secondBanSchema,
  type DraftOrder,
  type EditionMatchRules,
  type RoundDraftSettings,
  type RoundMatchSettings,
} from '@osutourney/contracts/competition';
import { resolveFmRules } from '@osutourney/rules/fm-rules-inheritance';
import { banchoMpWinCondition, modMultipliersSchema } from '@osutourney/rules/mod-score';
import { computeQualifierTopN, type GroupBypassLike } from '@osutourney/rules/qualifier-advancement';
import { formatBanchoLobbyName } from '@osutourney/rules/referee-helpers';
import { readRosterRules, type RosterRules } from '@osutourney/rules/roster-rules';
import type { Database } from '@osutourney/database';
import {
  listBracketNodesByIds,
  listRoundsByIds,
  readDraftFromResult,
  type CompetitionRepository,
} from '@osutourney/competition';
import { readEditionWithTournament } from '@osutourney/edition';
import { listPoolBeatmaps, readMappool } from '@osutourney/mappool';
import { listTeamPlayers, readTeam } from '@osutourney/roster';
import { listLobbyReferees, lobbyStreamerOsuIds } from './lobby-referees.js';
import { readDivision } from '@osutourney/tournament';
import { readLobbySettings, type LobbySettings } from '@osutourney/contracts/lobby-settings';
import { readEditionSettings } from '@osutourney/contracts/stored-edition-settings';

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? value as Record<string, unknown> : {};
}

async function loadTeamRef(
  db: Database,
  teamId: number | undefined,
): Promise<TeamRef | undefined> {
  if (!teamId) return undefined;
  const team = await readTeam(db, teamId);
  if (!team) return undefined;

  const rows = team.edition_id == null ? [] : await listTeamPlayers(db, teamId, team.edition_id, listUsers);

  const captainUserId = team.captain_id;
  const roster: PlayerRef[] = rows
    .filter((row) => typeof row.osuId === 'string' && row.osuId.trim())
    .map((row) => ({
      osuId: String(row.osuId),
      username: row.username ?? undefined,
      isCaptain: Boolean(captainUserId && row.userId === captainUserId),
      tier: row.tier ?? undefined,
    }));

  return {
    name: team.name,
    seed: team.seed ?? undefined,
    players: roster,
  };
}

/** Configured number, keeping an explicit 0 (`|| fallback` would turn "no timeouts" into one). */
function numberOrUndefined(value: unknown): number | undefined {
  return typeof value === 'number' ? value : undefined;
}

function objectOrUndefined(value: unknown): object | undefined {
  return value && typeof value === 'object' ? value : undefined;
}

function numberOr(value: unknown, fallback: number): number {
  if (value == null || value === '') return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

/** First valid order among the match draft, the round and the edition defaults. */
function draftOrder(...values: unknown[]): DraftOrder | undefined {
  for (const value of values) {
    const parsed = draftOrderSchema.safeParse(value);
    if (parsed.success) return parsed.data;
  }
  return undefined;
}

/** First of the match draft, round and edition that says something; `null` turns it off. */
function pickSecondBan(...values: unknown[]) {
  const stated = values.find((value) => value !== undefined);
  return secondBanSchema.safeParse(stated).data;
}

function mergeRules(input: {
  editionRules?: EditionMatchRules;
  roundSettings?: RoundMatchSettings;
  roundDraft?: RoundDraftSettings;
  draftRules?: Record<string, unknown>;
  lobbySettings?: LobbySettings;
  /** Column `editions.win_condition` (`score` / `score_v2` / …) used when MP has no override. */
  editionWinCondition?: string;
  /** Column `editions.team_size` — edition default for lobby cupo when match_rules omit it. */
  editionTeamSize?: number;
  /** `settings.rosterRules`: who may be on the field in each map. */
  rosterRules?: RosterRules | null;
}): MatchRules {
  const edition = input.editionRules;
  const roundSettings = input.roundSettings;
  const round = input.roundDraft ?? roundSettings?.draft ?? edition?.draft;
  const draft = input.draftRules ?? {};
  const lobby: LobbySettings = input.lobbySettings ?? {};

  const firstTo = Number(draft.firstTo ?? round?.firstTo ?? 3) || 3;
  const bestOf = Number(draft.bestOf ?? round?.bestOf ?? firstTo * 2 - 1) || firstTo * 2 - 1;
  const protectsPerTeam = Number(
    draft.protectsPerTeam ?? round?.protectsPerTeam ?? 1,
  );
  const bansPerTeam = Number(draft.bansPerTeam ?? round?.bansPerTeam ?? 2);
  const teamSize = Number(input.editionTeamSize);
  const playersPerSide = Number(
    draft.playersPerSide
      ?? lobby.players_per_side
      ?? roundSettings?.playersPerSide
      ?? edition?.playersPerSide
      ?? (Number.isFinite(teamSize) && teamSize > 0 ? teamSize : undefined)
      ?? 1,
  ) || 1;
  const lineupMode = (
    draft.lineupMode
      ?? lobby.lineup_mode
      ?? roundSettings?.lineupMode
      ?? edition?.lineupMode
      ?? 'strict'
  ) === 'flexible' ? 'flexible' as const : 'strict' as const;

  const classic = classicDraftPreset({
    protectsPerTeam,
    bansPerTeam,
    firstTo,
    bestOf,
    protectOrder: draftOrder(draft.protectOrder, round?.protectOrder, edition?.draft?.protectOrder),
    banOrder: draftOrder(draft.banOrder, round?.banOrder, edition?.draft?.banOrder),
    blindProtects: round?.blindProtects ?? edition?.draft?.blindProtects,
    tierBan: round?.tierBan !== undefined ? round.tierBan : edition?.draft?.tierBan,
    secondBan: pickSecondBan(draft.secondBan, round?.secondBan, edition?.draft?.secondBan),
  });

  const customScript = round?.preset === 'custom' && Array.isArray(round.draftScript)
    ? round.draftScript as MatchRules['draftScript']
    : classic.draftScript;

  const timersRaw = {
    ...(edition?.timers ?? {}),
    ...(roundSettings?.timers ?? {}),
  };
  const timers = {
    joinSec: Number(timersRaw.join_sec ?? timersRaw.joinSec ?? 600) || 600,
    warmupVoteSec: Number(timersRaw.warmup_vote_sec ?? timersRaw.warmupVoteSec ?? 180) || 180,
    warmupPickSec: Number(timersRaw.warmup_pick_sec ?? timersRaw.warmupPickSec ?? 120) || 120,
    downloadReadySec: Number(timersRaw.download_ready_sec ?? timersRaw.downloadReadySec ?? 120) || 120,
    downloadGraceSec: Number(timersRaw.download_grace_sec ?? timersRaw.downloadGraceSec ?? 120) || 120,
    draftActionSec: Number(timersRaw.draft_action_sec ?? timersRaw.draftActionSec ?? 120) || 120,
    rollChoiceSec: Number(timersRaw.roll_choice_sec ?? timersRaw.rollChoiceSec ?? 120) || 120,
    abortGraceSec: numberOr(timersRaw.abort_grace_sec ?? timersRaw.abortGraceSec, 30),
    playerLagAbortSec: numberOr(timersRaw.player_lag_abort_sec ?? timersRaw.playerLagAbortSec, 120),
    abortReadySec: Number(timersRaw.abort_ready_sec ?? timersRaw.abortReadySec ?? 90) || 90,
    qualCloseSec: numberOr(
      timersRaw.qual_close_sec
        ?? timersRaw.qualCloseSec
        ?? roundSettings?.qualCloseSec
        ?? edition?.qualCloseSec,
      60,
    ),
    timeoutSec: Number(timersRaw.timeout_sec ?? timersRaw.timeoutSec ?? 120) || 120,
  };

  const mpRaw = {
    ...asRecord(edition?.mp),
    ...asRecord(roundSettings?.mp),
  };
  const modMultipliers = objectOrUndefined(roundSettings?.modMultipliers)
    ?? objectOrUndefined(edition?.modMultipliers);
  const format = roundSettings?.format ?? edition?.format ?? 'team_match';
  const defaultTeamMode = format === 'qualifier' || format === 'play_all' ? 'HeadToHead' : 'TeamVS';
  return matchRulesSchema.parse({
    format,
    playersPerSide,
    lineupMode,
    firstTo,
    bestOf,
    protectsPerTeam,
    bansPerTeam,
    maxAbortsPerMap: numberOr(
      lobby.max_aborts_per_map
        ?? lobby.maxAbortsPerMap
        ?? roundSettings?.maxAbortsPerMap
        ?? edition?.maxAbortsPerMap,
      2,
    ),
    // The engine accepts up to 5.
    timeoutsPerTeam: Math.min(5, numberOr(
      lobby.timeouts_per_team
        ?? lobby.timeoutsPerTeam
        ?? asRecord(roundSettings).timeoutsPerTeam
        ?? edition?.timeoutsPerTeam,
      1,
    )),
    qualPoolRuns: Number(
      lobby.qual_pool_runs
        ?? lobby.qualPoolRuns
        ?? roundSettings?.qualPoolRuns
        ?? edition?.qualPoolRuns
        ?? 1,
    ) || 1,
    modMultipliers,
    draftScript: customScript,
    timers,
    mp: {
      extraSlots: numberOr(mpRaw.extraSlots ?? mpRaw.extra_slots, 2),
      teamMode: String(mpRaw.teamMode ?? mpRaw.team_mode ?? defaultTeamMode),
      winCondition: String(
        mpRaw.winCondition
          ?? mpRaw.win_condition
          ?? (input.editionWinCondition
            ? banchoMpWinCondition(input.editionWinCondition)
            : undefined)
          ?? 'Score',
      ),
    },
    optionalTb: roundSettings?.optionalTb ?? edition?.optionalTb ?? true,
    warmups: roundSettings?.warmups ?? edition?.warmups ?? true,
    rollOutcome: rollOutcomeSchema.catch('winner_chooses').parse(
      asRecord(roundSettings).rollOutcome ?? asRecord(edition).rollOutcome,
    ),
    lineupTiers: (input.rosterRules?.tiers ?? [])
      .filter((tier) => tier.perMap.min > 0 || tier.perMap.max != null)
      .map((tier) => ({ name: tier.name, ...tier.perMap })),
    maxSameModPickStreak: Number(
      draft.maxSameModPickStreak ?? asRecord(round).maxSameModPickStreak ?? 0,
    ) || undefined,
    maxSameModBanStreak: Number(
      draft.maxSameModBanStreak ?? asRecord(round).maxSameModBanStreak ?? 0,
    ) || undefined,
  });
}

export async function buildMatchRefereeOptions(input: {
  db: Database;
  repo: CompetitionRepository;
  lobbyId: number;
  payload?: Record<string, unknown>;
}): Promise<CreateMatchRefereeOptions> {
  const lobby = await input.repo.getLobby(input.lobbyId);
  if (!lobby?.id) throw new Error('Lobby not found');

  const editionId = typeof lobby.edition_id === 'number' ? lobby.edition_id : undefined;
  const editionRow = editionId ? await readEditionWithTournament(input.db, editionId, readTournament) : undefined;

  const editionShort = editionRow
    ? String((editionRow.edition as { shortName?: string | null }).shortName ?? '').trim()
    : '';
  const shortName = editionShort
    || editionRow?.tournamentShortName?.trim()
    || 'OT';

  const roundId = typeof lobby.round_id === 'number' ? lobby.round_id : undefined;
  const [round] = roundId ? await listRoundsByIds(input.db, [roundId]) : [];

  const editionSettings = readEditionSettings(editionRow?.edition.settings);
  const editionRulesParsed = editionMatchRulesSchema.safeParse(editionSettings.match_rules ?? {});
  const editionRules = editionRulesParsed.success ? editionRulesParsed.data : undefined;

  const roundSettingsRaw = asRecord(round?.settings);
  const roundSettingsParsed = roundMatchSettingsSchema.safeParse(roundSettingsRaw);
  const roundMatchSettings = roundSettingsParsed.success ? roundSettingsParsed.data : undefined;
  const roundDraftParsed = roundDraftSettingsSchema.safeParse(
    roundMatchSettings?.draft ?? roundSettingsRaw.draft ?? undefined,
  );
  const roundDraft = roundDraftParsed.success ? roundDraftParsed.data : undefined;

  // "How many advance" is derived from the division structure, never from a stored/manual value.
  const divisionId = typeof round?.division_id === 'number' ? round.division_id : undefined;
  const division = divisionId ? await readDivision(input.db, divisionId) : undefined;
  const divisionSettings = asRecord(division?.settings);
  const qualifierTopN = computeQualifierTopN({
    enabledCodes: Array.isArray(divisionSettings.enabledRoundCodes)
      ? divisionSettings.enabledRoundCodes.map(String)
      : [],
    groupTeams: typeof divisionSettings.groupTeams === 'number' ? divisionSettings.groupTeams : null,
    capacity: division?.capacity,
    groupBypass: asRecord(editionSettings.structure).groupBypass as GroupBypassLike | undefined,
  });
  const advancementSnapshot: Record<string, unknown> = {
    ...(editionRules?.advancement ?? {}),
    type: 'top_n',
  };
  delete advancementSnapshot.topN;
  if (qualifierTopN) advancementSnapshot.topN = qualifierTopN.topN;

  const match = await input.repo.getMatchByLobby(input.lobbyId);
  const draft = readDraftFromResult(match?.result);
  const lobbySettings = readLobbySettings(lobby.settings);

  // The bracket node owns the round, so its mappool wins over a stale lobby round.
  const nodeId = typeof match?.bracket_node_id === 'number' ? match.bracket_node_id : undefined;
  const [node] = nodeId ? await listBracketNodesByIds(input.db, [nodeId]) : [];
  const nodeRoundId = typeof node?.round_id === 'number' ? node.round_id : undefined;
  const nodeRound = nodeRoundId ? await listRoundsByIds(input.db, [nodeRoundId]) : [];
  const nodeRoundSettings = asRecord(nodeRound[0]?.settings);
  const nodeMappoolId = typeof nodeRoundSettings.mappool_id === 'number'
    ? nodeRoundSettings.mappool_id
    : undefined;
  const lobbySettingMappoolId = typeof lobbySettings.mappool_id === 'number'
    ? lobbySettings.mappool_id
    : undefined;

  const redTeamId = numberOrUndefined(lobbySettings.red_team_id) ?? numberOrUndefined(match?.home_team_id);
  const blueTeamId = numberOrUndefined(lobbySettings.blue_team_id) ?? numberOrUndefined(match?.away_team_id);

  const [red, blue] = await Promise.all([
    loadTeamRef(input.db, redTeamId),
    loadTeamRef(input.db, blueTeamId),
  ]);

  const mappoolId = numberOrUndefined(input.payload?.mappool_id)
    ?? numberOrUndefined(draft?.mappool_id)
    ?? (nodeMappoolId || numberOrUndefined(roundMatchSettings?.mappool_id))
    ?? lobbySettingMappoolId;

  const mappoolRow = mappoolId ? await readMappool(input.db, mappoolId) : undefined;

  const slots = mappoolId
    ? (await listPoolBeatmaps(input.db, mappoolId))
      .map((row) => {
        const mods = Array.isArray(row.mods) ? row.mods.map(String) : [];
        const meta = asRecord(row.metadata);
        const freemod = meta.enableFreeMod === true
          || meta.freemod === true
          || mods.some((mod) => {
            const key = mod.replace(/^\+/, '').trim().toUpperCase();
            return key === 'FM' || key === 'FREEMOD';
          })
          || row.slot.toUpperCase().startsWith('FM');
        // Edition > mappool > beatmap: the most specific level that defines rules wins.
        const { rules: fmRules } = resolveFmRules({
          beatmapMetadata: meta,
          mappoolRules: mappoolRow?.rules,
          editionSettings,
        });
        const rankingRaw = String(meta.rankingMetric ?? meta.ranking_metric ?? '').toLowerCase();
        const rankingMetric = (
          rankingRaw === 'score'
          || rankingRaw === 'accuracy'
          || rankingRaw === 'combo'
          || rankingRaw === 'score_v2'
        ) ? rankingRaw as 'score' | 'accuracy' | 'combo' | 'score_v2' : undefined;
        return {
          slot: row.slot,
          beatmapId: String(row.osuBeatmapId),
          mode: gamemodeIndex(editionRow?.edition.gamemode),
          mods,
          freemod,
          fmRules,
          rankingMetric,
          modMultipliers: modMultipliersSchema.optional().catch(undefined).parse(meta.modMultipliers),
          // The tiebreaker can never be banned or protected, whatever the pool says.
          unbannable: row.unbannable || row.slot.toUpperCase().startsWith('TB'),
          unprotectable: row.unprotectable || row.slot.toUpperCase().startsWith('TB'),
          tiebreaker: row.slot.toUpperCase().startsWith('TB'),
        };
      })
    : [];

  const payloadRules = asRecord(input.payload?.rules);
  const draftRules = draft?.rules ? asRecord(draft.rules) : {};
  const editionEntity = editionRow?.edition as {
    winCondition?: string
    teamSize?: number | null
  } | undefined;
  const editionWinCondition = String(editionEntity?.winCondition ?? '');
  const editionTeamSize = Number(editionEntity?.teamSize);
  const rules = mergeRules({
    editionRules,
    roundSettings: roundMatchSettings,
    roundDraft,
    draftRules: { ...draftRules, ...payloadRules },
    lobbySettings,
    editionWinCondition,
    editionTeamSize: Number.isFinite(editionTeamSize) && editionTeamSize > 0
      ? editionTeamSize
      : undefined,
    rosterRules: readRosterRules(editionSettings),
  });

  const redName = red?.name ?? 'Red';
  const blueName = blue?.name ?? 'Blue';
  const lobbyName = typeof input.payload?.name === 'string' && input.payload.name.trim()
    ? String(input.payload.name)
    : formatBanchoLobbyName({ abbreviation: shortName, home: redName, away: blueName });

  const redCaptain = red?.players.find((p) => p.isCaptain)?.osuId;
  const blueCaptain = blue?.players.find((p) => p.isCaptain)?.osuId;

  // Mirror resolved rules onto lobby so import / standings share multipliers + advancement.
  if (editionRules || roundMatchSettings || qualifierTopN) {
    await input.repo.patchLobbySettings(input.lobbyId, {
      match_rules: {
        format: rules.format,
        modMultipliers: rules.modMultipliers,
        mapMultipliers: Object.fromEntries(
          slots.flatMap((slot) => (slot.modMultipliers ? [[slot.beatmapId, slot.modMultipliers]] : [])),
        ),
        qualPoolRuns: rules.qualPoolRuns,
        qualCloseSec: rules.timers.qualCloseSec,
        seedingMethod: roundMatchSettings?.seedingMethod,
        advancement: advancementSnapshot,
        streamers: editionRules?.streamers,
        mappool_id: mappoolId,
      },
      advancement: advancementSnapshot,
      modMultipliers: rules.modMultipliers,
      ...(mappoolId != null ? { mappool_id: mappoolId } : {}),
    });
  }

  const editionWc = editionWinCondition.toLowerCase();
  const rankingMetric = (
    editionWc === 'score'
    || editionWc === 'accuracy'
    || editionWc === 'combo'
    || editionWc === 'score_v2'
  ) ? editionWc as 'score' | 'accuracy' | 'combo' | 'score_v2' : undefined;

  const referees = editionId
    ? await listLobbyReferees(input.db, editionId, lobby.settings)
    : [];

  return {
    lobbyName,
    referees: referees.map(({ osuId, username }) => ({ osuId, username })),
    rules,
    rankingMetric,
    teams: { red, blue },
    captains: {
      redOsuId: redCaptain,
      blueOsuId: blueCaptain,
    },
    mappool: { slots },
    streamers: [...new Set([...(editionRules?.streamers ?? []), ...await lobbyStreamerOsuIds(input.db, lobby.settings)])],
  };
}
