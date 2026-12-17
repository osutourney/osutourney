/**
 * Seed or clean up synthetic registrations (users, teams, players) for a test edition.
 *
 * Usage:
 *   pnpm tsx scripts/seed-test-registrations.ts --edition <id> [options]
 *
 * Options:
 *   --edition <id>         Target edition ID (required)
 *   --count <n>            Number of teams (or solo players if teamSize=1) to create (default: 16)
 *   --free-agents <n>      Number of unassigned Free Agent players to create (default: 0)
 *   --division <id>        Assign all seeded rows to one division ID (default: distribute evenly)
 *   --status <val>         confirmed | pending (default: confirmed)
 *   --cleanup              Remove previously seeded test users/teams/players for this edition
 *   --help                 Show this help message
 */
import { createDbClient, divisions, editions, players, teams, users } from '../packages/database/src/index.js';
import { and, eq, inArray, like } from 'drizzle-orm';

const COUNTRIES = ['MX', 'CL', 'AR', 'PE', 'CO', 'ES', 'US', 'CA', 'BR', 'DE', 'FR', 'JP', 'KR', 'GB'];
const TEAM_ADJECTIVES = [
  'Crimson', 'Azure', 'Solar', 'Lunar', 'Hyper', 'Silent', 'Velvet', 'Cyber',
  'Neon', 'Frost', 'Ember', 'Astra', 'Pulse', 'Drift', 'Vortex', 'Echo',
];
const TEAM_NOUNS = [
  'Streams', 'Jumps', 'Sliders', 'Spinners', 'Acc', 'Combos', 'Stamina', 'Bursts',
  'Chokes', 'Rhythm', 'Beats', 'Stars', 'Knights', 'Falcons', 'Wolves', 'Comets',
];

type CliOptions = {
  editionId: number;
  count: number;
  freeAgents: number;
  divisionId: number | null;
  status: 'confirmed' | 'pending';
  cleanup: boolean;
  help: boolean;
};

function printHelp() {
  console.log(`
Seed or clean up synthetic registrations for a test edition.

Usage:
  pnpm tsx scripts/seed-test-registrations.ts --edition <id> [options]

Options:
  --edition <id>         Target edition ID (required)
  --count <n>            Number of teams to create (default: 16)
  --division <id>        Assign all seeded entries to one division ID
  --status <val>         confirmed | pending (default: confirmed)
  --cleanup              Delete previously seeded test records for this edition
  --help                 Show this help message

Environment:
  DATABASE_WRITE_URL     Postgres connection string (falls back to DATABASE_URL)
`.trim());
}

