import { groupSiteNav } from '@osutourney/rules/site-nav-groups';
import { listUsers } from '@osutourney/identity';
import { competitionSources } from '@osutourney/wiring';
import { editionRepository } from './edition-repository.js';
import { communitySources } from '../community/community-sources.js';
import {
  BBX_CONTEXT_VERSION,
  BBX_EDITION_VIEWS,
  type BbxEditionContext,
  type BbxEditionContextQuery,
  type BbxLng,
  type BbxSource,
  type BbxTournamentContext,
} from '@osutourney/contracts/bbx-context';
import { resolveEditionBrandColor, resolveEditionBrandMedia } from '@osutourney/contracts/branding';
import { enabledEditionSections, resolveEditionModules } from '@osutourney/rules/edition-modules';
import { editionTeamFormation, editionTeamSize, isRegistrationOpen } from '@osutourney/rules/edition-registration';
import { readMatchMeta } from '@osutourney/contracts/match-meta';
import { readRosterRules } from '@osutourney/rules/roster-rules';
import { type SiteBundleSource } from '@osutourney/contracts/site-view-bundles';
import { STAFF_APPLY_ROLES } from '@osutourney/rules/staff-card';
import { readTournamentLanguage } from '@osutourney/rules/tournament-language';
import { listMatchGameScores } from '@osutourney/competition';
import { listEditionDivisions, readTournament } from '@osutourney/tournament';
import {
  createSitePageRepository,
  getEditionViewer,
  listSitePages,
  listVisibleEditionsByTournament,
} from '@osutourney/edition';
import { hasPublicDraft, listSitePlayers } from '@osutourney/roster';
import { DomainError } from '@osutourney/domain-kit';
import { CommunityService, createCommunityStore } from '@osutourney/community';
import { type StatsService } from '@osutourney/stats';
import { buildSiteBracketsBundle } from '../competition/build-site-brackets-bundle.js';
import {
  buildFilters,
  filterRows,
  groupLobbies,
  groupMatches,
  listParams,
  paginate,
  sortByProximity,
  type ListQuery,
} from './bbx-lists.js';
import { buildSiteBundle, type SiteBundleDeps } from './build-site-bundle.js';
import {
  type Row,
  str,
  int,
  record,
  contextTimeZone,
  formatWhen,
  formatRank,
  flagUrl,
  formatMods,
  formatNumber,
  formatAccuracy,
  statusBlock,
  type BbxMapContext,
  listOf,
  slotCounts,
  editionSlotColors,
} from './bbx-map-shared.js';
import {
  editionBaseUrl,
  mapRound,
  mapMatch,
  mapPlayer,
  mapTeamWithPlayers,
  mapStaff,
  mapMappool,
  mapLobby,
} from './bbx-map-entities.js';
import { mapEvents } from './bbx-map-events.js';
import {
  mapGames, matchTotals,
  mapRundown,
  mapStandings,
  mapBrackets,
  mapMvpRounds,
  mapStatsPlayers,
} from './bbx-map-results.js';
import { buildStats } from './bbx-build-stats.js';
import { buildRegistration, mapFormat, rankRange } from './bbx-map-format.js';
import { readEditionSettings } from '@osutourney/contracts/stored-edition-settings';
import { readTournamentSettings } from '@osutourney/contracts/stored-tournament-settings';
export { type BbxMeDeps, screeningClosedKey, mapScreening, buildBbxMe } from './bbx-build-me.js';
export { buildRegistration, editionRosterMin, mapRequirements, mapMatchRules, mapFormat } from './bbx-map-format.js';
export { type BbxStatsQuery, buildStats } from './bbx-build-stats.js';
export { mapGames, mapRundown, mapStandings, mapGroupRows, groupZones, bracketSides, mapBrackets, mapMvpRounds, mapStatsPlayers } from './bbx-map-results.js';
export { editionBaseUrl, mapRound, mapMatch, mapTeam, mapPlayer, mapTeamWithPlayers, mapStaff, mapBeatmap, mapMappool, mapLobby } from './bbx-map-entities.js';
export { contextTimeZone, formatWhen, formatRank, flagUrl, formatMods, formatNumber, formatAccuracy, statusBlock, type BbxMapContext, slotCounts } from './bbx-map-shared.js';

