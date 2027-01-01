/** Maps stored tournament data onto the streaming client's file. Pure. */
import type { StreamingExport, StreamingSetup } from '@osutourney/contracts/streaming-export';
import { expandSideOrder, type DraftPhaseOrder } from '@osutourney/rules/draft-phase-order';
import {
  DEFAULT_MOD_MULTIPLIERS, modCombination, normalizeModsFromUnknown, storedAccuracyPercent,
} from '@osutourney/rules/mod-score';

type Side = 'left' | 'right';
type Stage = StreamingExport['config']['stages'][number];
type SideTeam = NonNullable<StreamingExport['match']['playedMaps'][number]['winner']>;

export type ExportTeam = { id: number; name: string; logoUrl: string | null; roster: number[] };
export type ExportMap = { osuBeatmapId: number; slot: string; metadata: unknown };
export type ExportStage = {
  roundId: number;
  name: string;
  code: string | null;
  /** Round settings over the edition's `match_rules`. */
  roundSettings: unknown;
  editionRules: unknown;
  pool: { id: number; name: string; maps: ExportMap[] };
};
export type ExportScoreRow = {
  index: number;
  teamId: number | null;
  score: number;
  won: boolean;
  details: unknown;
  players: Array<{
    osuId: number;
    username: string;
    score: number;
    accuracy: number | null;
    combo: number | null;
    statistics: unknown;
  }>;
};

export type StreamingSetupInput = {
  tournament: { name: string; acronym: string };
  teams: ExportTeam[];
  stages: ExportStage[];
};

export type StreamingExportInput = StreamingSetupInput & {
  match: {
    id: number;
    status: string;
    roundId: number;
    mappoolId: number;
    leftTeamId: number;
    rightTeamId: number;
    /** `matches.result`: the draft of the autoreferee (`autoref`) or of the manual sheet (`draft`). */
    result: unknown;
    scores: ExportScoreRow[];
  };
};

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
const list = (value: unknown) => (Array.isArray(value) ? value.map(record) : []);
const text = (value: unknown) => (typeof value === 'string' && value ? value : null);
const finite = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : null);

const slug = (name: string) => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

/** `tournament-edition-division-streaming.json`; safe in a download header. */
export function setupFileName(tournament: string, edition: string, division: string): string {
  return `${[tournament, edition, division].map(slug).filter(Boolean).join('-')}-streaming.json`;
}

/** Readable and unique: the id is added when two names end up the same. */
function slugs(rows: Array<{ id: number; name: string }>): Map<number, string> {
  const used = new Set<string>();
  return new Map(rows.map((row) => {
    let out = slug(row.name) || String(row.id);
    if (used.has(out)) out = `${out}-${row.id}`;
    used.add(out);
    return [row.id, out];
  }));
}

function multiplierRules(multipliers: Record<string, unknown>) {
  return Object.entries(multipliers).flatMap(([key, value]) => {
    const mods = modCombination(key);
    return mods.length && typeof value === 'number' && value > 0 && value !== 1
      ? [{ mods, match: 'containsAll' as const, multiplier: value }]
      : [];
  });
}

function phase(count: number, order: unknown) {
  if (count <= 0) return undefined;
  const first = expandSideOrder((text(order) ?? 'abab') as DraftPhaseOrder, count, 'red');
  return { pattern: first.map((side) => (side === 'red' ? 'first' as const : 'second' as const)), repeat: false };
}

const mapId = (beatmapId: number) => `map-${beatmapId}`;

