import type { SecondBan } from '@osutourney/contracts/competition';
import { lobbyList, readLobbySettings } from '@osutourney/contracts/lobby-settings';

/**
 * Pure competition lobby & draft parsers shared across `apps/web` and `apps/referee`.
 */

export type NodeMode = 'sync' | 'async';

export type LobbyStaffRole = 'referee' | 'streamer' | 'caster';

export const LOBBY_STAFF_ROLES: LobbyStaffRole[] = ['referee', 'streamer', 'caster'];

export type DraftSide = 'red' | 'blue';

export type RollChoice =
  | 'first_pick'
  | 'second_pick'
  | 'first_protect_ban'
  | 'second_protect_ban';

export const ROLL_CHOICES: RollChoice[] = [
  'first_pick',
  'second_pick',
  'first_protect_ban',
  'second_protect_ban',
];

export type DraftStep = {
  index: number;
  type: 'ban' | 'protect' | 'pick' | 'play' | 'tiebreaker';
  side?: DraftSide;
  beatmap_id?: number;
  status: 'pending' | 'active' | 'done' | 'skipped';
  /** Ban of the second ban phase. */
  secondBan?: true;
};

export type DraftEntry = {
  side: DraftSide;
  slot?: string;
  beatmap_id?: number;
};

export type DraftScore = { red: number; blue: number };

/** Map winners recorded on the play steps. */
export function recordedScore(phases: ReadonlyArray<Pick<DraftStep, 'type' | 'side' | 'status'>>): DraftScore {
  const score = { red: 0, blue: 0 };
  for (const step of phases) {
    const play = step.type === 'play' || step.type === 'tiebreaker';
    if (play && step.status === 'done' && step.side) score[step.side] += 1;
  }
  return score;
}

/**
 * Score of a draft, always from the winners of its maps. `scoreAdjust` is what staff added or took
 * away by hand. Without it, stored points beyond the winners only stand for played maps that have no
 * winner recorded (drafts saved before winners were kept): never more than those maps.
 */
export function draftScore(draft: {
  phases: ReadonlyArray<Pick<DraftStep, 'type' | 'side' | 'status'>>;
  score: DraftScore;
  scoreAdjust?: DraftScore;
}): DraftScore {
  const won = recordedScore(draft.phases);
  const adjust = draft.scoreAdjust;
  if (adjust) {
    return { red: Math.max(0, won.red + adjust.red), blue: Math.max(0, won.blue + adjust.blue) };
  }
  const extra = {
    red: Math.max(0, draft.score.red - won.red),
    blue: Math.max(0, draft.score.blue - won.blue),
  };
  const unrecorded = draft.phases.filter(
    (step) => (step.type === 'play' || step.type === 'tiebreaker') && step.status === 'done' && !step.side,
  ).length;
  while (extra.red + extra.blue > unrecorded) extra[extra.red > extra.blue ? 'red' : 'blue'] -= 1;
  return { red: won.red + extra.red, blue: won.blue + extra.blue };
}

export type NodeDraft = {
  mode?: string;
  /** Numeric API id, or local mappool UUID string. */
  mappool_id?: number | string;
  rules: {
    bansPerTeam?: number;
    protectsPerTeam?: number;
    bestOf?: number;
    firstTo?: number;
    firstPick?: string;
    protectOrder?: string;
    banOrder?: string;
    doublePick?: boolean;
    doubleBan?: boolean;
    maxSameModPickStreak?: number;
    maxSameModBanStreak?: number;
    tiebreaker?: boolean;
    secondBan?: SecondBan;
  };
  phases: DraftStep[];
  protects: DraftEntry[];
  bans: DraftEntry[];
  picks: DraftEntry[];
  roll?: { red: number; blue: number; winner: DraftSide };
  rollTies?: number;
  choice?: RollChoice;
  locks?: { unbannable: string[]; unprotectable: string[]; tiebreaker?: string };
  score: { red: number; blue: number };
  scoreAdjust?: DraftScore;
  status: 'idle' | 'drafting' | 'playing' | 'finished';
};

export type SeriesMapView = {
  index: number;
  tiebreaker: boolean;
  side?: DraftSide;
  beatmap_id?: number;
  slot?: string;
  winner?: DraftSide;
  decided: boolean;
  countsForMatch: boolean;
};