/** Public site segment of each view (detail views live under their list). */
const VIEW_SEGMENTS: Partial<Record<BbxEditionContextQuery['view'], string>> = {
  schedule: 'schedule', events: 'events', matches: 'matches', standings: 'standings', brackets: 'brackets',
  groups: 'groups', teams: 'teams', players: 'players', staff: 'staff', mappools: 'mappools',
  rounds: 'rounds', lobbies: 'lobbies', stats: 'stats', free_agents: 'free-agents',
  register: 'register', screening: 'screening', my_team: 'my-team',
};

/** Site-bundle sources a set of bbx sources needs (detail views reuse the lists). */
export function bundleSourcesFor(sources: BbxSource[]): SiteBundleSource[] {
  const need = new Set<SiteBundleSource>();
  for (const source of sources) {
    if (source === 'rounds' || source === 'mappools' || source === 'mappool' || source === 'lobbies') need.add('rounds');
    if (source === 'matches' || source === 'match') {
      need.add('matches');
      need.add('rounds');
      need.add('teams');
    }
    if (source === 'teams' || source === 'team' || source === 'players' || source === 'player') need.add('teams');
    if (source === 'team' || source === 'player' || source === 'highlights') {
      need.add('matches');
      need.add('rounds');
      need.add('teams');
    }
    if (source === 'staff') need.add('staff');
    if (source === 'mappools' || source === 'mappool') need.add('mappools');
    if (source === 'lobbies') need.add('lobbies');
    if (source === 'standings') need.add('ladder');
    if (source === 'format') {
      need.add('rounds');
      need.add('mappools');
    }
  }
  return [...need];
}

const staffRoleRank = (role: string) => {
  const index = (STAFF_APPLY_ROLES as readonly string[]).indexOf(role === 'admin' ? 'co_host' : role);
  return index < 0 ? STAFF_APPLY_ROLES.length : index;
};

/** Staff by their first role (hosts first), so pages of staff keep the groups together. */
export function sortStaff(staff: ReturnType<typeof mapStaff>[]) {
  const rank = (person: ReturnType<typeof mapStaff>) =>
    Math.min(STAFF_APPLY_ROLES.length, ...person.roles.map(staffRoleRank));
  return [...staff].sort((a, b) => rank(a) - rank(b));
}

/** Staff by role, hosts first, as the static staff page grouped them. */
export function mapStaffGroups(staff: ReturnType<typeof mapStaff>[]) {
  const order = STAFF_APPLY_ROLES as readonly string[];
  const roleKey = (role: string) => (role === 'admin' ? 'co_host' : role);
  const labelKey = (role: string) => (order.includes(role) ? `edition.staffRoles.${role}` : 'edition.staffRoleOther');
  const rolesOf = (person: ReturnType<typeof mapStaff>) =>
    [...new Set(person.roles.map(roleKey))].map((key) => ({ role: key, labelKey: labelKey(key), label: null }));
  const groups = new Map<string, ReturnType<typeof mapStaff>[]>();
  for (const person of staff) {
    for (const role of person.roles.length ? person.roles : ['other']) {
      const key = roleKey(role);
      groups.set(key, [...(groups.get(key) ?? []), person]);
    }
  }
  return [...groups.entries()]
    .sort(([a], [b]) => staffRoleRank(a) - staffRoleRank(b) || a.localeCompare(b))
    .map(([role, people]) => ({
      role,
      labelKey: labelKey(role),
      label: null,
      people: people.map((person) => ({
        ...person,
        roleList: rolesOf(person),
        otherRoles: rolesOf(person).filter((other) => other.role !== role),
      })),
    }));
}

type MatchBlock = ReturnType<typeof mapMatch>;

/** Live now, the next six and the last six results (home page). */
export function mapHighlights(matches: MatchBlock[], now: Date = new Date(), teams = 0) {
  const sorted = sortByProximity(matches, (match) => match.scheduledAt?.at, now);
  return {
    live: sorted.filter((match) => match.isLive),
    upcoming: sorted.filter((match) => !match.isLive && !match.isFinished).slice(0, 6),
    recent: sorted.filter((match) => match.isFinished).slice(0, 6),
    counts: { teams, matches: matches.length },
  };
}

/** Case-insensitive search over the visible names of a list row. */
export function matchesSearch(q: string | undefined, ...names: Array<string | null | undefined>): boolean {
  if (!q) return true;
  const needle = q.toLocaleLowerCase();
  return names.some((name) => name?.toLocaleLowerCase().includes(needle));
}

/* ------------------------------------------------------------ data loading */

export type BbxContextDeps = SiteBundleDeps & { frontendUrl: string; stats: StatsService };

function editionLivePace(edition: Row): boolean {
  return readEditionSettings(edition.settings).structure?.pace === 'live';
}

