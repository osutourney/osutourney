import { createJobRun, findJobRun, updateJobRun } from '@osutourney/jobs';
import type { DbPair } from '@osutourney/database';
import { players, screenings, staffMembers, teamInvites, teams } from '@osutourney/database/roster';
import { and, eq } from 'drizzle-orm';
import type { JobStore, LookupStore, RosterStore } from '../stores.js';
import { draftStore } from './draft-store.js';
import { inviteStore } from './invite-store.js';
import { screeningStore } from './screening-store.js';
import { staffStore } from './staff-store.js';
import { teamStore } from './team-store.js';

function jobStore(db: DbPair): JobStore {
  return {
    async create(values) {
      const [run] = await createJobRun(db.dbWrite, values);
      return run;
    },
    async update(id, values) {
      const [run] = await updateJobRun(db.dbWrite, id, values).returning();
      return run;
    },
    async find(id) {
      const [run] = await findJobRun(db.dbRead, id);
      return run;
    },
  };
}

function lookupStore(db: DbPair): LookupStore {
  const ofTable = async (table: typeof players | typeof teams | typeof staffMembers | typeof screenings, id: number) => {
    const [row] = await db.dbRead.select({ edition_id: table.edition_id }).from(table).where(eq(table.id, id)).limit(1);
    return row?.edition_id ?? null;
  };
  return {
    async editionOf(kind, id) {
      if (kind !== 'invite') {
        return ofTable({ player: players, team: teams, staffMember: staffMembers, screening: screenings }[kind], id);
      }
      const [row] = await db.dbRead.select({ edition_id: teams.edition_id })
        .from(teamInvites)
        .innerJoin(teams, eq(teamInvites.team_id, teams.id))
        .where(eq(teamInvites.id, id)).limit(1);
      return row?.edition_id ?? null;
    },
    async playerScope(id) {
      const [row] = await db.dbRead.select({ country: players.country, divisionId: players.division_id })
        .from(players).where(eq(players.id, id)).limit(1);
      return row;
    },
    async teamDivision(id) {
      const [row] = await db.dbRead.select({ divisionId: teams.division_id })
        .from(teams).where(eq(teams.id, id)).limit(1);
      return row?.divisionId ?? null;
    },
    async staffEditionsOf(userId) {
      const rows = await db.dbRead.select({ edition_id: staffMembers.edition_id }).from(staffMembers)
        .where(and(eq(staffMembers.user_id, userId), eq(staffMembers.active, true)));
      return rows.map((row) => row.edition_id);
    },
  };
}

/** The roster tables over a database. */
export function createRosterStore(db: DbPair): RosterStore {
  return {
    teams: teamStore(db),
    staff: staffStore(db),
    invites: inviteStore(db),
    screenings: screeningStore(db),
    jobs: jobStore(db),
    drafts: draftStore(db),
    lookup: lookupStore(db),
  };
}
