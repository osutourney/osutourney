import {
  pickTournamentBrandAssets,
  resolveEditionBrandColor,
  resolveEditionBrandMedia,
} from '@osutourney/contracts/branding';
import { parseUserId } from '@osutourney/contracts/ids';
import { asRecord } from '@osutourney/contracts/json';
import { rankStaffForCard } from '@osutourney/rules/staff-card';
import { readTournamentLanguage } from '@osutourney/rules/tournament-language';
import type { DirectoryEditionRecord, TournamentDirectoryReader } from '../domain/tournament-directory.js';
import { DomainError } from '@osutourney/domain-kit';
import { readEditionSettings } from '@osutourney/contracts/stored-edition-settings';
import { readTournamentSettings } from '@osutourney/contracts/stored-tournament-settings';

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
  const own = readEditionSettings(editionSettings).timezone;
  const inherited = readTournamentSettings(tournamentSettings).timezone;
  const value = typeof own === 'string' && own.trim() ? own.trim() : typeof inherited === 'string' ? inherited.trim() : '';
  return value || 'UTC';
}

function directoryCountries(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => String(item).trim().toUpperCase()).filter(Boolean);
}

function featuredMatchesFilters(
  edition: DirectoryEditionRecord,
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

async function featuredEditionsByTournament(reader: TournamentDirectoryReader, tournamentIds: number[]) {
  const picked = new Map<number, DirectoryEditionRecord>();
  if (tournamentIds.length === 0) return picked;
  const rows = await reader.listEditions(tournamentIds, { includeDrafts: false });
  const grouped = new Map<number, DirectoryEditionRecord[]>();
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

export async function searchTournamentsPublic(reader: TournamentDirectoryReader, input: DirectorySearch) {
  const limit = Math.min(input.limit ?? 20, 200);
  const requestedPage = Math.max(input.page ?? 1, 1);
  const tournamentRows = await reader.listPublicTournaments({ guild_id: input.guild_id, name: input.name });
  const featured = await featuredEditionsByTournament(reader, tournamentRows.map((row) => row.id));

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

type EditionRow = DirectoryEditionRecord;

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
async function loadCardDetails(reader: TournamentDirectoryReader, editionIds: number[]) {
  if (editionIds.length === 0) {
    return { players: new Map<number, number>(), teams: new Map<number, number>(), matches: new Map<number, number>(), activity: new Map<number, { finished: number; live: number; nextAt: Date | null }>(), rounds: new Map<number, never[]>(), staff: new Map<number, never[]>() };
  }
  const [playerCounts, teamCounts, matchCounts, roundRows, staffRows, activity] = await Promise.all([
    reader.countByEdition('players', editionIds),
    reader.countByEdition('teams', editionIds),
    reader.countByEdition('matches', editionIds),
    reader.listEditionRounds(editionIds),
    reader.listActiveStaff(editionIds),
    reader.matchActivity(editionIds),
  ]);
  return {
    players: playerCounts,
    teams: teamCounts,
    matches: matchCounts,
    activity,
    rounds: groupBy(roundRows, (row) => row.edition_id),
    staff: groupBy(staffRows, (row) => row.edition_id),
  };
}

export async function buildTournamentCards(
  reader: TournamentDirectoryReader,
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
    const editionRows = await reader.listEditionOwners(editionIds);
    for (const row of editionRows) preferredByTournament.set(row.tournament_id, row.id);
    for (const row of editionRows) {
      if (!tournamentIds.includes(row.tournament_id)) tournamentIds.push(row.tournament_id);
    }
  }

  if (tournamentIds.length === 0) return [];
  const [tournamentRows, editionRows] = await Promise.all([
    reader.listTournaments(tournamentIds),
    reader.listEditions(tournamentIds, { includeDrafts }),
  ]);
  const editionsByTournament = groupBy(editionRows, (row) => row.tournament_id);
  const featured = new Map(tournamentRows.map((tournament) => [
    tournament.id,
    pickFeaturedEdition(editionsByTournament.get(tournament.id) ?? [], preferredByTournament.get(tournament.id)),
  ]));
  const details = await loadCardDetails(
    reader,
    [...featured.values()].flatMap((edition) => (edition ? [edition.id] : [])),
  );

  const cards = [];
  for (const tournament of tournamentRows) {
    const edition = featured.get(tournament.id);
    const editionCount = editionsByTournament.get(tournament.id)?.length ?? 0;
    if (!edition) {
      if (!allowWithoutEdition) continue;
      const brand = pickTournamentBrandAssets(tournament);
      const tournamentSettings = readTournamentSettings(tournament.settings);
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
        is_verified: tournament.verifiedAt != null,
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
        main_guild_id: tournament.main_guild_id,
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

    const settings = readTournamentSettings(tournament.settings);
    const editionSettings = readEditionSettings(edition.settings);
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
      is_verified: tournament.verifiedAt != null,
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
      matches_finished: details.activity.get(edition.id)?.finished ?? 0,
      matches_live: details.activity.get(edition.id)?.live ?? 0,
      next_match_at: details.activity.get(edition.id)?.nextAt?.toISOString() ?? null,
      rounds: roundRows.length,
      rounds_completed: roundRows.filter((round) => ['completed', 'finished'].includes(roundStatus(round))).length,
      main_guild_id: tournament.main_guild_id,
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

/** V1 has no tryouts; kept as an empty compatibility response for old clients. */
export async function listTournamentTryoutsPublic(_editionId: number) {
  return [] as Array<Record<string, unknown>>;
}

/** Editions where the user is active staff and/or a registered player (one card per edition). */
export async function listMyTournamentCards(reader: TournamentDirectoryReader, userId: string) {
  const uid = parseUserId(userId);
  if (!uid) return [];
  const staffRows = await reader.listStaffInvolvement(uid);
  const playerRows = await reader.listPlayerInvolvement(uid);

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
    reader,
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
