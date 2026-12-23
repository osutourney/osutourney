import {
  asRecord,
  parseUserId,
  pickTournamentBrandAssets,
  resolveEditionBrandColor,
  rankStaffForCard,
  readTournamentLanguage,
  resolveEditionBrandMedia,
} from '@osutourney/contracts';
import {
  divisions,
  editions,
  matches,
  players,
  rounds,
  phases,
  staffMembers,
  teams,
  tournaments,
  users,
  type Database,
} from '@osutourney/database';
import { and, asc, count, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import { DomainError } from '@osutourney/domain-kit';

const asObject = asRecord;

const STATUS_PRIORITY: Record<string, number> = {
  active: 0,
  assignment: 1,
  screening: 2,
  registration: 3,
  completed: 4,
  // Legacy aliases kept for older rows.
  ongoing: 0,
  registrations: 3,
  scheduled: 3,
  archived: 5,
  draft: 6,
};

/** Public directory only lists tournaments that have at least one non-draft edition. */
const HAS_PUBLIC_EDITION = sql`exists (
  select 1 from editions e
  where e.tournament_id = ${tournaments.id} and e.status <> 'draft'
)`;

type DirectorySearch = {
  page?: number;
  limit?: number;
  guild_id?: string;
  name?: string;
  teamSize?: string;
  country?: string;
  timezone?: string;
  gamemode?: string;
  rank?: string;
};

function directoryTimezone(editionSettings: unknown, tournamentSettings: unknown): string {
  const own = asObject(editionSettings).timezone;
  const inherited = asObject(tournamentSettings).timezone;
  const value = typeof own === 'string' && own.trim() ? own.trim() : typeof inherited === 'string' ? inherited.trim() : '';
  return value || 'UTC';
}

function directoryCountries(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => String(item).trim().toUpperCase()).filter(Boolean);
}

function featuredMatchesFilters(
  edition: typeof editions.$inferSelect,
  tournamentSettings: unknown,
  input: DirectorySearch,
): boolean {
  if (input.teamSize && String(edition.teamSize) !== input.teamSize) return false;
  if (input.gamemode && edition.gamemode !== input.gamemode) return false;
  if (input.country && !directoryCountries(edition.countries).includes(input.country.toUpperCase())) return false;
  if (input.timezone && directoryTimezone(edition.settings, tournamentSettings) !== input.timezone) return false;
  const rank = Number(input.rank);
  if (input.rank && Number.isFinite(rank)) {
    if (edition.minRank != null && rank < edition.minRank) return false;
    if (edition.maxRank != null && rank > edition.maxRank) return false;
  }
  return true;
}

async function featuredEditionsByTournament(db: Database, tournamentIds: number[]) {
  const picked = new Map<number, typeof editions.$inferSelect>();
  if (tournamentIds.length === 0) return picked;
  const rows = await db.select().from(editions).where(and(
    inArray(editions.tournament_id, tournamentIds),
    sql`${editions.status} <> 'draft'`,
  ));
  const grouped = new Map<number, Array<typeof editions.$inferSelect>>();
  for (const row of rows) {
    const list = grouped.get(row.tournament_id) ?? [];
    list.push(row);
    grouped.set(row.tournament_id, list);
  }
  for (const [tournamentId, list] of grouped) {
    const featured = [...list].sort((a, b) =>
      (STATUS_PRIORITY[a.status] ?? 99) - (STATUS_PRIORITY[b.status] ?? 99)
      || b.index - a.index,
    )[0];
    if (featured) picked.set(tournamentId, featured);
  }
  return picked;
}

export async function searchTournamentsPublic(db: Database, input: DirectorySearch) {
  const limit = Math.min(input.limit ?? 20, 200);
  const requestedPage = Math.max(input.page ?? 1, 1);
  const filters = [eq(tournaments.active, true), HAS_PUBLIC_EDITION];
  if (input.guild_id) filters.push(eq(tournaments.guild_id, input.guild_id));
  if (input.name) filters.push(ilike(tournaments.name, `%${input.name}%`));

  const tournamentRows = await db.select().from(tournaments)
    .where(and(...filters))
    .orderBy(asc(tournaments.name));
  const featured = await featuredEditionsByTournament(db, tournamentRows.map((row) => row.id));

  const teamSizes = new Set<string>();
  const countries = new Set<string>();
  const timezones = new Set<string>();
  const gamemodes = new Set<string>();
  const matched = tournamentRows.filter((tournament) => {
    const edition = featured.get(tournament.id);
    if (!edition) return false;
    teamSizes.add(String(edition.teamSize));
    for (const country of directoryCountries(edition.countries)) countries.add(country);
    timezones.add(directoryTimezone(edition.settings, tournament.settings));
    if (edition.gamemode) gamemodes.add(edition.gamemode);
    return featuredMatchesFilters(edition, tournament.settings, input);
  });

  const total = matched.length;
  const pages = Math.max(1, Math.ceil(total / limit) || 1);
  const page = Math.min(requestedPage, pages);
  const offset = (page - 1) * limit;
  return {
    items: matched.slice(offset, offset + limit),
    meta: {
      page,
      limit,
      total,
      pages,
      facets: {
        teamSizes: [...teamSizes].sort((a, b) => Number(a) - Number(b)),
        countries: [...countries].sort(),
        timezones: [...timezones].sort(),
        gamemodes: [...gamemodes].sort(),
      },
    },
  };
}