const GAMEMODE_LABELS: Record<string, string> = { osu: 'osu!', taiko: 'taiko', fruits: 'catch', mania: 'mania' };

/** Extras of an edition card on the tournament page: short facts, dates and staff. */
export function mapEditionCard(edition: Row, lng: BbxLng, timeZone: string) {
  const mode = str(edition.gamemode);
  const size = int(edition.teamSize);
  const day = (value: unknown) => {
    const date = value == null ? null : new Date(value as string | Date);
    if (!date || Number.isNaN(date.getTime())) return null;
    return new Intl.DateTimeFormat(lng, { dateStyle: 'medium', timeZone }).format(date);
  };
  const staff = listOf(edition.staff).map((person) => ({
    name: str(person.name) ?? '', avatarUrl: str(person.avatar), role: str(person.role),
  })).filter((person) => person.name);
  return {
    facts: [mode ? GAMEMODE_LABELS[mode] ?? mode : null, size ? `${size}v${size}` : null, rankRange(int(edition.minRank), int(edition.maxRank))]
      .filter((fact): fact is string => fact != null),
    datesLabel: [day(edition.startsAt), day(edition.endsAt)].filter(Boolean).join(' - ') || null,
    staff,
    staffMore: Math.max(0, (int(edition.staff_count) ?? 0) - staff.length),
  };
}

function editionBlock(edition: Row, tournament: Row, base: string, lng: BbxLng, timeZone: string, now: Date) {
  const media = resolveEditionBrandMedia({ status: edition.status, editionSettings: edition.settings, tournament });
  const color = resolveEditionBrandColor({ status: edition.status, editionSettings: edition.settings, tournament });
  const teamSize = editionTeamSize(edition);
  const gamemode = str(edition.gamemode);
  return {
    id: int(edition.id) ?? 0,
    name: str(edition.name) ?? '',
    shortName: str(edition.shortName),
    description: str(edition.description),
    ...statusBlock('edition', str(edition.status) ?? 'draft'),
    gamemode,
    teamSize: int(edition.teamSize),
    livePace: editionLivePace(edition),
    formatLabel: [teamSize ? `${teamSize}v${teamSize}` : null, gamemode?.toUpperCase()].filter(Boolean).join(' · ') || null,
    teamFormation: editionTeamFormation(edition),
    registrationOpen: isRegistrationOpen(edition, now.getTime()),
    coverUrl: media.cover ?? media.banner ?? media.icon,
    registrationOpensAt: formatWhen(edition.registrationOpensAt, lng, timeZone),
    registrationClosesAt: formatWhen(edition.registrationClosesAt, lng, timeZone),
    startsAt: formatWhen(edition.startsAt, lng, timeZone),
    endsAt: formatWhen(edition.endsAt, lng, timeZone),
    bannerUrl: media.banner ?? media.cover,
    logoUrl: media.icon,
    color: typeof color === 'string' ? color : null,
    href: base,
  };
}

function tournamentBlock(tournament: Row, frontendUrl: string, lng: BbxLng) {
  const id = int(tournament.id) ?? 0;
  return {
    id,
    name: str(tournament.name) ?? '',
    shortName: str(tournament.shortName),
    logoUrl: str(tournament.logoUrl),
    href: `${frontendUrl.replace(/\/+$/, '')}/${lng}/tournaments/${id}`,
  };
}

/**
 * Edition context for a `.bbx` view. Drafts are never served (`getEditionViewer` hides them)
 * unless `drafts` is set (staff preview, never cached).
 * The `me` block is added by the controller, outside the shared cache.
 */