export type SeriesResultView = {
  index: number;
  winner?: DraftSide;
  source?: 'auto' | 'manual';
  scores?: { red?: number; blue?: number };
};

export type SeriesDraftView = {
  draft: NodeDraft | null;
  results: SeriesResultView[];
  finalizedAt?: string;
  score: { red: number; blue: number };
  winner?: DraftSide;
  status: 'pending' | 'finished';
  maps: SeriesMapView[];
};

function asObj(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function asObjArray(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is Record<string, unknown> => Boolean(asObj(item)));
}

function lobbySettings(lobby: Record<string, unknown>) {
  return readLobbySettings(lobby.settings);
}

export function lobbyNodeId(lobby: Record<string, unknown>): string {
  const raw = lobbySettings(lobby).bracket_node_id;
  return raw == null ? '' : String(raw);
}

export function lobbyMode(lobby: Record<string, unknown>): NodeMode {
  const settings = lobbySettings(lobby);
  const raw = settings.mode ?? settings.lobby_mode;
  return raw === 'async' ? 'async' : 'sync';
}

export function lobbyPlayingSide(lobby: Record<string, unknown>): 'home' | 'away' | '' {
  const settings = lobbySettings(lobby);
  const raw = settings.playing_side ?? settings.playingSide;
  if (raw === 'home' || raw === 'blue') return 'home';
  if (raw === 'away' || raw === 'red') return 'away';
  return '';
}

export function lobbyStaffIds(lobby: Record<string, unknown>, role: LobbyStaffRole): string[] {
  const settings = lobbySettings(lobby);
  const list = lobbyList(lobby.settings, `${role}_ids`);
  const ids = Array.isArray(list) ? list.map((v) => String(v)) : [];
  const single = settings[`${role}_id`];
  if (single != null && !ids.includes(String(single))) ids.push(String(single));
  return ids;
}

export function nodeMode(state: Record<string, unknown> | undefined): NodeMode {
  const raw = state?.mode ?? state?.lobby_mode;
  return raw === 'async' ? 'async' : 'sync';
}

export function lobbiesForNode(lobbies: unknown, nodeId: string): Record<string, unknown>[] {
  return asObjArray(lobbies).filter((lobby) => lobbyNodeId(lobby) === nodeId);
}

function readLocks(value: unknown): NodeDraft['locks'] {
  const raw = asObj(value);
  if (!raw) return undefined;
  const list = (entry: unknown) => (Array.isArray(entry) ? entry.map(String) : []);
  return {
    unbannable: list(raw.unbannable),
    unprotectable: list(raw.unprotectable),
    tiebreaker: raw.tiebreaker == null ? undefined : String(raw.tiebreaker),
  };
}

export function readNodeDraft(data: unknown): NodeDraft | null {
  const raw = asObj(asObj(data)?.draft);
  if (!raw) return null;
  const rules = asObj(raw.rules) ?? {};
  const score = asObj(raw.score) ?? {};
  const phases = asObjArray(raw.phases) as unknown as DraftStep[];
  const scoreAdjust = asObj(raw.scoreAdjust) as DraftScore | undefined;
  return {
    mode: typeof raw.mode === 'string' ? raw.mode : undefined,
    mappool_id:
      typeof raw.mappool_id === 'number' || typeof raw.mappool_id === 'string'
        ? raw.mappool_id
        : undefined,
    rules: rules as NodeDraft['rules'],
    phases,
    protects: asObjArray(raw.protects) as unknown as DraftEntry[],
    bans: asObjArray(raw.bans) as unknown as DraftEntry[],
    picks: asObjArray(raw.picks) as unknown as DraftEntry[],
    roll: asObj(raw.roll) as NodeDraft['roll'],
    rollTies: typeof raw.rollTies === 'number' ? raw.rollTies : undefined,
    choice: typeof raw.choice === 'string' ? (raw.choice as RollChoice) : undefined,
    locks: readLocks(raw.locks),
    score: draftScore({ phases, score: { red: Number(score.red ?? 0), blue: Number(score.blue ?? 0) }, scoreAdjust }),
    scoreAdjust,
    status: (raw.status as NodeDraft['status']) ?? 'idle',
  };
}