type EditionRow = typeof editions.$inferSelect;

function pickFeaturedEdition(rows: EditionRow[], preferredEditionId?: number): EditionRow | undefined {
  return rows.find((row) => row.id === preferredEditionId)
    ?? [...rows].sort((a, b) =>
      (STATUS_PRIORITY[a.status] ?? 99) - (STATUS_PRIORITY[b.status] ?? 99)
      || b.index - a.index)[0];
}

function groupBy<T>(rows: T[], key: (row: T) => number | null): Map<number, T[]> {
  const out = new Map<number, T[]>();
  for (const row of rows) {
    const id = key(row);
    if (id == null) continue;
    const list = out.get(id);
    if (list) list.push(row);
    else out.set(id, [row]);
  }
  return out;
}

/** What the cards show of each edition: one query per kind for all of them, at the same time. */
async function loadCardDetails(db: Database, editionIds: number[]) {
  if (editionIds.length === 0) {
    return { players: new Map<number, number>(), teams: new Map<number, number>(), matches: new Map<number, number>(), rounds: new Map<number, never[]>(), staff: new Map<number, never[]>() };
  }
  const countBy = async (table: typeof players | typeof teams | typeof matches) => {
    const rows = await db.select({ edition_id: table.edition_id, total: count() }).from(table)
      .where(inArray(table.edition_id, editionIds)).groupBy(table.edition_id);
    return new Map(rows.map((row) => [Number(row.edition_id), Number(row.total)]));
  };
  const [playerCounts, teamCounts, matchCounts, roundRows, staffRows] = await Promise.all([
    countBy(players),
    countBy(teams),
    countBy(matches),
    db.select({
      edition_id: sql<number>`coalesce(${divisions.edition_id}, ${phases.edition_id})`.mapWith(Number),
      name: rounds.name,
      settings: rounds.settings,
    }).from(rounds)
      .leftJoin(phases, eq(phases.id, rounds.phase_id))
      .leftJoin(divisions, eq(divisions.id, rounds.division_id))
      .where(or(inArray(divisions.edition_id, editionIds), inArray(phases.edition_id, editionIds)))
      .orderBy(asc(rounds.index)),
    db.select({
      edition_id: staffMembers.edition_id,
      user_id: staffMembers.user_id,
      roles: staffMembers.roles,
      username: users.username,
      avatarUrl: users.avatarUrl,
    }).from(staffMembers)
      .innerJoin(users, eq(users.id, staffMembers.user_id))
      .where(and(inArray(staffMembers.edition_id, editionIds), eq(staffMembers.active, true))),
  ]);
  return {
    players: playerCounts,
    teams: teamCounts,
    matches: matchCounts,
    rounds: groupBy(roundRows, (row) => row.edition_id),
    staff: groupBy(staffRows, (row) => row.edition_id),
  };
}

