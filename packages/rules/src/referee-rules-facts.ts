import { asRecord } from '@osutourney/contracts/json';
import { resolveFmRules } from './fm-rules-inheritance.js';
import { type FmRules } from '@osutourney/contracts/fm-rules';
import { type DraftStep, type NodeDraft } from './node-draft.js';
import { readRosterRules, tierLimitsLabel, type TierBan } from './roster-rules.js';
import { secondBanSchema, type SecondBan } from '@osutourney/contracts/competition';
import { tierBanSchema } from '@osutourney/contracts/roster-rules';
import { readEditionSettings } from '@osutourney/contracts/stored-edition-settings';
import { readLobbySettings } from '@osutourney/contracts/lobby-settings';

export type DraftActionTimers = {
  /** Seconds for a protect step (`!mp timer`). */
  protectSec?: number;
  /** Seconds for a ban step. */
  banSec?: number;
  /** Seconds for a pick / play-ready step. */
  pickSec?: number;
  /** Roll-choice window (informational). */
  rollChoiceSec?: number;
  /** Shared draft-action fallback used by Bancho when per-step keys are absent. */
  draftActionSec?: number;
  joinSec?: number;
  warmupVoteSec?: number;
  warmupPickSec?: number;
  abortGraceSec?: number;
  timeoutSec?: number;
  lineupLockSec?: number;
  lateBanSec?: number;
  autoForfeitSec?: number;
};

export type RefereeRulesFacts = {
  format?: string;
  lineupMode?: string;
  bestOf?: number;
  firstTo?: number;
  playersPerSide?: number;
  teamSizeLabel: string;
  scoreModeLabel: string;
  teamModeLabel: string;
  /** Codes for `!mp set`; ScoreV2 and TeamVS when nothing is configured. */
  scoreModeCode: number;
  teamModeCode: number;
  winConditionLabel: string;
  bansPerTeam?: number;
  protectsPerTeam?: number;
  protectOrder?: string;
  /** Captains send their protects in private and they are shown together. */
  blindProtects?: boolean;
  /** Maps each team closes to the rival's players of a tier. */
  tierBan?: TierBan;
  secondBan?: SecondBan;
  /** Players of each tier on the field in every map ("≥1×T3"); empty without limits. */
  lineupTiers: string;
  banOrder?: string;
  rollOutcome?: string;
  firstPick?: string;
  doublePick?: boolean;
  doubleBan?: boolean;
  maxSameModPickStreak?: number;
  maxSameModBanStreak?: number;
  maxAbortsPerMap?: number;
  timeoutsPerTeam?: number;
  warmups?: boolean;
  optionalTb?: boolean;
  mpExtraSlots?: number;
  timers: DraftActionTimers;
  fmRules?: FmRules;
  fmSummary: string;
};

function positive(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined;
}

function nonNeg(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
}

function numFrom(raw: Record<string, unknown>, ...keys: string[]): number | undefined {
  for (const key of keys) {
    const n = positive(raw[key]);
    if (n != null) return n;
    const zero = nonNeg(raw[key]);
    if (zero === 0) return 0;
    const asStr = raw[key];
    if (typeof asStr === 'string' && asStr.trim()) {
      const parsed = Number(asStr);
      if (Number.isFinite(parsed) && parsed >= 0) return parsed;
    }
  }
  return undefined;
}

