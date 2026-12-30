import type { Database } from '@osutourney/database';
import { matches, matchScores, teamScores } from '@osutourney/database/competition';
import { users } from '@osutourney/database/identity';
import { players, teams } from '@osutourney/database/roster';
import { asc, eq, inArray } from 'drizzle-orm';

const BOM = '\uFEFF';

function csvEscape(value: unknown): string {
  const raw = value == null ? '' : String(value);
  const safe = /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safe)) return `"${safe.replace(/"/g, '""')}"`;
  return safe;
}

export function toCsv(headers: string[], rows: Array<Record<string, unknown>>): string {
  const lines = [
    headers.join(','),
    ...rows.map((row) => headers.map((h) => csvEscape(row[h])).join(',')),
  ];
  return `${BOM}${lines.join('\n')}\n`;
}

export async function exportEditionPlayers(db: Database, editionId: number, format: 'csv' | 'json') {
  const rows = await db.select({
    player_id: players.id,
    user_id: players.user_id,
    osu_id: users.osuId,
    osu_name: users.username,
    discord_id: users.discordId,
    discord_name: users.username,
    country: players.country,
    timezone: players.timezone,
    rank: players.rank,
    status: players.status,
    is_reserve: players.isReserve,
    team_id: players.team_id,
    team_name: teams.name,
  }).from(players)
    .leftJoin(users, eq(users.id, players.user_id))
    .leftJoin(teams, eq(teams.id, players.team_id))
    .where(eq(players.edition_id, editionId))
    .orderBy(asc(players.createdAt));

  const items = rows.map((row) => ({
    ...row,
    is_reserve: Boolean(row.is_reserve),
  }));
  if (format === 'json') return { edition_id: editionId, items, total: items.length };
  return toCsv([
    'player_id', 'user_id', 'osu_id', 'osu_name', 'discord_id', 'discord_name', 'country',
    'timezone', 'rank', 'status', 'is_reserve', 'team_id', 'team_name',
  ], items);
}

export async function exportEditionTeams(db: Database, editionId: number, format: 'csv' | 'json') {
  const teamRows = await db.select().from(teams)
    .where(eq(teams.edition_id, editionId))
    .orderBy(asc(teams.name));
  const playerRows = await db.select({
    id: players.id,
    team_id: players.team_id,
    user_id: players.user_id,
    username: users.username,
    osuId: users.osuId,
  }).from(players)
    .leftJoin(users, eq(users.id, players.user_id))
    .where(eq(players.edition_id, editionId));

  const byTeam = new Map<number, string[]>();
  for (const player of playerRows) {
    if (!player.team_id) continue;
    const label = player.osuId || player.username || String(player.user_id);
    const list = byTeam.get(player.team_id) ?? [];
    list.push(label);
    byTeam.set(player.team_id, list);
  }

  const items = teamRows.map((team) => ({
    team_id: team.id,
    name: team.name,
    seed: team.seed,
    status: team.status,
    source: team.source,
    average_rank: team.averageRank,
    countries: Array.isArray(team.countries) ? (team.countries as string[]).join(';') : '',
    captain_player_id: team.captain_id,
    player_count: (byTeam.get(team.id) ?? []).length,
    players: (byTeam.get(team.id) ?? []).join(';'),
  }));
  if (format === 'json') return { edition_id: editionId, items, total: items.length };
  return toCsv([
    'team_id', 'name', 'seed', 'status', 'source', 'average_rank', 'countries',
    'captain_player_id', 'player_count', 'players',
  ], items);
}

type PlayerAgg = {
  matches: Set<number>;
  maps: number;
  total: number;
  best: number;
  accuracySum: number;
  accuracyN: number;
};

type TeamAgg = {
  matches: Set<number>;
  wins: number;
  losses: number;
  mapsWon: number;
  mapsLost: number;
  mapsPlayed: number;
  total: number;
  best: number;
  accuracySum: number;
  accuracyN: number;
};