export async function buildTournamentCards(
  db: Database,
  input: { tournament_ids?: number[]; edition_ids?: number[] },
  options?: { includeDrafts?: boolean; allowWithoutEdition?: boolean },
) {
  const includeDrafts = options?.includeDrafts ?? false;
  const allowWithoutEdition = options?.allowWithoutEdition ?? false;
  const tournamentIds = input.tournament_ids ?? [];
  const editionIds = input.edition_ids ?? [];
  if (tournamentIds.length + editionIds.length === 0) return [];
  if (tournamentIds.length + editionIds.length > 80) throw DomainError.invalid('max 80 ids per request');

  const preferredByTournament = new Map<number, number>();
  if (editionIds.length > 0) {
    const editionRows = await db.select({ id: editions.id, tournament_id: editions.tournament_id }).from(editions).where(inArray(editions.id, editionIds));
    for (const row of editionRows) preferredByTournament.set(row.tournament_id, row.id);
    for (const row of editionRows) {
      if (!tournamentIds.includes(row.tournament_id)) tournamentIds.push(row.tournament_id);
    }
  }

  if (tournamentIds.length === 0) return [];
  const [tournamentRows, editionRows] = await Promise.all([
    db.select().from(tournaments).where(inArray(tournaments.id, tournamentIds)),
    db.select().from(editions).where(and(
      inArray(editions.tournament_id, tournamentIds),
      includeDrafts ? undefined : sql`${editions.status} <> 'draft'`,
    )),
  ]);
  const editionsByTournament = groupBy(editionRows, (row) => row.tournament_id);
  const featured = new Map(tournamentRows.map((tournament) => [
    tournament.id,
    pickFeaturedEdition(editionsByTournament.get(tournament.id) ?? [], preferredByTournament.get(tournament.id)),
  ]));
  const details = await loadCardDetails(
    db,
    [...featured.values()].flatMap((edition) => (edition ? [edition.id] : [])),
  );

  const cards = [];
  for (const tournament of tournamentRows) {
    const edition = featured.get(tournament.id);
    const editionCount = editionsByTournament.get(tournament.id)?.length ?? 0;
    if (!edition) {
      if (!allowWithoutEdition) continue;
      const brand = pickTournamentBrandAssets(tournament);
      const tournamentSettings = asObject(tournament.settings);
      cards.push({
        id: tournament.id,
        tournament_id: tournament.id,
        edition_id: null,
        edition_count: editionCount,
        name: tournament.name,
        short_name: tournament.shortName,
        edition_name: null,
        icon: brand.icon,
        cover: brand.cover,
        banner: brand.banner,
        favicon: brand.favicon,
        is_verified: false,
        format: '',
        status: 'draft',
        gamemode: null,
        team_size: null,
        min_rank: null,
        max_rank: null,
        registration_opens_at: null,
        registration_closes_at: null,
        starts_at: null,
        ends_at: null,
        current_round: '',
        current_round_status: '',
        players: 0,
        teams: 0,
        matches: 0,
        guild_id: tournament.guild_id,
        staff: [],
        staff_count: 0,
        active: tournament.active,
        settings: {
          language: readTournamentLanguage(tournamentSettings),
          colors: asObject(tournamentSettings.colors),
          theme: asObject(tournamentSettings.theme),
          ...(tournamentSettings.background != null
            ? { background: tournamentSettings.background }
            : {}),
        },
      });
      continue;
    }

    const roundRows = details.rounds.get(edition.id) ?? [];
    const roundStatus = (round: { settings: unknown }) => String(asObject(round.settings).status ?? '');
    const current = roundRows.find((round) => roundStatus(round) === 'ongoing')
      ?? roundRows.find((round) => ['', 'upcoming', 'pending'].includes(roundStatus(round)));

    const rankedStaff = rankStaffForCard(details.staff.get(edition.id) ?? []);

    const settings = asObject(tournament.settings);
    const editionSettings = asObject(edition.settings);
    // Brand media comes from the tournament (live editions) or the edition snapshot
    // (`settings.branding`, written on -> completed). Portal edition uploads do not feed cards.
    const portal = asObject(edition.portal);
    const { icon, cover, banner, favicon } = resolveEditionBrandMedia({
      status: edition.status,
      editionSettings: edition.settings,
      tournament,
    });
    cards.push({
      id: tournament.id,
      tournament_id: tournament.id,
      edition_id: edition.id,
      edition_count: editionCount,
      name: tournament.name,
      short_name: tournament.shortName,
      edition_name: edition.name,
      icon,
      cover,
      banner,
      favicon,
      brand_color: resolveEditionBrandColor({
        status: edition.status,
        editionSettings: edition.settings,
        tournament,
      }),
      is_verified: settings.verified === true || settings.is_verified === true
        || editionSettings.verified === true || editionSettings.is_verified === true
        || portal.verified === true || portal.is_verified === true,
      format: String(editionSettings.format ?? settings.format ?? ''),
      status: edition.status,
      gamemode: edition.gamemode,
      team_size: edition.teamSize,
      min_rank: edition.minRank,
      max_rank: edition.maxRank,
      countries: Array.isArray(edition.countries) ? edition.countries : [],
      timezone: String(editionSettings.timezone ?? settings.timezone ?? "UTC"),
      registration_opens_at: edition.registrationOpensAt?.toISOString?.() ?? edition.registrationOpensAt ?? null,
      registration_closes_at: edition.registrationClosesAt?.toISOString?.() ?? edition.registrationClosesAt ?? null,
      starts_at: edition.startsAt?.toISOString?.() ?? edition.startsAt ?? null,
      ends_at: edition.endsAt?.toISOString?.() ?? edition.endsAt ?? null,
      current_round: current?.name ?? '',
      current_round_status: current ? String(asObject(current.settings).status ?? '') : '',
      players: details.players.get(edition.id) ?? 0,
      teams: details.teams.get(edition.id) ?? 0,
      matches: details.matches.get(edition.id) ?? 0,
      guild_id: tournament.guild_id,
      staff: rankedStaff.people,
      staff_count: rankedStaff.total,
      active: tournament.active,
      // Hub/portal theme cascade reads tournament.settings.colors / theme from the card.
      settings: {
        language: readTournamentLanguage(settings),
        colors: asObject(settings.colors),
        theme: asObject(settings.theme),
        ...(settings.background != null ? { background: settings.background } : {}),
      },
    });
  }
  return cards;
}