function strFrom(raw: Record<string, unknown>, ...keys: string[]): string | undefined {
  for (const key of keys) {
    const value = raw[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return undefined;
}

function boolFrom(raw: Record<string, unknown>, ...keys: string[]): boolean | undefined {
  for (const key of keys) {
    const value = raw[key];
    if (typeof value === 'boolean') return value;
  }
  return undefined;
}

function mergeTimers(...sources: unknown[]): DraftActionTimers {
  const out: DraftActionTimers = {};
  for (const source of sources) {
    const raw = asRecord(source) ?? {};
    out.protectSec =
      numFrom(raw, 'protectSec', 'protect_sec', 'protectTimerSec') ?? out.protectSec;
    out.banSec = numFrom(raw, 'banSec', 'ban_sec', 'banTimerSec') ?? out.banSec;
    out.pickSec = numFrom(raw, 'pickSec', 'pick_sec', 'pickTimerSec') ?? out.pickSec;
    out.rollChoiceSec =
      numFrom(raw, 'rollChoiceSec', 'roll_choice_sec') ?? out.rollChoiceSec;
    out.draftActionSec =
      numFrom(raw, 'draftActionSec', 'draft_action_sec') ?? out.draftActionSec;
    out.joinSec = numFrom(raw, 'joinSec', 'join_sec') ?? out.joinSec;
    out.warmupVoteSec = numFrom(raw, 'warmupVoteSec', 'warmup_vote_sec') ?? out.warmupVoteSec;
    out.warmupPickSec = numFrom(raw, 'warmupPickSec', 'warmup_pick_sec') ?? out.warmupPickSec;
    out.abortGraceSec = numFrom(raw, 'abortGraceSec', 'abort_grace_sec') ?? out.abortGraceSec;
    out.timeoutSec = numFrom(raw, 'timeoutSec', 'timeout_sec') ?? out.timeoutSec;
    out.lineupLockSec = numFrom(raw, 'lineupLockSec', 'lineup_lock_sec') ?? out.lineupLockSec;
    out.lateBanSec = numFrom(raw, 'lateBanSec', 'late_ban_sec') ?? out.lateBanSec;
    out.autoForfeitSec = numFrom(raw, 'autoForfeitSec', 'auto_forfeit_sec') ?? out.autoForfeitSec;
  }
  // Bancho uses a single draftActionSec for protect/ban/pick when specifics are missing.
  const fallback = out.draftActionSec;
  if (fallback != null) {
    out.protectSec ??= fallback;
    out.banSec ??= fallback;
    out.pickSec ??= fallback;
  }
  return out;
}

const SCORE_MODES = ['Score', 'Accuracy', 'Combo', 'ScoreV2'];

const TEAM_MODES = ['HeadToHead', 'TagCoop', 'TeamVS', 'TagTeamVS'];

function modeCode(modes: string[], label: string, fallback: number): number {
  const code = modes.indexOf(label);
  return code === -1 ? fallback : code;
}

function scoreModeLabel(value: unknown): string {
  if (value == null || value === '') return '—';
  if (typeof value === 'number') {
    return SCORE_MODES[value] ?? String(value);
  }
  const raw = String(value);
  const lower = raw.toLowerCase();
  if (lower === '0' || lower === 'score') return 'Score';
  if (lower === '1' || lower === 'accuracy') return 'Accuracy';
  if (lower === '2' || lower === 'combo') return 'Combo';
  if (lower === '3' || lower === 'scorev2' || lower === 'score_v2') return 'ScoreV2';
  return raw;
}

function teamModeLabel(value: unknown): string {
  if (value == null || value === '') return '—';
  if (typeof value === 'number') {
    return TEAM_MODES[value] ?? String(value);
  }
  const raw = String(value);
  const lower = raw.toLowerCase().replace(/[_\s]/g, '');
  if (lower === '0' || lower === 'headtohead' || lower === 'h2h') return 'HeadToHead';
  if (lower === '1' || lower === 'tagcoop') return 'TagCoop';
  if (lower === '2' || lower === 'teamvs' || lower === 'team') return 'TeamVS';
  if (lower === '3' || lower === 'tagteamvs') return 'TagTeamVS';
  return raw;
}

/** "≥3 mods [HDHR=2]": the mods the players have to add up to. */
export function fmMinModsLabel(rules: Pick<FmRules, 'minMods' | 'modWeights'>): string {
  const weights = Object.entries(rules.modWeights ?? {}).map(([combo, weight]) => `${combo}=${weight}`).join(', ');
  return `≥${rules.minMods ?? 0} mods${weights ? ` [${weights}]` : ''}`;
}

function summarizeFm(rules: FmRules | undefined): string {
  if (!rules || (rules.requiredGroups.length === 0 && !rules.minMods)) return '—';
  const parts = rules.requiredGroups.map((group) => {
    const combos = group.anyOf.map((mods) => (mods.length ? mods.join('+') : 'NM')).join('|');
    return `${group.count}×[${combos}]`;
  });
  if (rules.minMods) parts.unshift(fmMinModsLabel(rules));
  return `${parts.join('; ')} (${rules.scope})`;
}

/**
 * Resolves the facts the referee needs mid-match without opening Settings.
 * Prefer draft rules when a draft is active; otherwise round/edition cascade.
 */
/** Absent, not `undefined`, without a second ban phase. */
function secondBanFact(value: unknown): { secondBan?: SecondBan } {
  const parsed = secondBanSchema.safeParse(value);
  return parsed.success ? { secondBan: parsed.data } : {};
}

export function refereeRulesFacts(input: {
  draft?: NodeDraft | null;
  lobbySettings?: unknown;
  roundSettings?: unknown;
  editionSettings?: unknown;
  mappoolRules?: unknown;
}): RefereeRulesFacts {
  const edition = readEditionSettings(input.editionSettings);
  const matchRules = asRecord(edition.match_rules ?? edition.matchRules) ?? {};
  const round = asRecord(input.roundSettings) ?? {};
  const lobby = readLobbySettings(input.lobbySettings);
  const draftRules = input.draft?.rules ?? {};
  const roundDraft = asRecord(round.draft) ?? {};
  const editionDraft = asRecord(matchRules.draft) ?? {};

  const playersPerSide =
    numFrom(lobby, 'players_per_side', 'playersPerSide') ??
    numFrom(round, 'playersPerSide', 'players_per_side') ??
    numFrom(matchRules, 'playersPerSide', 'players_per_side') ??
    numFrom(edition, 'playersPerSide', 'players_per_side', 'teamSize', 'team_size');

  const bestOf =
    positive(draftRules.bestOf) ??
    numFrom(roundDraft, 'bestOf') ??
    numFrom(editionDraft, 'bestOf');
  const firstTo =
    positive(draftRules.firstTo) ??
    numFrom(roundDraft, 'firstTo') ??
    numFrom(editionDraft, 'firstTo');

  const bansPerTeam =
    positive(draftRules.bansPerTeam) ??
    numFrom(roundDraft, 'bansPerTeam') ??
    numFrom(editionDraft, 'bansPerTeam');
  const protectsPerTeam =
    positive(draftRules.protectsPerTeam) ??
    numFrom(roundDraft, 'protectsPerTeam') ??
    numFrom(editionDraft, 'protectsPerTeam');

  const mp = {
    ...asRecord(matchRules.mp),
    ...asRecord(round.mp),
    ...asRecord(lobby.mp),
  };
  const scoreMode =
    lobby.scoreMode ??
    lobby.score_mode ??
    mp.scoreMode ??
    mp.score_mode ??
    mp.winCondition ??
    mp.win_condition ??
    matchRules.scoringMode;
  const teamMode = lobby.teamMode ?? lobby.team_mode ?? mp.teamMode ?? mp.team_mode;
  const winCondition =
    mp.winCondition ?? mp.win_condition ?? scoreMode;

  const timers = mergeTimers(
    matchRules.timers,
    edition.timers,
    round.timers,
    lobby.timers,
  );

  const fm = resolveFmRules({
    editionSettings: edition,
    mappoolRules: input.mappoolRules,
  });

  const size = playersPerSide != null ? `${playersPerSide}v${playersPerSide}` : '—';

  const format =
    strFrom(round, 'format') ??
    strFrom(matchRules, 'format') ??
    strFrom(lobby, 'format');
  const hasDraftPhases = format !== 'qualifier' && format !== 'play_all';

  const protectOrderRaw =
    strFrom(draftRules as Record<string, unknown>, 'protectOrder') ??
    strFrom(roundDraft, 'protectOrder') ??
    strFrom(editionDraft, 'protectOrder');
  const banOrderRaw =
    strFrom(draftRules as Record<string, unknown>, 'banOrder') ??
    strFrom(roundDraft, 'banOrder') ??
    strFrom(editionDraft, 'banOrder');
  const rollOutcome =
    strFrom(round, 'rollOutcome') ??
    strFrom(matchRules, 'rollOutcome') ??
    strFrom(roundDraft, 'rollOutcome') ??
    strFrom(editionDraft, 'rollOutcome');
  const firstPickRaw =
    strFrom(draftRules as Record<string, unknown>, 'firstPick') ??
    strFrom(roundDraft, 'firstPick') ??
    strFrom(editionDraft, 'firstPick');

  // Match engine defaults so referees always see the live order (not blank).
  const protectOrder =
    protectOrderRaw ??
    (hasDraftPhases && (protectsPerTeam ?? 0) > 0 ? 'abab' : undefined);
  const banOrder =
    banOrderRaw ?? (hasDraftPhases && (bansPerTeam ?? 0) > 0 ? 'abab' : undefined);
  const firstPick = firstPickRaw ?? (hasDraftPhases ? 'roll' : undefined);

  const tierBan = tierBanSchema.safeParse(roundDraft.tierBan !== undefined ? roundDraft.tierBan : editionDraft.tierBan);

  return {
    format,
    lineupMode:
      strFrom(round, 'lineupMode', 'lineup_mode') ??
      strFrom(matchRules, 'lineupMode', 'lineup_mode'),
    bestOf,
    firstTo,
    playersPerSide,
    teamSizeLabel: size,
    scoreModeLabel: scoreModeLabel(scoreMode),
    teamModeLabel: teamModeLabel(teamMode),
    scoreModeCode: modeCode(SCORE_MODES, scoreModeLabel(scoreMode), 3),
    teamModeCode: modeCode(TEAM_MODES, teamModeLabel(teamMode), 2),
    winConditionLabel: scoreModeLabel(winCondition),
    bansPerTeam,
    protectsPerTeam,
    protectOrder,
    blindProtects: boolFrom(roundDraft, 'blindProtects') ?? boolFrom(editionDraft, 'blindProtects'),
    tierBan: tierBan.success ? tierBan.data : undefined,
    ...secondBanFact(roundDraft.secondBan !== undefined ? roundDraft.secondBan : editionDraft.secondBan),
    lineupTiers: tierLimitsLabel(readRosterRules(input.editionSettings), 'perMap'),
    banOrder,
    rollOutcome,
    firstPick,
    doublePick:
      draftRules.doublePick ??
      (roundDraft.doublePick as boolean | undefined) ??
      (editionDraft.doublePick as boolean | undefined),
    doubleBan:
      draftRules.doubleBan ??
      (roundDraft.doubleBan as boolean | undefined) ??
      (editionDraft.doubleBan as boolean | undefined),
    maxSameModPickStreak:
      positive(draftRules.maxSameModPickStreak) ??
      numFrom(roundDraft, 'maxSameModPickStreak') ??
      numFrom(editionDraft, 'maxSameModPickStreak'),
    maxSameModBanStreak:
      positive(draftRules.maxSameModBanStreak) ??
      numFrom(roundDraft, 'maxSameModBanStreak') ??
      numFrom(editionDraft, 'maxSameModBanStreak'),
    maxAbortsPerMap:
      numFrom(round, 'maxAbortsPerMap', 'max_aborts_per_map') ??
      numFrom(matchRules, 'maxAbortsPerMap', 'max_aborts_per_map'),
    timeoutsPerTeam:
      numFrom(round, 'timeoutsPerTeam', 'timeouts_per_team') ??
      numFrom(matchRules, 'timeoutsPerTeam', 'timeouts_per_team'),
    warmups:
      boolFrom(round, 'warmups') ??
      boolFrom(matchRules, 'warmups') ??
      boolFrom(lobby, 'warmups'),
    optionalTb:
      boolFrom(round, 'optionalTb', 'optional_tb') ??
      boolFrom(matchRules, 'optionalTb', 'optional_tb') ??
      (typeof draftRules.tiebreaker === 'boolean' ? draftRules.tiebreaker : undefined),
    mpExtraSlots: numFrom(mp, 'extraSlots', 'extra_slots'),
    timers,
    fmRules: fm.rules,
    fmSummary: summarizeFm(fm.rules),
  };
}

/** Seconds for `!mp timer` given the active draft step type. */
export function timerSecondsForDraftStep(
  stepType: DraftStep['type'] | null | undefined,
  timers: DraftActionTimers,
  fallback = 90,
): number {
  if (stepType === 'protect') return timers.protectSec ?? timers.draftActionSec ?? fallback;
  if (stepType === 'ban') return timers.banSec ?? timers.draftActionSec ?? fallback;
  if (stepType === 'pick' || stepType === 'play' || stepType === 'tiebreaker') {
    return timers.pickSec ?? timers.draftActionSec ?? fallback;
  }
  return timers.draftActionSec ?? fallback;
}

/** Display label for BO / FT (e.g. `BO5` or `FT3`). */
export function formatBestOfLabel(facts: Pick<RefereeRulesFacts, 'bestOf' | 'firstTo'>): string {
  if (facts.bestOf != null) return `BO${facts.bestOf}`;
  if (facts.firstTo != null) return `FT${facts.firstTo}`;
  return '—';
}

/**
 * Effective series length for display (bracket / round / match chips).
 * Prefer an explicit match column, then draft → round → edition cascade.
 */
export function resolveBestOf(input: {
  matchBestOf?: unknown;
  draft?: NodeDraft | null;
  roundSettings?: unknown;
  editionSettings?: unknown;
  lobbySettings?: unknown;
}): number | null {
  const fromMatch = positive(input.matchBestOf);
  if (fromMatch != null) return fromMatch;
  return (
    refereeRulesFacts({
      draft: input.draft,
      roundSettings: input.roundSettings,
      editionSettings: input.editionSettings,
      lobbySettings: input.lobbySettings,
    }).bestOf ?? null
  );
}

/** `BO5`-style label from round + edition settings (no active draft required). */
export function formatBestOfForRound(
  roundSettings: unknown,
  editionSettings?: unknown,
): string {
  return formatBestOfLabel(
    refereeRulesFacts({ roundSettings, editionSettings }),
  );
}