export function activeDraftStep(draft: NodeDraft | null): DraftStep | undefined {
  return draft?.phases.find((step) => step.status === 'active');
}

export function parseOsuMatchId(input: string): string {
  const text = input.trim();
  if (!text) return '';
  const link = text.match(/(?:community\/matches|mp)\/(\d+)/i);
  if (link) return link[1]!;
  return /^\d+$/.test(text) ? text : '';
}

export function draftHasProgress(draft: NodeDraft | null): boolean {
  return Boolean(draft?.phases.some((step) => step.status === 'done'));
}

export function canChooseAfterRoll(draft: NodeDraft | null): boolean {
  return Boolean(draft?.roll) && !draftHasProgress(draft);
}

/**
 * Manual sheet flow: show first-pick vs first-ban choice when the roll winner
 * must choose (`winner_chooses`) and no choice is stored yet.
 */
export function needsRollChoice(
  draft: NodeDraft | null,
  rollOutcome?: string | null,
): boolean {
  if (!canChooseAfterRoll(draft)) return false;
  if (draft?.choice) return false;
  const outcome = (rollOutcome ?? 'winner_chooses').trim();
  return !outcome || outcome === 'winner_chooses' || outcome === 'higher_seed_chooses';
}

/** Maps edition/round `rollOutcome` to a forced `RollChoice` (null = winner chooses). */
export function forcedRollChoice(rollOutcome?: string | null): RollChoice | null {
  const outcome = (rollOutcome ?? '').trim();
  if (outcome === 'winner_first_pick') return 'first_pick';
  if (outcome === 'winner_first_ban' || outcome === 'winner_first_protect_ban') {
    return 'first_protect_ban';
  }
  return null;
}

/**
 * Beatmap ids that must not appear as selectable for the active protect/ban/pick.
 * Matches domain `assertMapAllowed`: protects stay pickable; doublePick/doubleBan
 * keep prior bans/picks of the same map available.
 */
export function usedBeatmapIdsForDraftStep(
  draft: Pick<NodeDraft, 'protects' | 'bans' | 'picks' | 'rules'>,
  stepType: 'protect' | 'ban' | 'pick',
): number[] {
  const ids = (list: DraftEntry[]) =>
    list.map((entry) => entry.beatmap_id).filter((id): id is number => id != null);
  if (stepType === 'protect') {
    return [...ids(draft.protects), ...ids(draft.bans), ...ids(draft.picks)];
  }
  if (stepType === 'ban') {
    const used = [...ids(draft.protects), ...ids(draft.picks)];
    if (!draft.rules.doubleBan) used.push(...ids(draft.bans));
    return used;
  }
  const used = [...ids(draft.bans)];
  if (!draft.rules.doublePick) used.push(...ids(draft.picks));
  return used;
}

export function readSeriesDraft(data: unknown): SeriesDraftView {
  const root = asObj(data) ?? {};
  const series = asObj(root.series);
  const state = asObj(root.state);
  const score = asObj(state?.score) ?? {};
  return {
    draft: series ? readNodeDraft({ draft: series.draft }) : null,
    results: asObjArray(series?.results) as unknown as SeriesResultView[],
    finalizedAt: typeof series?.finalizedAt === 'string' ? series.finalizedAt : undefined,
    score: { red: Number(score.red ?? 0), blue: Number(score.blue ?? 0) },
    winner: state?.winner === 'red' || state?.winner === 'blue' ? state.winner : undefined,
    status: state?.status === 'finished' ? 'finished' : 'pending',
    maps: asObjArray(state?.maps) as unknown as SeriesMapView[],
  };
}

export function isMapLocked(
  draft: NodeDraft,
  osuBeatmapId: number,
  stepType: DraftStep['type'] | undefined,
): boolean {
  const id = String(osuBeatmapId);
  const locks = draft.locks;
  if (!locks) return false;
  if (locks.tiebreaker === id) return true;
  if (stepType === 'ban') return locks.unbannable.includes(id);
  if (stepType === 'protect') return locks.unprotectable.includes(id);
  return false;
}