export async function exportEditionStats(
  db: Database,
  editionId: number,
  kind: 'players' | 'teams',
  format: 'csv' | 'json',
) {
  const matchRows = await db.select().from(matches).where(eq(matches.edition_id, editionId));
  const matchIds = matchRows.map((m) => m.id);
  const teamScoreRows = matchIds.length === 0 ? [] : await db.select().from(teamScores)
    .where(inArray(teamScores.match_id, matchIds));
  const mapScoreRows = matchIds.length === 0 ? [] : await db.select().from(matchScores)
    .where(inArray(matchScores.match_id, matchIds));

  if (kind === 'teams') {
    const teamRows = await db.select().from(teams).where(eq(teams.edition_id, editionId));
    const agg = new Map<number, TeamAgg>();
    for (const team of teamRows) {
      agg.set(team.id, {
        matches: new Set(), wins: 0, losses: 0, mapsWon: 0, mapsLost: 0,
        mapsPlayed: 0, total: 0, best: 0, accuracySum: 0, accuracyN: 0,
      });
    }
    for (const score of teamScoreRows) {
      const row = agg.get(score.team_id);
      if (!row) continue;
      row.matches.add(score.match_id);
      if (score.won) row.wins += 1;
      else row.losses += 1;
      row.total += score.score;
      row.best = Math.max(row.best, score.score);
    }
    for (const score of mapScoreRows) {
      if (!score.team_id) continue;
      const row = agg.get(score.team_id);
      if (!row) continue;
      row.mapsPlayed += 1;
      if (score.won) row.mapsWon += 1;
      else row.mapsLost += 1;
      row.total += score.score;
      row.best = Math.max(row.best, score.score);
    }
    const ranked = [...agg.entries()]
      .map(([team_id, a]) => {
        const team = teamRows.find((t) => t.id === team_id)!;
        return {
          team_id,
          name: team.name,
          seed: team.seed,
          status: team.status,
          matches_played: a.matches.size,
          wins: a.wins,
          losses: a.losses,
          maps_won: a.mapsWon,
          maps_lost: a.mapsLost,
          maps_played: a.mapsPlayed,
          total_score: a.total,
          average_score: a.mapsPlayed ? Math.round(a.total / a.mapsPlayed) : 0,
          best_score: a.best,
          average_accuracy: a.accuracyN ? a.accuracySum / a.accuracyN : 0,
        };
      })
      .sort((a, b) => b.wins - a.wins || b.total_score - a.total_score);
    const items = ranked.map((row, index) => ({ rank: index + 1, ...row }));
    if (format === 'json') return { edition_id: editionId, items, total: items.length };
    return toCsv([
      'rank', 'team_id', 'name', 'seed', 'status', 'matches_played', 'wins', 'losses',
      'maps_won', 'maps_lost', 'maps_played', 'total_score', 'average_score', 'best_score', 'average_accuracy',
    ], items);
  }

  const playerRows = await db.select({
    id: players.id,
    user_id: players.user_id,
    team_id: players.team_id,
    status: players.status,
    username: users.username,
    osuId: users.osuId,
    country: players.country,
  }).from(players)
    .leftJoin(users, eq(users.id, players.user_id))
    .where(eq(players.edition_id, editionId));

  const agg = new Map<number, PlayerAgg>();
  for (const player of playerRows) {
    agg.set(player.id, {
      matches: new Set(), maps: 0, total: 0, best: 0, accuracySum: 0, accuracyN: 0,
    });
  }
  // Approximate player stats from team map scores when player_scores join is heavy.
  for (const score of mapScoreRows) {
    if (!score.team_id) continue;
    for (const player of playerRows.filter((p) => p.team_id === score.team_id)) {
      const row = agg.get(player.id);
      if (!row) continue;
      row.matches.add(score.match_id);
      row.maps += 1;
      row.total += score.score;
      row.best = Math.max(row.best, score.score);
    }
  }
  const ranked = [...agg.entries()]
    .map(([player_id, a]) => {
      const player = playerRows.find((p) => p.id === player_id)!;
      return {
        player_id,
        user_id: player.user_id,
        name: player.username,
        osu_id: player.osuId,
        country: player.country,
        team_id: player.team_id,
        status: player.status,
        matches_played: a.matches.size,
        maps_played: a.maps,
        total_score: a.total,
        average_score: a.maps ? Math.round(a.total / a.maps) : 0,
        best_score: a.best,
        average_accuracy: a.accuracyN ? a.accuracySum / a.accuracyN : 0,
      };
    })
    .sort((a, b) => b.total_score - a.total_score);
  const items = ranked.map((row, index) => ({ rank: index + 1, ...row }));
  if (format === 'json') return { edition_id: editionId, items, total: items.length };
  return toCsv([
    'rank', 'player_id', 'user_id', 'name', 'osu_id', 'country', 'team_id', 'status',
    'matches_played', 'maps_played', 'total_score', 'average_score', 'best_score', 'average_accuracy',
  ], items);
}
