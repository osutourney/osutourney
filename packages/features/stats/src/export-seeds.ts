import type { CompetitionSources } from '@osutourney/competition';
import { createSeedBreakdownSource, loadSeedBreakdown, type EditionSeedBreakdown } from '@osutourney/competition';
import type { Database } from '@osutourney/database';
import { toCsv } from './export-edition.js';

/** One row per team and round, with the score and the seed of each map in its own columns. */
export function seedsToCsv(breakdown: EditionSeedBreakdown): string {
  const slots = [...new Set(breakdown.rounds.flatMap((round) => round.maps.map((map) => map.slot)))];
  return toCsv([
    'round', 'division', 'final', 'seed', 'team_id', 'team', 'logo_url', 'countries', 'advances',
    'seeding_method', 'seeding_score', 'total_score', 'average_score', 'average_map_seed', 'maps_played', 'players',
    ...slots.flatMap((slot) => [`${slot} score`, `${slot} seed`]),
  ], breakdown.rounds.flatMap((round) => round.teams.map((team) => ({
    round: round.round_name,
    division: round.division_name,
    final: round.final,
    seed: team.seed,
    team_id: team.team_id,
    team: team.name,
    logo_url: team.logo_url,
    countries: team.countries.join(';'),
    advances: team.advances,
    seeding_method: round.seeding_method,
    seeding_score: team.seeding_score,
    total_score: team.total_score,
    average_score: team.average_score,
    average_map_seed: team.average_map_seed,
    maps_played: team.maps_played,
    players: team.players.map((player) => player.username ?? player.osu_id ?? player.player_id).join(';'),
    ...Object.fromEntries(team.maps.flatMap((map) => [
      [`${map.slot} score`, map.score], [`${map.slot} seed`, map.seed],
    ])),
  }))));
}

/** Seeds of the teams, for reveal shows made outside: the JSON also has every player. */
export async function exportEditionSeeds(
  db: Database, sources: CompetitionSources, editionId: number, format: 'csv' | 'json', roundId?: number,
) {
  const breakdown = await loadSeedBreakdown(createSeedBreakdownSource(db, sources), editionId, roundId);
  return format === 'json' ? breakdown : seedsToCsv(breakdown);
}