export async function buildBbxEditionContext(
  deps: BbxContextDeps,
  editionId: number,
  query: BbxEditionContextQuery,
  now: Date = new Date(),
  drafts = false,
): Promise<BbxEditionContext> {
  const { view } = query;
  const manifest = BBX_EDITION_VIEWS[view];
  const viewer = await getEditionViewer(editionRepository(deps.dbRead, deps.dbWrite), editionId, {
    includeDrafts: drafts,
    canViewDrafts: drafts,
  }) as Row & { tournament: Row };
  const tournament = viewer.tournament;
  const tournamentId = int(tournament.id) ?? 0;
  // The tournament language writes the page; links keep the locale segment the visitor is on.
  const lng = readTournamentLanguage(tournament.settings) ?? query.lng;
  const base = editionBaseUrl(deps.frontendUrl, query.lng, tournamentId, editionId);

  const timeZone = contextTimeZone(tournament.settings, viewer.settings);

  const bundleSources = bundleSourcesFor(manifest.sources);
  const wantsPlayers = manifest.sources.some((s) => s === 'players' || s === 'player' || s === 'team' || s === 'teams');
  const sources = new Set(manifest.sources);
  const modules = resolveEditionModules(viewer);
  const wantsStats = sources.has('stats') && (view === 'stats' || modules.stats !== false);
  const [bundle, playerRows, divisionRows, pages, bracketsBundle] = await Promise.all([
    bundleSources.length
      ? buildSiteBundle(deps, editionId, { sourcesRaw: bundleSources.join(',') })
      : Promise.resolve(null),
    wantsPlayers ? listSitePlayers(deps.dbRead, editionId, listUsers) : Promise.resolve([]),
    listEditionDivisions(deps.dbRead, editionId),
    listSitePages(createSitePageRepository(deps.dbRead, deps.dbWrite), { tournamentId, editionId }, { publishedOnly: true }),
    sources.has('brackets') ? buildSiteBracketsBundle(deps, editionId) : Promise.resolve(null),
  ]);

  const rows = (value: unknown) => (Array.isArray(value) ? value as Row[] : []);
  const byId = (list: Row[]) => new Map(list.map((row) => [Number(row.id), row]));
  const teamRows = rows(bundle?.teams).length ? rows(bundle?.teams) : rows(bracketsBundle?.teams);
  const roundRows = rows(bundle?.rounds).length ? rows(bundle?.rounds) : rows(bracketsBundle?.rounds);
  const ctx: BbxMapContext = {
    lng,
    base,
    teams: byId(teamRows),
    rounds: byId(roundRows),
    editionStatus: str(viewer.status) ?? 'draft',
    now,
    editionSettings: viewer.settings,
    timeZone,
    slotColors: editionSlotColors(viewer.settings),
    mappools: rows(bundle?.mappools),
  };
  if (modules.community && (sources.has('mappools') || sources.has('mappool'))) {
    ctx.poolRatings = await new CommunityService(createCommunityStore(deps), {}, communitySources(deps.dbRead)).ratings('mappool_review', ctx.mappools!.map((pool) => String(pool.id)));
  }

  const activeKey = view.endsWith('_detail') ? view.replace(/_detail$/, 's').replace('matchs', 'matches') : view;
  const hasDraft = editionTeamFormation(viewer) === 'staff' && await hasPublicDraft(deps.dbRead, editionId);
  const nav = [
    ...enabledEditionSections(modules, pages).map((section) => ({
      key: section.key,
      labelKey: section.labelKey as string,
      label: null,
      href: section.segment ? `${base}/${section.segment}` : base,
      active: section.key === activeKey,
    })),
    ...(hasDraft ? [{
      key: 'draft', labelKey: 'edition.captainDraft', label: null, href: `${base}/draft`, active: false,
    }] : []),
    ...pages.filter((page) => !page.viewKey && page.published).map((page) => ({
      key: `page:${page.slug}`,
      labelKey: null,
      label: page.title,
      href: `${base}/pages/${encodeURIComponent(page.slug)}`,
      active: false,
    })),
  ];

  const context: BbxEditionContext = {
    contextVersion: BBX_CONTEXT_VERSION,
    view,
    lng,
    generatedAt: now.toISOString(),
    tournament: tournamentBlock(tournament, deps.frontendUrl, query.lng),
    edition: editionBlock(viewer, tournament, base, lng, timeZone, now),
    divisions: divisionRows.map((row) => ({ id: row.id, name: row.name, slug: row.slug ?? null, color: row.color ?? null })),
    nav,
    navGroups: groupSiteNav(nav).map((group) => ({ ...group, label: null })),
  };

  const lists: Partial<Record<BbxSource, unknown[]>> = {};
  const rounds = rows(bundle?.rounds).map((row) => mapRound(row, ctx));
  const roundsByProximity = sortByProximity(
    rounds,
    (round) => (round.isFinished ? round.endsAt ?? round.startsAt : round.startsAt)?.at,
    now,
  );
  // In the other views rounds are only a lookup list: they keep the order of play.
  if (sources.has('rounds')) lists.rounds = view === 'rounds' ? roundsByProximity : rounds;
  const q = query.q;
  const visibleMatches = () => sortByProximity(
    rows(bundle?.matches)
      .filter((row) => !readMatchMeta(row.result).hidden)
      .map((row) => mapMatch(row, ctx)),
    (match) => match.scheduledAt?.at,
    now,
  );
  if (sources.has('matches')) {
    lists.matches = visibleMatches()
      .filter((match) => matchesSearch(q, match.home?.name, match.away?.name, match.roundName));
  }
  if (sources.has('events')) {
    const events = mapEvents(await createCommunityStore(deps).events.ofEdition(editionId), ctx);
    context.events = events;
    const upcoming = events.filter((event) => event.isUpcoming);
    // The events page lists them all; the others only the next ones.
    context.upcomingEvents = view === 'events' ? upcoming : upcoming.slice(0, 6);
    context.pastEvents = events.filter((event) => !event.isUpcoming);
  }
  if (sources.has('highlights')) context.highlights = mapHighlights(visibleMatches(), now, teamRows.length);
  if (sources.has('teams')) {
    lists.teams = rows(bundle?.teams)
      .map((row) => mapTeamWithPlayers(row, playerRows as Row[], ctx))
      .filter((team) => matchesSearch(q, team.name));
  }
  if (sources.has('players')) {
    const all = (playerRows as Row[]).map((row) => mapPlayer(row, ctx));
    lists.players = (manifest.freeAgentsOnly ? all.filter((player) => player.team == null) : all)
      .filter((player) => matchesSearch(q, player.username));
  }
  if (sources.has('staff')) {
    lists.staff = sortStaff(rows(bundle?.staff).map(mapStaff))
      .filter((person) => matchesSearch(q, person.username, ...person.roles));
  }
  if (sources.has('mappools')) {
    // Pools follow their rounds: the one being played first; pools without a round last.
    const position = new Map(roundsByProximity.map((round, index) => [round.id, index]));
    const rank = (roundId: number | null) => (roundId == null ? undefined : position.get(roundId)) ?? position.size;
    lists.mappools = rows(bundle?.mappools)
      .map((row) => mapMappool(row, ctx))
      .filter((pool) => matchesSearch(q, pool.name, pool.roundName, ...pool.beatmaps.flatMap((map) => [map.title, map.artist])))
      .sort((a, b) => rank(a.roundId) - rank(b.roundId));
  }
  if (sources.has('lobbies')) {
    lists.lobbies = sortByProximity(
      rows(bundle?.lobbies).map((row) => mapLobby(row, ctx)),
      (lobby) => lobby.scheduledAt?.at,
      now,
    ).filter((lobby) => matchesSearch(q, lobby.name, lobby.roundName, ...lobby.participants));
  }
  if (manifest.params?.includes('q')) context.query = { q: q ?? null };
  if (sources.has('standings')) context.standings = mapStandings(bundle?.ladderBoard, ctx, modules.multiDivision === true);
  if (bracketsBundle) {
    const segment = VIEW_SEGMENTS[view];
    Object.assign(context, mapBrackets(bracketsBundle, ctx, segment ? `${base}/${segment}` : base, query.bracket));
  }
  if (wantsStats) {
    if (!ctx.teams.size) ctx.teams = byId(await deps.roster.listTeamsByEdition(editionId) as Row[]);
    const stats = await buildStats(deps.stats, editionId, ctx, query, context.divisions);
    // The home page shows the MVPs of the latest round only.
    context.stats = view === 'home'
      ? { ...stats, mvp: stats.mvp.slice(-1).map((round) => ({ ...round, rows: round.rows.slice(0, 5) })) }
      : stats;
  }
  if (sources.has('format')) context.format = mapFormat(viewer, divisionRows, rows(bundle?.rounds), ctx);
  if (sources.has('registration')) context.registration = buildRegistration(viewer, now);

  if (manifest.paginated && lists[manifest.paginated]) {
    const segment = VIEW_SEGMENTS[view];
    const viewUrl = segment ? `${base}/${segment}` : base;
    const params = manifest.params ?? [];
    // Parameters the view does not take are ignored (`?status=` on teams…).
    const taken = Object.fromEntries(
      Object.entries(listParams(query)).filter(([name]) => (params as string[]).includes(name)),
    ) as ListQuery;
    context.filters = buildFilters(params, taken, viewUrl, {
      rounds,
      divisions: context.divisions,
      tiers: (readRosterRules(viewer.settings)?.tiers ?? []).map((tier) => tier.name),
    });
    const { items, pagination } = paginate(
      filterRows(lists[manifest.paginated] as object[], taken), query.page, viewUrl, taken, taken.limit,
    );
    lists[manifest.paginated] = items;
    context.pagination = pagination;
  }
  Object.assign(context, lists);
  if (sources.has('matches')) context.matchGroups = groupMatches(lists.matches as MatchBlock[], timeZone);
  if (sources.has('lobbies')) context.lobbyGroups = groupLobbies(lists.lobbies as ReturnType<typeof mapLobby>[], timeZone);
  if (sources.has('staff')) context.staffGroups = mapStaffGroups(lists.staff as ReturnType<typeof mapStaff>[]);

  if (manifest.entity) {
    const id = query.id;
    if (manifest.entity === 'match') {
      const row = rows(bundle?.matches).find((m) => Number(m.id) === id && !readMatchMeta(m.result).hidden);
      if (!row) context.match = null;
      else {
        const match = mapMatch(row, ctx);
        const scores = await listMatchGameScores(deps.dbRead, match.id, competitionSources);
        context.match = {
          ...match,
          totals: matchTotals(scores, match.home?.id ?? null, match.away?.id ?? null),
          games: mapGames(scores, match.home?.id ?? null, match.away?.id ?? null, ctx.slotColors),
          rundown: mapRundown(row, match.home?.name ?? 'TBD', match.away?.name ?? 'TBD', scores, ctx.slotColors),
        };
      }
    } else if (manifest.entity === 'team') {
      const row = id == null ? undefined : ctx.teams.get(id);
      context.team = row
        ? mapTeamWithPlayers(row, playerRows as Row[], ctx)
        : null;
      const { items, pagination } = paginate(
        row ? visibleMatches().filter((match) => match.home?.id === id || match.away?.id === id) : [],
        query.page,
        `${base}/teams/${id}`,
      );
      context.teamMatches = items;
      context.matchGroups = groupMatches(items, timeZone);
      context.pagination = pagination;
    } else if (manifest.entity === 'player') {
      const row = (playerRows as Row[]).find((p) => Number(p.id) === id);
      const player = row ? mapPlayer(row, ctx) : null;
      context.player = player;
      const teamId = player?.team?.id;
      const { items, pagination } = paginate(
        teamId == null ? [] : visibleMatches().filter((match) => match.home?.id === teamId || match.away?.id === teamId),
        query.page,
        `${base}/players/${id}`,
      );
      context.matchGroups = groupMatches(items, timeZone);
      context.pagination = pagination;
    } else {
      const row = rows(bundle?.mappools).find((m) => Number(m.id) === id);
      const pool = row ? mapMappool(row, ctx) : null;
      const { items, pagination } = paginate(pool?.beatmaps ?? [], query.page, `${base}/mappools/${id}`);
      context.mappool = pool ? { ...pool, beatmaps: items } : null;
      context.pagination = pagination;
    }
  }
  return context;
}

