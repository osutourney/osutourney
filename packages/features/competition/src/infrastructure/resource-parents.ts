import { bracketNodes, brackets, lobbies, matchScores, matches, refereeReleases, rounds, teamScores, type Database } from '@osutourney/database';
import { eq, or } from 'drizzle-orm';

/** What a competition resource hangs from, or undefined when the id is not one. */
export async function competitionResourceParent(
  db: Database,
  kind: 'lobby' | 'match' | 'round' | 'bracket' | 'node' | 'matchScore' | 'release',
  id: number,
) {
  switch (kind) {
    case 'lobby': {
      const [row] = await db.select({ editionId: lobbies.edition_id }).from(lobbies).where(eq(lobbies.id, id)).limit(1);
      return row;
    }
    case 'match': {
      const [row] = await db.select({ editionId: matches.edition_id }).from(matches).where(eq(matches.id, id)).limit(1);
      return row;
    }
    case 'round': {
      const [row] = await db.select({ divisionId: rounds.division_id, phaseId: rounds.phase_id })
        .from(rounds).where(eq(rounds.id, id)).limit(1);
      return row;
    }
    case 'bracket': {
      const [row] = await db.select({ divisionId: brackets.division_id, phaseId: brackets.phase_id })
        .from(brackets).where(eq(brackets.id, id)).limit(1);
      return row;
    }
    case 'node': {
      const [row] = await db.select({ divisionId: brackets.division_id, phaseId: brackets.phase_id })
        .from(bracketNodes).innerJoin(brackets, eq(bracketNodes.bracket_id, brackets.id))
        .where(eq(bracketNodes.id, id)).limit(1);
      return row;
    }
    case 'matchScore': {
      const [row] = await db.select({ editionId: matches.edition_id })
        .from(matchScores).innerJoin(matches, eq(matchScores.match_id, matches.id))
        .where(eq(matchScores.id, id)).limit(1);
      return row;
    }
    case 'release': {
      const [row] = await db.select({ editionId: matches.edition_id })
        .from(refereeReleases).innerJoin(matches, eq(refereeReleases.match_id, matches.id))
        .where(eq(refereeReleases.id, id)).limit(1);
      return row;
    }
  }
}

/** Whether matches or scores name the team. */
export async function teamHasHistory(db: Database, teamId: number): Promise<boolean> {
  const [played] = await db.select({ id: matches.id }).from(matches)
    .where(or(eq(matches.home_team_id, teamId), eq(matches.away_team_id, teamId), eq(matches.winner_team_id, teamId)))
    .limit(1);
  if (played) return true;
  const [scored] = await db.select({ id: teamScores.match_id }).from(teamScores)
    .where(eq(teamScores.team_id, teamId)).limit(1);
  return scored !== undefined;
}