export async function listTournamentDivisionsPublic(db: Database, editionId: number) {
  return db.select().from(divisions)
    .where(and(eq(divisions.edition_id, editionId), eq(divisions.active, true)))
    .orderBy(asc(divisions.name));
}

/** V1 has no tryouts; kept as an empty compatibility response for old clients. */
export async function listTournamentTryoutsPublic(_db: Database, _editionId: number) {
  return [] as Array<Record<string, unknown>>;
}

async function legacyListTournamentTryoutsPublic(db: Database, tournamentId: number) {
  const rows = await db.select({ edition: editions })
    .from(editions)
    .innerJoin(phases, eq(phases.edition_id, editions.id))
    .where(and(
      eq(editions.tournament_id, tournamentId),
      eq(phases.type, 'tryout'),
    ))
    .orderBy(desc(editions.index));
  const [tournament] = await db.select().from(tournaments).where(eq(tournaments.id, tournamentId)).limit(1);
  const seen = new Set<number>();
  return rows.map((row) => row.edition).filter((edition) => {
    if (seen.has(edition.id)) return false;
    seen.add(edition.id);
    return true;
  }).map((edition) => ({
    ...edition,
    brand: {
      ...resolveEditionBrandMedia({
        status: edition.status,
        editionSettings: edition.settings,
        tournament: tournament ?? {},
      }),
      color: resolveEditionBrandColor({
        status: edition.status,
        editionSettings: edition.settings,
        tournament: tournament ?? {},
      }),
    },
  }));
}

export async function listFreeAgentsPublic(db: Database, editionId: number) {
  return db.select().from(players)
    .where(and(eq(players.edition_id, editionId), sql`${players.team_id} is null`))
    .orderBy(asc(players.createdAt));
}

/** Editions where the user is active staff and/or a registered player (one card per edition). */
export async function listMyTournamentCards(db: Database, userId: string) {
  const uid = parseUserId(userId);
  if (!uid) return [];
  const staffRows = await db
    .select({ edition_id: staffMembers.edition_id, roles: staffMembers.roles })
    .from(staffMembers)
    .where(and(eq(staffMembers.user_id, uid), eq(staffMembers.active, true)));

  const playerRows = await db
    .select({ edition_id: players.edition_id })
    .from(players)
    .where(eq(players.user_id, uid));

  const staffEditions = new Set<number>();
  const staffRolesByEdition = new Map<number, Set<string>>();
  for (const row of staffRows) {
    if (row.edition_id == null) continue;
    staffEditions.add(row.edition_id);
    const set = staffRolesByEdition.get(row.edition_id) ?? new Set<string>();
    if (Array.isArray(row.roles)) {
      for (const role of row.roles) {
        if (typeof role === 'string' && role.trim()) set.add(role.trim());
      }
    }
    staffRolesByEdition.set(row.edition_id, set);
  }
  const playerEditions = new Set(
    playerRows.map((row) => row.edition_id).filter((id): id is number => id != null),
  );
  const editionIds = [...new Set([...staffEditions, ...playerEditions])];
  if (editionIds.length === 0) return [];

  // One card per involved edition (buildTournamentCards prefers that edition for its tournament).
  const built = await Promise.all(editionIds.map((editionId) => buildTournamentCards(
    db,
    { edition_ids: [editionId] },
    { includeDrafts: true },
  )));
  const cards = [];
  for (const [index, editionId] of editionIds.entries()) {
    const card = built[index]?.[0];
    if (!card || card.edition_id == null) continue;
    const isStaff = staffEditions.has(editionId);
    const isPlayer = playerEditions.has(editionId);
    const involvement =
      isStaff && isPlayer ? 'both' : isStaff ? 'staff' : 'player';
    cards.push({
      ...card,
      id: editionId,
      edition_id: editionId,
      involvement,
      is_staff: isStaff,
      is_player: isPlayer,
      staff_roles: [...(staffRolesByEdition.get(editionId) ?? [])],
    });
  }
  return cards;
}