/** Tournament hub context (`home`): tournament block + its public editions. */
export async function buildBbxTournamentContext(
  deps: BbxContextDeps,
  tournamentId: number,
  urlLng: BbxLng,
  now: Date = new Date(),
): Promise<BbxTournamentContext> {
  const repo = editionRepository(deps.dbRead, deps.dbWrite);
  const list = await listVisibleEditionsByTournament(repo, tournamentId, {
    includeDrafts: false,
    canViewDrafts: false,
  }) as Row[];
  // What is running comes first (the hub leads with it), then the newest.
  list.sort((a, b) => Number(a.status === 'completed' || a.status === 'archived')
    - Number(b.status === 'completed' || b.status === 'archived') || Number(b.index) - Number(a.index));
  const tournament = await readTournament(deps.dbRead, tournamentId);
  if (!tournament) throw DomainError.notFound('Tournament not found');
  const settings = readTournamentSettings(tournament.settings);
  const lng = readTournamentLanguage(settings) ?? urlLng;
  const media = resolveEditionBrandMedia({ status: 'active', tournament });
  return {
    contextVersion: BBX_CONTEXT_VERSION,
    view: 'home',
    lng,
    generatedAt: now.toISOString(),
    tournament: {
      ...tournamentBlock(tournament as Row, deps.frontendUrl, urlLng),
      description: str(tournament.description),
      bannerUrl: media.banner ?? media.cover,
      isVerified: tournament.verifiedAt != null,
    },
    editions: list.map((edition) => {
      const timeZone = contextTimeZone(tournament.settings, edition.settings);
      const base = editionBaseUrl(deps.frontendUrl, urlLng, tournamentId, Number(edition.id));
      return {
        ...editionBlock(edition, tournament as Row, base, lng, timeZone, now),
        ...mapEditionCard(edition, lng, timeZone),
      };
    }),
  };
}