function parseArgs(argv: string[]): CliOptions {
  let editionId = 0;
  let count = 16;
  let freeAgents = 0;
  let divisionId: number | null = null;
  let status: 'confirmed' | 'pending' = 'confirmed';
  let cleanup = false;
  let help = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      help = true;
    } else if (arg === '--cleanup') {
      cleanup = true;
    } else if (arg === '--edition' && argv[i + 1]) {
      editionId = Number(argv[++i]);
    } else if (arg === '--count' && argv[i + 1]) {
      count = Math.max(0, Number(argv[++i]));
    } else if (arg === '--free-agents' && argv[i + 1]) {
      freeAgents = Math.max(0, Number(argv[++i]));
    } else if (arg === '--division' && argv[i + 1]) {
      divisionId = Number(argv[++i]);
    } else if (arg === '--status' && argv[i + 1]) {
      const val = argv[++i];
      status = val === 'pending' ? 'pending' : 'confirmed';
    }
  }

  return { editionId, count, freeAgents, divisionId, status, cleanup, help };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }
  if (!Number.isInteger(opts.editionId) || opts.editionId <= 0) {
    console.error('Error: --edition <id> is required and must be a positive integer.');
    printHelp();
    process.exit(1);
  }

  const dbUrl = process.env.DATABASE_WRITE_URL || process.env.DATABASE_URL;
  if (!dbUrl) {
    console.error('Error: DATABASE_WRITE_URL (or DATABASE_URL) environment variable is required.');
    process.exit(1);
  }

  const db = createDbClient(dbUrl);
  const discordPrefix = `sim_ed${opts.editionId}_`;

  if (opts.cleanup) {
    const seededUsers = await db
      .select({ id: users.id })
      .from(users)
      .where(like(users.discordId, `${discordPrefix}%`));

    const userIds = seededUsers.map((u) => u.id);
    if (userIds.length === 0) {
      console.log(`No seeded test registrations found for edition ${opts.editionId}.`);
      process.exit(0);
    }

    await db.transaction(async (tx) => {
      const seededPlayers = await tx
        .select({ id: players.id, team_id: players.team_id })
        .from(players)
        .where(and(eq(players.edition_id, opts.editionId), inArray(players.user_id, userIds)));

      const teamIds = [...new Set(seededPlayers.map((p) => p.team_id).filter((id): id is number => id != null))];
      if (seededPlayers.length > 0) {
        await tx
          .delete(players)
          .where(inArray(players.id, seededPlayers.map((p) => p.id)));
      }
      if (teamIds.length > 0) {
        await tx.delete(teams).where(inArray(teams.id, teamIds));
      }
      await tx.delete(users).where(inArray(users.id, userIds));

      console.log(
        `Cleaned up edition ${opts.editionId}: ${teamIds.length} teams, ${seededPlayers.length} players, ${userIds.length} users.`,
      );
    });
    process.exit(0);
  }

  const [edition] = await db
    .select()
    .from(editions)
    .where(eq(editions.id, opts.editionId))
    .limit(1);

  if (!edition) {
    console.error(`Error: Edition ${opts.editionId} not found.`);
    process.exit(1);
  }

  const editionDivisions = await db
    .select({ id: divisions.id, name: divisions.name })
    .from(divisions)
    .where(eq(divisions.edition_id, opts.editionId));

  const teamSize = Math.max(1, edition.teamSize ?? 1);
  const minRank = Math.max(1, edition.minRank ?? 100);
  const maxRank = Math.max(minRank + 500, edition.maxRank ?? 50000);
  const teamStatus = opts.status === 'confirmed' ? 'confirmed' : 'forming';
  const playerStatus = opts.status === 'confirmed' ? 'confirmed' : 'registered';

  const result = await db.transaction(async (tx) => {
    let createdTeams = 0;
    let createdPlayers = 0;
    let userSeq = 1;

    for (let t = 0; t < opts.count; t += 1) {
      const targetDivisionId =
        opts.divisionId ??
        (editionDivisions.length > 0 ? editionDivisions[t % editionDivisions.length].id : null);

      const teamCountries: string[] = [];
      const teamRanks: number[] = [];
      const memberRows: { userId: number; rank: number; country: string }[] = [];

      for (let m = 0; m < teamSize; m += 1) {
        const idx = userSeq++;
        const discordId = `${discordPrefix}${idx}`;
        const osuId = String(900_000_000 + opts.editionId * 10_000 + idx);
        const username = `SimPlayer_${opts.editionId}_${idx}`;
        const country = COUNTRIES[(t + m) % COUNTRIES.length];
        const ratio = ((t * teamSize + m + 1) / (opts.count * teamSize + 1));
        const rank = Math.round(minRank + ratio * (maxRank - minRank));

        const [existingUser] = await tx
          .select({ id: users.id })
          .from(users)
          .where(eq(users.discordId, discordId))
          .limit(1);

        const userId = existingUser
          ? existingUser.id
          : (
              await tx
                .insert(users)
                .values({
                  discordId,
                  osuId,
                  username,
                  countryCode: country,
                  profile: { simulated: true, editionId: opts.editionId },
                })
                .returning({ id: users.id })
            )[0].id;

        teamCountries.push(country);
        teamRanks.push(rank);
        memberRows.push({ userId, rank, country });
      }

      const avgRank = Math.round(teamRanks.reduce((a, b) => a + b, 0) / teamRanks.length);
      const teamName =
        teamSize === 1
          ? `SimPlayer_${opts.editionId}_${t + 1}`
          : `${TEAM_ADJECTIVES[t % TEAM_ADJECTIVES.length]} ${TEAM_NOUNS[(t + 3) % TEAM_NOUNS.length]} #${t + 1}`;

      const [team] = await tx
        .insert(teams)
        .values({
          edition_id: opts.editionId,
          captain_id: memberRows[0].userId,
          name: teamName,
          status: teamStatus,
          source: 'manual',
          seed: t + 1,
          averageRank: avgRank,
          countries: [...new Set(teamCountries)],
          division_id: targetDivisionId,
          division_assignment_source: targetDivisionId ? 'manual' : null,
          division_assigned_at: targetDivisionId ? new Date() : null,
        })
        .returning({ id: teams.id });

      createdTeams += 1;

      for (const member of memberRows) {
        await tx
          .insert(players)
          .values({
            edition_id: opts.editionId,
            user_id: member.userId,
            team_id: team.id,
            status: playerStatus,
            rank: member.rank,
            country: member.country,
            division_id: targetDivisionId,
            division_assignment_source: targetDivisionId ? 'manual' : null,
            division_assigned_at: targetDivisionId ? new Date() : null,
          })
          .onConflictDoNothing();
        createdPlayers += 1;
      }
    }

    let createdFreeAgents = 0;
    for (let f = 0; f < opts.freeAgents; f += 1) {
      const idx = userSeq++;
      const discordId = `${discordPrefix}fa_${idx}`;
      const osuId = String(900_000_000 + opts.editionId * 10_000 + idx);
      const username = `SimFA_${opts.editionId}_${f + 1}`;
      const country = COUNTRIES[f % COUNTRIES.length];
      const ratio = (f + 1) / (opts.freeAgents + 1);
      const rank = Math.round(minRank + ratio * (maxRank - minRank));
      const targetDivisionId =
        opts.divisionId ??
        (editionDivisions.length > 0 ? editionDivisions[f % editionDivisions.length].id : null);

      const [existingUser] = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.discordId, discordId))
        .limit(1);

      const userId = existingUser
        ? existingUser.id
        : (
            await tx
              .insert(users)
              .values({
                discordId,
                osuId,
                username,
                countryCode: country,
                profile: { simulated: true, freeAgent: true, editionId: opts.editionId },
              })
              .returning({ id: users.id })
          )[0].id;

      await tx
        .insert(players)
        .values({
          edition_id: opts.editionId,
          user_id: userId,
          team_id: null,
          status: playerStatus,
          rank,
          country,
          division_id: targetDivisionId,
          division_assignment_source: targetDivisionId ? 'manual' : null,
          division_assigned_at: targetDivisionId ? new Date() : null,
        })
        .onConflictDoNothing();
      createdFreeAgents += 1;
    }

    return { createdTeams, createdPlayers, createdFreeAgents };
  });

  console.log(
    `Seeded edition ${opts.editionId} (${edition.name}, ${teamSize}v${teamSize}): ${result.createdTeams} teams, ${result.createdPlayers} team players, ${result.createdFreeAgents} free agents (status=${opts.status}).`,
  );
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
