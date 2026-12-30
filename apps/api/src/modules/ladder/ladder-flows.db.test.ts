/** What every ladder operation answers and leaves in the database. Needs a real Postgres. */
import { recordAudit } from '@osutourney/audit';
import type { Database } from '@osutourney/database';
import { auditLogs } from '@osutourney/database/audit';
import { editions } from '@osutourney/database/edition';
import { editionPlacements } from '@osutourney/database/ladder';
import { teams } from '@osutourney/database/roster';
import { divisions, tournaments } from '@osutourney/database/tournament';
import { readEditionWithTournament } from '@osutourney/edition';
import { computeStandingsFromScores, createLadderStore, LadderService, movePlacement, readTeamPlacement, updatePlacement, type LadderSources,
} from '@osutourney/ladder';
import { listTeamsByIds, readTeam } from '@osutourney/roster';
import { listActiveDivisions, readDivision, readTournament } from '@osutourney/tournament';
import { asc, sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { openTestDb, runSteps, stable, testDatabaseUrl, watchedPair } from '../../testing/flows.fixture.js';

async function seed(db: Database) {
  await db.execute(sql`truncate tournaments, users, audit_logs restart identity cascade`);
  await db.insert(tournaments).values({ main_guild_id: 'g1', name: 'Cup', shortName: 'CUP' });
  await db.insert(editions).values([
    { tournament_id: 1, index: 1, name: 'One', status: 'active' },
    { tournament_id: 1, index: 2, name: 'Two', status: 'active' },
  ]);
  await db.insert(divisions).values([
    { edition_id: 1, name: 'Zeta', slug: 'z', color: '#000', settings: { level: 2, code: 'Z', capacity: '8.7' } },
    { edition_id: 1, name: 'Beta', slug: 'b', settings: { sortOrder: 0, capacity: -1, code: 4 } },
    { edition_id: 1, name: 'Alpha', slug: 'a', settings: { sortOrder: 0 } },
    { edition_id: 1, name: 'Off', slug: 'o', active: false },
    { edition_id: 2, name: 'Other', slug: 'x' },
  ]);
  await db.insert(teams).values([
    { edition_id: 1, name: 'Red', logoUrl: 'r.png' }, { edition_id: 1, name: 'Blue' }, { edition_id: 1, name: 'Amber' },
    { edition_id: 2, name: 'Far' },
  ]);
}

describe.skipIf(!testDatabaseUrl)('ladder operations (real Postgres)', () => {
  let db: Database;
  let statements: string[];
  let audits: unknown[];
  const sources = (): LadderSources => ({
    readTeam: (teamId) => readTeam(db, teamId),
    listTeams: (ids) => listTeamsByIds(db, ids),
    readEdition: async (editionId) => (await readEditionWithTournament(db, editionId, readTournament))?.edition,
    listActiveDivisions: (editionId) => listActiveDivisions(db, editionId),
    readDivision: (divisionId) => readDivision(db, divisionId),
  });
  const ladder = () => new LadderService(createLadderStore(watchedPair(db, statements)), async (entry) => {
    audits.push(stable(entry));
    await recordAudit(db, entry);
  }, sources());

  beforeEach(async () => {
    db ??= openTestDb();
    statements = [];
    audits = [];
    await seed(db);
  });

  const rows = async () => stable({
    placements: await db.select().from(editionPlacements).orderBy(asc(editionPlacements.id)),
    audit: (await db.select().from(auditLogs).orderBy(asc(auditLogs.id))),
  });

  it('places teams and reads standings', async () => {
    const service = ladder();
    const place = (team_id: number, division_id: number, patch: object = {}) =>
      service.upsertPlacement({ edition_id: 1, team_id, division_id, position: null, points: 0, ...patch });
    const answers = await runSteps([
      ['empty board', () => service.listLadderBoard(1)],
      ['no edition', () => service.listLadderBoard(99)],
      ['no team', () => place(99, 1)],
      ['other edition', () => place(4, 1)],
      ['red', () => place(1, 1, { position: 2, points: 3 })],
      ['blue', () => place(2, 1, { position: 1, metadata: { note: 'x' } })],
      ['amber', () => place(3, 3)],
      ['red again', () => place(1, 2, { points: 9 })],
      ['red back', () => place(1, 1, { position: null, points: 1 })],
      ['standings', () => service.listStandings(1, 1)],
      ['empty standings', () => service.listStandings(1, 4)],
      ['board', () => service.listLadderBoard(1)],
      ['empty edition', () => service.listLadderBoard(2)],
      ['scores', () => computeStandingsFromScores(
        [{ team_id: 1, points: 1 }, { team_id: 2 }, { team_id: 3, points: 5 }], { 2: 1 })],
    ], statements);
    expect({ answers, audits, rows: await rows() }).toMatchSnapshot();
  });

  it('answers what editions ask about placements', async () => {
    await ladder().upsertPlacement({
      edition_id: 1, team_id: 1, division_id: 1, position: 1, points: 2, metadata: { kept: true, moved: false },
    });
    const answers = await runSteps([
      ['placement', () => readTeamPlacement(db, 1, 1)],
      ['none', () => readTeamPlacement(db, 1, 2)],
      ['move', () => movePlacement(db, 1, 2, { moved: true })],
      ['move plain', () => movePlacement(db, 1, 3)],
      ['missing', () => movePlacement(db, 99, 2)],
      ['update', () => updatePlacement(db, 1, { points: 7 }).returning()],
    ], statements);
    expect({ answers, rows: await rows() }).toMatchSnapshot();
  });
});