/** Same defaults as the autoreferee (`buildMatchRefereeOptions`). */
function stageOf(input: ExportStage, stageId: string): Stage {
  const round = record(input.roundSettings);
  const edition = record(input.editionRules);
  const draft = record(round.draft ?? edition.draft);
  const firstTo = Number(draft.firstTo ?? 3) || 3;
  const bestOf = Number(draft.bestOf ?? firstTo * 2 - 1) || firstTo * 2 - 1;
  const multipliers = record(round.modMultipliers ?? edition.modMultipliers ?? DEFAULT_MOD_MULTIPLIERS);
  const protect = phase(Number(draft.protectsPerTeam ?? 1), draft.protectOrder ?? record(edition.draft).protectOrder);
  const ban = phase(Number(draft.bansPerTeam ?? 2), draft.banOrder ?? record(edition.draft).banOrder);
  const tiebreaker = input.pool.maps.find((map) => map.slot.toUpperCase().startsWith('TB'));
  return {
    id: stageId,
    name: input.name,
    shortName: (input.code ?? input.name).toUpperCase(),
    rules: {
      bestOf,
      draft: { protect, ban, pick: { pattern: ['first', 'second'], repeat: true } },
      scoring: { modMultipliers: multiplierRules(multipliers), rounding: 'floor' },
    },
    mappools: [{
      id: `pool-${input.pool.id}`,
      name: input.pool.name,
      maps: input.pool.maps.map((map) => {
        const own = record(record(map.metadata).modMultipliers);
        const slot = map.slot.toUpperCase();
        return {
          id: mapId(map.osuBeatmapId),
          beatmapId: map.osuBeatmapId,
          slot,
          modPool: slot.startsWith('TB') ? 'FM' : slot.replace(/[0-9]+$/, ''),
          multiplierRulesOverride: Object.keys(own).length ? multiplierRules({ ...multipliers, ...own }) : undefined,
        };
      }),
      tiebreakerMapId: tiebreaker ? mapId(tiebreaker.osuBeatmapId) : undefined,
    }],
  };
}

type Action = { type: 'protect' | 'ban' | 'pick'; side: Side; beatmapId: number; at: string | null };

const sideOf = (color: unknown): Side => (color === 'blue' ? 'right' : 'left');

/** The autoreferee's draft when it has one; else the sheet staff kept by hand. */
function draftActions(result: unknown): Action[] {
  const read = (source: unknown) => {
    const draft = record(source);
    const entries = (key: string, type: Action['type']) => list(draft[key]).flatMap((entry): Action[] => {
      const beatmapId = Number(entry.beatmapId ?? entry.beatmap_id);
      return beatmapId ? [{ type, side: sideOf(entry.side), beatmapId, at: text(entry.at) }] : [];
    });
    const protects = entries('protects', 'protect');
    const bans = entries('bans', 'ban');
    // `log` keeps the order of protects and bans for snapshots without times.
    const log = Array.isArray(draft.log) ? draft.log : [];
    const queue = { protect: [...protects], ban: [...bans] };
    const early = log.flatMap((kind) => (kind === 'protect' || kind === 'ban' ? queue[kind as 'protect' | 'ban'].splice(0, 1) : []));
    const all = [...early, ...queue.protect, ...queue.ban, ...entries('picks', 'pick')];
    return all.every((action) => action.at) ? all.sort((a, b) => a.at!.localeCompare(b.at!)) : all;
  };
  const autoref = read(record(record(result).autoref).draft);
  return autoref.length ? autoref : read(record(result).draft);
}

const stageSlugs = (stages: ExportStage[]) => slugs(stages.map((stage) => ({ id: stage.roundId, name: stage.name })));

export function buildStreamingSetup(input: StreamingSetupInput): StreamingSetup {
  const teamIds = slugs(input.teams);
  const stageIds = stageSlugs(input.stages);
  return {
    version: 1,
    config: {
      tournament: input.tournament,
      players: [...new Set(input.teams.flatMap((team) => team.roster))].map((osuId) => ({ osuId })),
      teams: input.teams.map((team) => ({
        id: teamIds.get(team.id)!, name: team.name, roster: team.roster, logoPath: team.logoUrl,
      })),
      stages: input.stages.map((stage) => stageOf(stage, stageIds.get(stage.roundId)!)),
    },
  };
}

