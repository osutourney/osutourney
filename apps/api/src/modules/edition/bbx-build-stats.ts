import { resolveSlotColor } from '@osutourney/contracts';
import { type BbxDivision } from '@osutourney/contracts/bbx-context';
import { SiteStatsVisibilityError, type StatsService } from '@osutourney/stats';
import { type Row, str, int, record, type BbxMapContext } from './bbx-map-shared.js';
import { type MvpRoundLike, mapMvpRounds, mapStatsPlayers } from './bbx-map-results.js';

export type BbxStatsQuery = { round?: number; a?: number; b?: number };

/** Stats view: public rounds only (private rounds are never in a shared context). */
export async function buildStats(
  stats: StatsService,
  editionId: number,
  ctx: BbxMapContext,
  query: BbxStatsQuery,
  divisions: BbxDivision[] = [],
) {
  const divisionName = new Map(divisions.length > 1 ? divisions.map((row) => [row.id, row.name]) : []);
  const viewUrl = `${ctx.base}/stats`;
  const meta = await stats.siteRoundStatsMeta(editionId, false);
  const visible = meta.filter((round) => round.visible);
  const roundId = query.round ?? null;
  const roundUnavailable = roundId != null && !visible.some((round) => round.id === roundId);
  const scope = roundUnavailable ? undefined : roundId ?? undefined;
  const empty = { overview: { teams: 0, players: 0, rounds: 0, matches: 0 }, leaderboard: [], picks: [], mvp: { rounds: [] } };
  const loaded = roundUnavailable || visible.length === 0
    ? empty
    : await Promise.all([
      stats.siteEditionOverview(editionId, false, scope),
      stats.siteEditionLeaderboard(editionId, false, scope),
      stats.siteEditionMappoolPickCounts(editionId, false, scope),
      stats.siteEditionMvp(editionId, false, scope),
    ]).then(([overview, leaderboard, picks, mvp]) => ({ overview, leaderboard, picks, mvp }))
      .catch((error: unknown) => {
        if (error instanceof SiteStatsVisibilityError) return empty;
        throw error;
      });
  const teamRows = (loaded.leaderboard as Row[]).map((row, index) => {
    const id = int(row.team_id) ?? 0;
    return {
      id,
      rank: index + 1,
      name: str(row.name) ?? `#${id}`,
      image: str(ctx.teams.get(id)?.logoUrl),
      href: `${ctx.base}/teams/${id}`,
      wins: int(row.wins) ?? 0,
    };
  });
  const pickRows = loaded.picks as Row[];
  const totalPicks = pickRows.reduce((sum, row) => sum + (int(row.picks) ?? 0), 0);
  const maps = pickRows
    .map((row) => ({
      slot: str(row.slot) ?? `#${int(row.beatmap_id) ?? 0}`,
      picks: int(row.picks) ?? 0,
    }))
    .sort((a, b) => b.picks - a.picks || a.slot.localeCompare(b.slot))
    .map((row) => ({
      ...row,
      slotColor: resolveSlotColor(row.slot, ctx.slotColors),
      pickRateLabel: totalPicks ? `${Math.round((row.picks / totalPicks) * 100)}%` : '0%',
    }));
  const overview = record(loaded.overview);
  const ids = new Set(ctx.teams.keys());
  const a = query.a != null && ids.has(query.a) ? query.a : null;
  const b = query.b != null && ids.has(query.b) && query.b !== a ? query.b : null;
  const h2h = a != null && b != null ? record(await stats.siteH2h(a, b)) : null;
  const ref = (id: number) => ({
    id,
    name: str(ctx.teams.get(id)?.name) ?? `#${id}`,
    logoUrl: str(ctx.teams.get(id)?.logoUrl),
    href: `${ctx.base}/teams/${id}`,
  });
  return {
    roundId: roundUnavailable ? null : roundId,
    roundUnavailable,
    allRoundsHref: viewUrl,
    rounds: visible.map((round) => ({
      id: round.id,
      name: [round.name, divisionName.get(round.divisionId ?? -1)].filter(Boolean).join(' · '),
      href: `${viewUrl}?round=${round.id}`,
      active: round.id === roundId,
    })),
    roundOptions: visible.map((round) => ({
      value: String(round.id),
      label: [round.name, divisionName.get(round.divisionId ?? -1)].filter(Boolean).join(' · '),
    })),
    overview: {
      teams: int(overview.teams) ?? 0,
      players: int(overview.players) ?? 0,
      rounds: int(overview.rounds) ?? 0,
      matches: int(overview.matches) ?? 0,
    },
    teams: teamRows,
    players: mapStatsPlayers((record(loaded.mvp).rounds ?? []) as MvpRoundLike[], ctx),
    winsChart: teamRows.slice(0, 10).map((row) => ({ label: row.name, value: row.wins })),
    maps,
    picksChart: maps.slice(0, 16).map((row) => ({ label: row.slot, value: row.picks })),
    mvp: mapMvpRounds(((record(loaded.mvp).rounds ?? []) as MvpRoundLike[]), ctx),
    compare: {
      options: [...ctx.teams.values()]
        .map((team) => ({ value: String(team.id), label: str(team.name) ?? `#${String(team.id)}` }))
        .sort((x, y) => x.label.localeCompare(y.label)),
      a,
      b,
      result: h2h && a != null && b != null
        ? {
          a: ref(a),
          b: ref(b),
          aWins: int(h2h.teamAWins) ?? 0,
          bWins: int(h2h.teamBWins) ?? 0,
          draws: int(h2h.draws) ?? 0,
          matches: int(h2h.matches) ?? 0,
        }
        : null,
    },
  };
}