export function buildStreamingExport(input: StreamingExportInput): StreamingExport {
  const setup = buildStreamingSetup(input);
  const teamIds = slugs(input.teams);
  const stageIds = stageSlugs(input.stages);
  const match = input.match;
  const current = input.stages.find((stage) => stage.roundId === match.roundId)!;
  const stage = setup.config.stages.find((row) => row.id === stageIds.get(match.roundId))!;

  const sideTeam = (side: Side): SideTeam => {
    const id = side === 'left' ? match.leftTeamId : match.rightTeamId;
    return { side, teamId: teamIds.get(id)!, teamName: input.teams.find((team) => team.id === id)!.name };
  };
  const inPool = new Map(current.pool.maps.map((map) => [map.osuBeatmapId, map]));
  const actions = draftActions(match.result).filter((action) => inPool.has(action.beatmapId));
  const first = (type: Action['type']) => actions.find((action) => action.type === type)?.side;

  const games = new Map<number, ExportScoreRow[]>();
  for (const row of [...match.scores].sort((a, b) => a.index - b.index)) {
    games.set(row.index, [...games.get(row.index) ?? [], row]);
  }

  const playedMaps = [...games.values()].flatMap((rows) => {
    const details = record(rows[0]!.details);
    const map = inPool.get(Number(details.osuBeatmapId));
    // Warmups and maps outside the pool are not part of the match.
    if (!map) return [];
    const bySide = (side: Side) =>
      rows.find((row) => row.teamId === (side === 'left' ? match.leftTeamId : match.rightTeamId));
    const players = (['left', 'right'] as const).flatMap((side) => (bySide(side)?.players ?? []).map((player) => {
      const statistics = record(player.statistics);
      const raw = finite(statistics.rawScore) ?? player.score;
      const counts = ['count300', 'count100', 'count50', 'misses'].map((key) => finite(statistics[key]));
      return {
        osuId: player.osuId,
        username: player.username,
        side,
        teamId: sideTeam(side).teamId,
        score: { raw, adjusted: player.score },
        multiplier: raw > 0 ? Math.round((player.score / raw) * 10_000) / 10_000 : 1,
        accuracyPercent: storedAccuracyPercent(player.accuracy),
        maxCombo: player.combo,
        hitResults: counts.every((count) => count !== null)
          ? { count300: counts[0]!, count100: counts[1]!, count50: counts[2]!, misses: counts[3]! }
          : null,
        mods: normalizeModsFromUnknown(statistics.mods),
      };
    }));
    const totals = (side: Side) => {
      const { teamId, teamName } = sideTeam(side);
      return {
        teamId,
        teamName,
        rawScore: players.filter((p) => p.side === side).reduce((sum, p) => sum + p.score.raw, 0),
        adjustedScore: bySide(side)?.score ?? 0,
      };
    };
    const winners = (['left', 'right'] as const).filter((side) => bySide(side)?.won);
    const pick = actions.find((action) => action.type === 'pick' && action.beatmapId === map.osuBeatmapId);
    const unpicked = map.slot.toUpperCase().startsWith('TB') ? { type: 'tiebreaker' as const, by: null } : null;
    const selection = pick ? { type: 'pick' as const, by: sideTeam(pick.side) } : unpicked;
    return [{
      id: `played-${rows[0]!.index + 1}`,
      map: { mapId: mapId(map.osuBeatmapId), beatmapId: map.osuBeatmapId, slot: map.slot.toUpperCase() },
      selection,
      winner: winners.length === 1 ? sideTeam(winners[0]!) : null,
      teams: { left: totals('left'), right: totals('right') },
      players,
      resultSource: details.source === 'autoref' ? 'live' as const : 'import' as const,
      startedAt: text(details.startedAt),
      finishedAt: text(details.finishedAt),
    }];
  });

  const finished = ['completed', 'finished', 'closed', 'forfeit'].includes(match.status);
  const unfinishedStatus = playedMaps.length || actions.length ? 'playing' as const : 'draft' as const;
  return {
    ...setup,
    match: {
      config: {
        id: `match-${match.id}`,
        stageId: stage.id,
        mappoolId: `pool-${match.mappoolId}`,
        sides: { left: { teamId: sideTeam('left').teamId }, right: { teamId: sideTeam('right').teamId } },
        draftSetup: { firstSide: { protect: first('protect'), ban: first('ban'), pick: first('pick') } },
      },
      status: finished ? 'finished' : unfinishedStatus,
      draftActions: actions.map((action, index) => ({
        id: `draft-${index + 1}`,
        type: action.type,
        by: sideTeam(action.side),
        mapId: mapId(action.beatmapId),
        createdAt: action.at,
      })),
      activeMap: null,
      playedMaps,
    },
  };
}
