import { z } from 'zod/v4';
import { editionViewKeySchema } from './site-pages.js';

/**
 * Data context for bbxlang sheets (`/bbx/*`): the data a `.bbx` view template renders with,
 * for the public site and for partner editors (Miliastry) that render with their own engine.
 *
 * Rules: values arrive **already formatted** (`…Label`, absolute `href`, image URLs), so a
 * template never computes. Labels that depend on the locale catalogs come as `labelKey`
 * (keys of the public site catalog) for the renderer to translate. Built from zod/v4 so
 * `GET /bbx/editions/:id/schema` can publish JSON Schema.
 */
export const BBX_CONTEXT_VERSION = 1;
/** Rows per page on paginated views (`?page=`). */
export const BBX_PAGE_SIZE = 20;
/** Page sizes a visitor can choose (`?limit=`). */
export const BBX_PAGE_SIZES = [20, 50, 100] as const;
/** bbxlang versions this context has been checked against. */
export const BBX_SUPPORTED_BBXLANG = '^0.8.0';

export const bbxSourceSchema = z.enum([
  'rounds', 'matches', 'teams', 'players', 'staff', 'mappools', 'lobbies',
  'match', 'team', 'player', 'mappool',
  'standings', 'brackets', 'stats', 'registration', 'highlights', 'format',
]);
export type BbxSource = z.infer<typeof bbxSourceSchema>;

/** Same keys as `editionViewKeySchema` (the static views a sheet can override). */
export const bbxEditionViewSchema = z.enum(editionViewKeySchema.options);
export type BbxEditionView = z.infer<typeof bbxEditionViewSchema>;

export type BbxViewManifest = {
  /** Context roots filled from data sources (besides the common blocks). */
  sources: BbxSource[];
  /**
   * Source cut into pages by `?page=` (`pagination` block present). In detail views the
   * long list of the entity: matches of a `team` or of a `player`'s team, beatmaps of a `mappool`.
   */
  paginated?: BbxSource;
  /** `?id=` names the entity of a detail view. */
  entity?: 'match' | 'team' | 'player' | 'mappool';
  /** Only the subset of players without a team. */
  freeAgentsOnly?: boolean;
  /** Needs the `me` block: the site renders it with the visitor's session, never cached. */
  personal?: boolean;
  /** Query parameters besides `lng`, `page` and `id` (`?bracket=`, `?round=`, `?q=`…). */
  params?: Array<'bracket' | 'round' | 'a' | 'b' | 'q' | 'status' | 'division' | 'tier' | 'limit'>;
  /** Realtime event prefixes after which the site renders the view again. */
  realtime?: string[];
};

/** Edition views → the sources each one gets. Same keys as `editionViewKeySchema`. */
export const BBX_EDITION_VIEWS: Record<BbxEditionView, BbxViewManifest> = {
  home: { sources: ['highlights', 'stats', 'format'], realtime: ['match', 'lobby', 'score'] },
  rules: { sources: ['format'], realtime: ['round'] },
  about: { sources: ['staff'] },
  schedule: { sources: ['matches', 'rounds'], paginated: 'matches', params: ['q', 'status', 'round', 'division', 'limit'], realtime: ['match', 'lobby'] },
  matches: { sources: ['matches', 'rounds'], paginated: 'matches', params: ['q', 'status', 'round', 'division', 'limit'], realtime: ['match', 'lobby', 'score'] },
  match_detail: { sources: ['match'], entity: 'match', realtime: ['match', 'lobby', 'score'] },
  standings: { sources: ['standings'], realtime: ['match', 'score'] },
  brackets: { sources: ['brackets'], params: ['bracket'], realtime: ['bracket', 'match', 'lobby', 'round'] },
  groups: { sources: ['brackets'], params: ['bracket'], realtime: ['bracket', 'match'] },
  teams: { sources: ['teams'], paginated: 'teams', params: ['q', 'division', 'limit'], realtime: ['team'] },
  team_detail: { sources: ['team'], entity: 'team', paginated: 'team', realtime: ['team', 'player', 'match'] },
  players: { sources: ['players'], paginated: 'players', params: ['q', 'division', 'tier', 'limit'], realtime: ['player'] },
  player_detail: { sources: ['player'], entity: 'player', paginated: 'player', realtime: ['player', 'match'] },
  staff: { sources: ['staff'], paginated: 'staff', params: ['q', 'limit'] },
  mappools: { sources: ['mappools'], paginated: 'mappools', params: ['q', 'limit'], realtime: ['mappool'] },
  mappool_detail: { sources: ['mappool'], entity: 'mappool', paginated: 'mappool', realtime: ['mappool'] },
  rounds: { sources: ['rounds', 'mappools'], paginated: 'rounds', params: ['status', 'division', 'limit'], realtime: ['round', 'mappool'] },
  lobbies: { sources: ['lobbies'], paginated: 'lobbies', params: ['q', 'status', 'round', 'division', 'limit'], realtime: ['lobby'] },
  stats: { sources: ['stats'], params: ['round', 'a', 'b'], realtime: ['match', 'round', 'score'] },
  free_agents: { sources: ['players'], paginated: 'players', freeAgentsOnly: true, params: ['q', 'division', 'tier', 'limit'], realtime: ['player'] },
  register: { sources: ['registration'], personal: true, realtime: ['player', 'team'] },
  screening: { sources: [], personal: true, realtime: ['screening'] },
  my_team: { sources: [], personal: true, realtime: ['team', 'player', 'match'] },
};

/** Context roots each source fills (most sources fill the root of the same name). */
export const BBX_SOURCE_ROOTS: Record<BbxSource, string[]> = {
  rounds: ['rounds'], matches: ['matches', 'matchGroups'], teams: ['teams'], players: ['players'],
  staff: ['staff', 'staffGroups'], mappools: ['mappools'], lobbies: ['lobbies', 'lobbyGroups'],
  match: ['match'], team: ['team', 'teamMatches', 'matchGroups'], player: ['player', 'matchGroups'], mappool: ['mappool'],
  standings: ['standings'], brackets: ['brackets', 'bracket', 'groups'], stats: ['stats'],
  registration: ['registration'], highlights: ['highlights'], format: ['format'],
};

/** Tournament hub views. */
export const bbxTournamentViewSchema = z.enum(['home']);
export type BbxTournamentView = z.infer<typeof bbxTournamentViewSchema>;

export const bbxLngSchema = z.enum(['es', 'en']);
export type BbxLng = z.infer<typeof bbxLngSchema>;

/** Where a match, lobby or round stands: the `?status=` filter, and the order of the lists. */
export const bbxListPhaseSchema = z.enum(['live', 'upcoming', 'finished']);
export type BbxListPhase = z.infer<typeof bbxListPhaseSchema>;

/** Only `view` and `lng` can fail: any other value that does not parse is ignored. */
export const bbxEditionContextQuerySchema = z.object({
  view: bbxEditionViewSchema,
  lng: bbxLngSchema.default('es'),
  page: z.coerce.number().int().min(1).max(10_000).default(1).catch(1),
  /** Entity id for detail views. */
  id: z.coerce.number().int().positive().optional().catch(undefined),
  /** Bracket shown by `brackets` / `groups` (the first one by default). */
  bracket: z.coerce.number().int().positive().optional().catch(undefined),
  /** Round of `stats`, `matches`, `schedule` and `lobbies` (all by default). */
  round: z.coerce.number().int().positive().optional().catch(undefined),
  /** List filters. */
  status: bbxListPhaseSchema.optional().catch(undefined),
  division: z.coerce.number().int().positive().optional().catch(undefined),
  /** Name of a tier of the edition (`settings.rosterRules`). */
  tier: z.string().trim().max(12).optional().catch(undefined).transform((value) => value || undefined),
  /** Rows per page of list views (`BBX_PAGE_SIZE` by default). */
  limit: z.coerce.number().int().min(1).max(100).optional().catch(undefined),
  /** Teams compared head to head in `stats`. */
  a: z.coerce.number().int().positive().optional().catch(undefined),
  b: z.coerce.number().int().positive().optional().catch(undefined),
  /** Search in list views (name, username, teams of a match). */
  q: z.string().optional().transform((value) => value?.trim().slice(0, 64) || undefined),
  /** `1`: staff preview of a draft edition (needs a session with dashboard access; never cached). */
  preview: z.enum(['1', 'true']).optional().catch(undefined),
});
export type BbxEditionContextQuery = z.infer<typeof bbxEditionContextQuerySchema>;

export const bbxTournamentContextQuerySchema = z.object({
  view: bbxTournamentViewSchema.default('home'),
  lng: bbxLngSchema.default('es'),
});

export const bbxMessagesQuerySchema = z.object({ lng: bbxLngSchema.default('es') });

export const bbxSchemaQuerySchema = z.object({ view: bbxEditionViewSchema });

/* ---------------------------------------------------------------- blocks */

/**
 * ISO date plus its label in the requested locale (UTC, e.g. "21 dic 2026, 18:00 UTC"), and the
 * same instant on the tournament's calendar (its time zone): day, time, and both with the zone.
 */
const when = z.object({
  at: z.string(),
  label: z.string(),
  /** "lunes, 21 de diciembre de 2026". */
  dayLabel: z.string(),
  /** "12:00". */
  timeLabel: z.string(),
  /** "21 dic 2026, 12:00 GMT-6". */
  zonedLabel: z.string(),
}).nullable();

/** `[badge type=…]` of a status: `neutral`, `info`, `success`, `warning` or `error`. */
export const bbxToneSchema = z.enum(['neutral', 'info', 'success', 'warning', 'error']);

/**
 * A status: the raw value, its tone and its text. `statusLabelKey` names the text in the site
 * catalog and the renderer fills `statusLabel`; a status without a text has the label already.
 */
const statusFields = {
  status: z.string(),
  statusTone: bbxToneSchema,
  statusLabelKey: z.string().nullable(),
  statusLabel: z.string().nullable(),
};

/** `{ value, label }` for `[field type=select options=…]` and `columns=`. */
export const bbxOptionSchema = z.object({ value: z.string(), label: z.string() });

export const bbxTeamRefSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  logoUrl: z.string().nullable(),
  href: z.string(),
});

/** Maps of a pool per slot kind (`NM` × 6), with the slot color of the edition. */
export const bbxSlotCountSchema = z.object({ prefix: z.string(), count: z.number().int(), color: z.string() });

export const bbxRoundSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  index: z.number().int(),
  divisionId: z.number().int().nullable(),
  ...statusFields,
  isLive: z.boolean(),
  isFinished: z.boolean(),
  startsAt: when,
  endsAt: when,
  bestOfLabel: z.string().nullable(),
  /** The best-of without "BO" ("9"), to write it in words. */
  bestOfValue: z.string().nullable(),
  /** Format of the round (`edition.roundFormats.<format>`), null when it has none. */
  formatLabelKey: z.string().nullable(),
  formatLabel: z.string().nullable(),
  /** The mappool played in this round, when one is linked and published. */
  mappool: z.object({
    id: z.number().int(),
    name: z.string(),
    href: z.string(),
    slotCounts: z.array(bbxSlotCountSchema),
  }).nullable(),
  href: z.string(),
});

export const bbxMatchSideSchema = bbxTeamRefSchema.extend({
  score: z.number().int().nullable(),
  isWinner: z.boolean(),
  /** Country of the side when all its players share one. */
  countryCode: z.string().nullable(),
  flagUrl: z.string().nullable(),
});

export const bbxMatchSchema = z.object({
  id: z.number().int(),
  roundId: z.number().int().nullable(),
  roundName: z.string().nullable(),
  divisionId: z.number().int().nullable(),
  ...statusFields,
  isLive: z.boolean(),
  isFinished: z.boolean(),
  bestOf: z.number().int().nullable(),
  /** "BO9", null when unknown. */
  bestOfLabel: z.string().nullable(),
  /** The best-of without "BO" ("9"), to write it in words. */
  bestOfValue: z.string().nullable(),
  /** Name staff gave the match ("Showmatch"), shown when there is one. */
  eventLabel: z.string().nullable(),
  scheduledAt: when,
  home: bbxMatchSideSchema.nullable(),
  away: bbxMatchSideSchema.nullable(),
  /** "4 - 2" when both scores exist, "vs" otherwise. */
  scoreLabel: z.string(),
  /** `a` (home) or `b` (away), as `[matchup winner=…]`. */
  winner: z.enum(['a', 'b']).nullable(),
  streamUrl: z.string().nullable(),
  vodUrl: z.string().nullable(),
  href: z.string(),
});

/** Matches of a list by phase (live, upcoming, finished) and, inside, by day. */
export const bbxMatchGroupSchema = z.object({
  phase: bbxListPhaseSchema,
  labelKey: z.string(),
  label: z.string().nullable(),
  count: z.number().int(),
  days: z.array(z.object({
    /** `YYYY-MM-DD` in the tournament's time zone, or `unscheduled`. */
    key: z.string(),
    labelKey: z.string().nullable(),
    label: z.string().nullable(),
    matches: z.array(bbxMatchSchema),
  })),
});

/** Match page extras: maps played and the draft (protects, bans, picks). */
export const bbxMatchDetailSchema = bbxMatchSchema.extend({
  games: z.array(z.object({
    number: z.number().int(),
    slot: z.string().nullable(),
    slotColor: z.string().nullable(),
    aScore: z.string().nullable(),
    bScore: z.string().nullable(),
    winner: z.enum(['a', 'b']).nullable(),
  })),
  rundown: z.array(z.object({
    /** `protect`, `ban` or `pick`; label via `labelKey` (`edition.rundownPick`…). */
    kind: z.enum(['protect', 'ban', 'pick']),
    labelKey: z.string(),
    label: z.string().nullable(),
    side: z.enum(['a', 'b']),
    team: z.string(),
    slot: z.string().nullable(),
    slotColor: z.string().nullable(),
    /** Picks only: side that won the map, whether it was played, and the map's cover. */
    winner: z.enum(['a', 'b']).nullable(),
    winnerTeam: z.string().nullable(),
    played: z.boolean(),
    coverUrl: z.string().nullable(),
  })),
});

export const bbxTeamSchema = bbxTeamRefSchema.extend({
  ...statusFields,
  bannerUrl: z.string().nullable(),
  seed: z.number().int().nullable(),
  averageRank: z.number().nullable(),
  averageRankLabel: z.string().nullable(),
  countries: z.array(z.string()),
  divisionId: z.number().int().nullable(),
  captain: z.object({ username: z.string(), avatarUrl: z.string().nullable() }).nullable(),
});

/** Someone shown next to an entity: pooler of a mappool, staff of an edition card. */
export const bbxPersonSchema = z.object({
  name: z.string(),
  avatarUrl: z.string().nullable(),
  role: z.string().nullable(),
});

export const bbxPlayerSchema = z.object({
  id: z.number().int(),
  username: z.string(),
  avatarUrl: z.string().nullable(),
  osuUrl: z.string().nullable(),
  countryCode: z.string().nullable(),
  flagUrl: z.string().nullable(),
  rank: z.number().int().nullable(),
  /** "#1,234" with locale grouping. */
  rankLabel: z.string().nullable(),
  /** Rank weighted by badges, "#1,234"; null when the edition does not use BWS. */
  bwsLabel: z.string().nullable(),
  /** Tier of the player; null without tiers or when none fits. */
  tier: z.string().nullable(),
  ...statusFields,
  isReserve: z.boolean(),
  isCaptain: z.boolean(),
  divisionId: z.number().int().nullable(),
  team: bbxTeamRefSchema.nullable(),
  href: z.string(),
});

/** A team with its roster: active players first, then reserves, each by rank. */
export const bbxTeamWithPlayersSchema = bbxTeamSchema.extend({
  playerCount: z.number().int(),
  players: z.array(bbxPlayerSchema),
});

export const bbxStaffSchema = z.object({
  id: z.number().int(),
  username: z.string(),
  avatarUrl: z.string().nullable(),
  countryCode: z.string().nullable(),
  flagUrl: z.string().nullable(),
  roles: z.array(z.string()),
});

export const bbxBeatmapSchema = z.object({
  id: z.number().int(),
  /** osu! beatmap id, for `[copy]` and `!mp map`. */
  osuBeatmapId: z.string().nullable(),
  slot: z.string(),
  title: z.string().nullable(),
  artist: z.string().nullable(),
  difficulty: z.string().nullable(),
  mapper: z.string().nullable(),
  mods: z.array(z.string()),
  /** "HD+HR", "NM" when empty. */
  modsLabel: z.string(),
  starRating: z.number().nullable(),
  /** "6.42★". */
  starLabel: z.string().nullable(),
  osuUrl: z.string().nullable(),
  coverUrl: z.string().nullable(),
  /** Color of the slot (`#RRGGBB`), from the edition settings. */
  slotColor: z.string(),
  bpm: z.string().nullable(),
  /** "3:45". */
  lengthLabel: z.string().nullable(),
  maxCombo: z.string().nullable(),
  /** Mania: keys of the map ("4"). A stat the mode of the edition does not have is null. */
  keys: z.string().nullable(),
  cs: z.string().nullable(),
  ar: z.string().nullable(),
  od: z.string().nullable(),
  hp: z.string().nullable(),
  /** Staff member who picked the map. */
  pooler: z.string().nullable(),
  comment: z.string().nullable(),
  /** Audio preview (mp3). */
  previewUrl: z.string().nullable(),
  /** `!mp map` and `!mp mods` for the lobby, ready to copy. */
  mpCommands: z.string().nullable(),
});

export const bbxMappoolSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  roundId: z.number().int().nullable(),
  roundName: z.string().nullable(),
  /** In slot order (NM, HD, HR…). */
  beatmaps: z.array(bbxBeatmapSchema),
  /** Maps of the whole pool, also when `beatmaps` is one page of it. */
  beatmapCount: z.number().int(),
  /** "5.12 – 7.30". */
  starRangeLabel: z.string().nullable(),
  slotCounts: z.array(bbxSlotCountSchema),
  coverUrl: z.string().nullable(),
  mappackUrl: z.string().nullable(),
  /** `!mp` commands of every map, ready to copy. */
  mpCommands: z.string().nullable(),
  poolers: z.array(bbxPersonSchema),
  href: z.string(),
});

export const bbxLobbySchema = z.object({
  id: z.number().int(),
  name: z.string(),
  roundId: z.number().int().nullable(),
  roundName: z.string().nullable(),
  divisionId: z.number().int().nullable(),
  ...statusFields,
  isLive: z.boolean(),
  isFinished: z.boolean(),
  scheduledAt: when,
  /** osu! multiplayer room link, while known. */
  roomUrl: z.string().nullable(),
  participants: z.array(z.string()),
  href: z.string(),
});

/** Lobbies of a list by day (tournament's time zone), those without a date last. */
export const bbxLobbyGroupSchema = z.object({
  key: z.string(),
  labelKey: z.string().nullable(),
  label: z.string().nullable(),
  lobbies: z.array(bbxLobbySchema),
});

export const bbxStaffGroupSchema = z.object({
  role: z.string(),
  /** `edition.staffRoles.<role>` (`edition.staffRoleOther` for unknown roles). */
  labelKey: z.string(),
  label: z.string().nullable(),
  /** Each one with the other roles they have. */
  people: z.array(bbxStaffSchema.extend({
    otherRoles: z.array(z.object({ role: z.string(), labelKey: z.string(), label: z.string().nullable() })),
  })),
});

/** Home page: what is on now, next and just played. */
export const bbxHighlightsSchema = z.object({
  live: z.array(bbxMatchSchema),
  upcoming: z.array(bbxMatchSchema),
  recent: z.array(bbxMatchSchema),
  /** Teams and matches of the edition. */
  counts: z.object({ teams: z.number().int(), matches: z.number().int() }),
});

export const bbxNavItemSchema = z.object({
  key: z.string(),
  /** Site catalog key (`edition.schedule`), or null for custom pages that carry `label`. */
  labelKey: z.string().nullable(),
  label: z.string().nullable(),
  href: z.string(),
  active: z.boolean(),
});

export const bbxPaginationSchema = z.object({
  page: z.number().int(),
  pages: z.number().int(),
  total: z.number().int(),
  /** First and last row of the page (0 when there are none). */
  from: z.number().int(),
  to: z.number().int(),
  limit: z.number().int(),
  prevHref: z.string().nullable(),
  nextHref: z.string().nullable(),
  /** Link of any page, with `{page}` where its number goes (`[pagination href=…]`). */
  pageHref: z.string(),
});

/** A select of a list view; `value` is `''` when nothing is chosen. */
export const bbxFilterSchema = z.object({
  value: z.string(),
  options: z.array(z.object({
    value: z.string(),
    /** Null with a `labelKey` (key of the site catalog). */
    label: z.string().nullable(),
    labelKey: z.string().nullable(),
  })),
});

/** Filters of a list view. One the view lacks, or with nothing to choose, is null. */
export const bbxFiltersSchema = z.object({
  /** A search or filter is on (the page size does not count). */
  active: z.boolean(),
  /** Search and filters in use, for the page-size form to keep them. */
  values: z.object({
    q: z.string().nullable(),
    status: z.string().nullable(),
    round: z.string().nullable(),
    division: z.string().nullable(),
    tier: z.string().nullable(),
  }),
  /** The view without search or filters. */
  clearHref: z.string(),
  status: bbxFilterSchema.nullable(),
  round: bbxFilterSchema.nullable(),
  division: bbxFilterSchema.nullable(),
  tier: bbxFilterSchema.nullable(),
  /** Rows per page; always has a value. */
  limit: bbxFilterSchema,
});
export type BbxFilters = z.infer<typeof bbxFiltersSchema>;

export const bbxTournamentBlockSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  shortName: z.string().nullable(),
  logoUrl: z.string().nullable(),
  href: z.string(),
});

export const bbxEditionBlockSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  shortName: z.string().nullable(),
  description: z.string().nullable(),
  ...statusFields,
  gamemode: z.string().nullable(),
  teamSize: z.number().int().nullable(),
  /** Matches are played live (no availability / scheduling for teams). */
  livePace: z.boolean(),
  /** "4v4 · OSU", null when neither is known. */
  formatLabel: z.string().nullable(),
  /** Players form their teams, or staff assigns them. */
  teamFormation: z.enum(['players', 'staff']),
  registrationOpen: z.boolean(),
  /** Card art: cover, else banner, else icon. */
  coverUrl: z.string().nullable(),
  registrationOpensAt: when,
  registrationClosesAt: when,
  startsAt: when,
  endsAt: when,
  bannerUrl: z.string().nullable(),
  logoUrl: z.string().nullable(),
  color: z.string().nullable(),
  href: z.string(),
});

export const bbxDivisionSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  slug: z.string().nullable(),
  color: z.string().nullable(),
});
export type BbxDivision = z.infer<typeof bbxDivisionSchema>;

/* ------------------------------------------------------- competition blocks */

/** A row of `[standings rows=…]`: `id`, `rank`, `name`, `image`, `href` + value columns. */
export const bbxStandingsRowSchema = z.object({
  id: z.number().int(),
  rank: z.number().int(),
  name: z.string(),
  image: z.string().nullable(),
  href: z.string(),
  points: z.number(),
});

export const bbxStandingsGroupSchema = z.object({
  division: bbxDivisionSchema.nullable(),
  /** 1 is the top division. */
  level: z.number().int(),
  /** Teams that fit in the division, null without a limit. */
  capacity: z.number().int().nullable(),
  rows: z.array(bbxStandingsRowSchema),
});

/** Group-stage table: wins and losses from the bracket results. */
export const bbxGroupRowSchema = z.object({
  id: z.number().int(),
  rank: z.number().int(),
  name: z.string(),
  image: z.string().nullable(),
  href: z.string(),
  played: z.number().int(),
  wins: z.number().int(),
  losses: z.number().int(),
  /** Maps won and lost, as `12-7`. */
  maps: z.string(),
  /** Map difference with its sign (`+5`). */
  mapDiff: z.string(),
  /** Side of the bracket this place goes to; null when it is eliminated or not set up. */
  destination: z.enum(['winners', 'losers']).nullable(),
});

/** Places of a group that go on, as `zones` of `[standings]`: `1-2` → "Winners bracket". */
export const bbxZoneSchema = z.object({ value: z.string(), labelKey: z.string(), label: z.string().nullable() });

export const bbxBracketSourceSchema = z.object({
  kind: z.enum(['winner', 'loser']),
  index: z.number().int(),
});

/** One `[matchup]` of a `[bracket]`: props named like the component's. */
export const bbxBracketNodeSchema = z.object({
  id: z.number().int(),
  index: z.number().int(),
  /** Team of each side, null while it is to be decided. */
  a: z.string().nullable(),
  b: z.string().nullable(),
  aScore: z.string().nullable(),
  bScore: z.string().nullable(),
  aImage: z.string().nullable(),
  bImage: z.string().nullable(),
  winner: z.enum(['a', 'b']).nullable(),
  ...statusFields,
  isLive: z.boolean(),
  isFinished: z.boolean(),
  bestOfLabel: z.string().nullable(),
  /** The match page, null while the node has no match. */
  href: z.string().nullable(),
  /** Where the team of a side still to be decided comes from. */
  aSource: bbxBracketSourceSchema.nullable(),
  bSource: bbxBracketSourceSchema.nullable(),
  /** Number (`index`) of the match the winner / loser goes to. */
  winnerTo: z.number().int().nullable(),
  loserTo: z.number().int().nullable(),
});

export const bbxBracketRoundSchema = z.object({
  title: z.string(),
  /** Part of a double elimination, as `side` of `[round]`; null in a group stage. */
  side: z.enum(['upper', 'lower', 'final']).nullable(),
  nodes: z.array(bbxBracketNodeSchema),
});

export const bbxBracketSummarySchema = z.object({
  id: z.number().int(),
  name: z.string(),
  isGroups: z.boolean(),
  divisionId: z.number().int().nullable(),
  /** The view with this bracket selected (`?bracket=`). */
  href: z.string(),
  active: z.boolean(),
});

export const bbxBracketSchema = bbxBracketSummarySchema.extend({
  /** Columns, first round to final. */
  rounds: z.array(bbxBracketRoundSchema),
  /** W/L table when it is a group stage. */
  groupStandings: z.array(bbxGroupRowSchema),
  zones: z.array(bbxZoneSchema),
});

export const bbxGroupSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  rows: z.array(bbxGroupRowSchema),
  zones: z.array(bbxZoneSchema),
});

export const bbxStatsSchema = z.object({
  roundId: z.number().int().nullable(),
  /** The `?round=` asked for is private or gone. */
  roundUnavailable: z.boolean(),
  allRoundsHref: z.string(),
  rounds: z.array(z.object({ id: z.number().int(), name: z.string(), href: z.string(), active: z.boolean() })),
  /** The same rounds, as `[field type=select]` options. */
  roundOptions: z.array(z.object({ value: z.string(), label: z.string() })),
  overview: z.object({ teams: z.number().int(), players: z.number().int(), rounds: z.number().int(), matches: z.number().int() }),
  /** Wins per team, as `[standings]` rows (column `wins`). */
  teams: z.array(bbxStandingsRowSchema.omit({ points: true }).extend({ wins: z.number().int() })),
  /** Players by average score over the rounds shown (the best ones of each round). */
  players: z.array(z.object({
    rank: z.number().int(),
    name: z.string(),
    team: z.string().nullable(),
    href: z.string().nullable(),
    avgScoreLabel: z.string(),
    accuracyLabel: z.string(),
    /** 0–100, for bars. */
    accuracyPercent: z.number(),
    mapsPlayed: z.number().int(),
  })),
  winsChart: z.array(z.object({ label: z.string(), value: z.number() })),
  maps: z.array(z.object({ slot: z.string(), slotColor: z.string(), picks: z.number().int(), pickRateLabel: z.string() })),
  picksChart: z.array(z.object({ label: z.string(), value: z.number() })),
  mvp: z.array(z.object({
    roundId: z.number().int(),
    roundName: z.string(),
    weekLabel: z.string().nullable(),
    rows: z.array(z.object({
      rank: z.number().int(),
      name: z.string(),
      team: z.string().nullable(),
      href: z.string().nullable(),
      avgScoreLabel: z.string(),
      accuracyLabel: z.string(),
      mapsPlayed: z.number().int(),
    })),
  })),
  compare: z.object({
    options: z.array(bbxOptionSchema),
    a: z.number().int().nullable(),
    b: z.number().int().nullable(),
    result: z.object({
      a: bbxTeamRefSchema,
      b: bbxTeamRefSchema,
      aWins: z.number().int(),
      bWins: z.number().int(),
      draws: z.number().int(),
      matches: z.number().int(),
    }).nullable(),
  }),
});

/**
 * A sentence with values: `labelKey` names a text of the site catalog and `labelVars` fills
 * its `{placeholders}`. The renderer writes the result in `label`.
 */
export const bbxLineSchema = z.object({
  labelKey: z.string(),
  labelVars: z.record(z.string(), z.union([z.string(), z.number()])),
  label: z.string().nullable(),
});
export type BbxLine = z.infer<typeof bbxLineSchema>;

export const bbxRegistrationSchema = z.object({
  open: z.boolean(),
  /** Staff applications have their own window. */
  staffOpen: z.boolean(),
  /** 1v1: registering creates the player's own entry. */
  individual: z.boolean(),
  /** Players form their own teams (else staff assigns them). */
  playersForm: z.boolean(),
  teamSize: z.number().int(),
  roster: z.number().int(),
  /** Other members a new team must / may list. */
  memberMin: z.number().int(),
  memberMax: z.number().int(),
  staffRoles: z.array(bbxOptionSchema),
  /** Who can play and what a team is made of, the same lines as `format.requirements`. */
  requirements: z.array(bbxLineSchema),
});

/** How the tournament is played, explained from its setup. */
export const bbxFormatSchema = z.object({
  /** One per division, or only one without a name when there is a single division. */
  divisions: z.array(z.object({
    id: z.number().int(),
    name: z.string().nullable(),
    /** Path of a team: qualifiers or direct entry, groups, bracket. */
    steps: z.array(z.object({
      kind: z.enum(['direct', 'qualifiers', 'groups', 'bracket']),
      titleLabelKey: z.string(),
      titleLabel: z.string().nullable(),
      lines: z.array(bbxLineSchema),
      tiebreakers: z.array(z.object({ labelKey: z.string(), label: z.string().nullable() })),
    })),
    /** Rounds in playing order. */
    rounds: z.array(z.object({
      id: z.number().int(),
      name: z.string(),
      href: z.string(),
      startsAt: when,
      endsAt: when,
      bestOfValue: z.string().nullable(),
      /** Per team; `null` in rounds without a draft. */
      bansLabel: z.string().nullable(),
      protectsLabel: z.string().nullable(),
      mappool: z.object({ name: z.string(), href: z.string() }).nullable(),
    })),
  })),
  /** Who can play: team size, roster, rank and countries. */
  requirements: z.array(bbxLineSchema),
  /** Rules every match shares. */
  match: z.array(bbxLineSchema),
});

/* ------------------------------------------------------------------- me */

export const bbxScreeningSchema = z.object({
  ...statusFields,
  appealStatus: z.string().nullable(),
  appealStatusTone: bbxToneSchema,
  appealStatusLabelKey: z.string().nullable(),
  appealStatusLabel: z.string().nullable(),
  appealable: z.boolean(),
  appealsOpen: z.boolean(),
  canAppeal: z.boolean(),
  /** Site catalog key that explains why an appeal cannot be sent (`screening.closed`…), or null. */
  closedLabelKey: z.string().nullable(),
  closedLabel: z.string().nullable(),
  messages: z.array(z.object({
    fromStaff: z.boolean(),
    body: z.string(),
    at: when,
    /** Where it was written: `web` or `discord` (`screening.via.<via>`). */
    viaLabelKey: z.string().nullable(),
    viaLabel: z.string().nullable(),
    attachments: z.array(z.object({ name: z.string(), url: z.string(), isImage: z.boolean(), sizeLabel: z.string().nullable() })),
  })),
});

/** Signed-in user's relation to the edition. Only with a user session, never cached. */
/** A pending invite: the team, and the player who was invited or asks to join. */
const bbxInviteSchema = z.object({
  id: z.number().int(),
  team: bbxTeamRefSchema,
  username: z.string(),
  avatarUrl: z.string().nullable(),
});

export const bbxMeSchema = z.object({
  userId: z.number().int(),
  username: z.string(),
  avatarUrl: z.string().nullable(),
  discordLinked: z.boolean(),
  playerId: z.number().int().nullable(),
  teamId: z.number().int().nullable(),
  isPlayer: z.boolean(),
  isCaptain: z.boolean(),
  /** Captain or an editor of the team sheet. */
  isEditor: z.boolean(),
  player: z.object({ id: z.number().int(), ...statusFields }).nullable(),
  team: bbxTeamWithPlayersSchema.nullable(),
  /** Pending invites, only on the `my_team` view. */
  invites: z.object({
    /** The captain can still invite: registration is open and the roster has room. */
    canInvite: z.boolean(),
    /** Teams that invited the visitor. */
    received: z.array(bbxInviteSchema),
    /** Players asking to join the visitor's team (captain). */
    requests: z.array(bbxInviteSchema),
    /** Players the captain invited, waiting for their answer. */
    sent: z.array(bbxInviteSchema),
  }).optional(),
  /** Next match of the team and what is at stake, only on the `my_team` view. */
  next: z.object({
    match: bbxMatchSchema,
    /** What a win and a loss mean; empty for matches outside a bracket. */
    outcomes: z.array(bbxLineSchema),
  }).nullable().optional(),
  /** How the team fills each tier, only on the `my_team` view; empty without tiers. */
  composition: z.array(z.object({
    name: z.string(),
    count: z.number().int(),
    /** "1/2", "0/1+" or "3": players of the tier over what the rules ask. */
    countLabel: z.string(),
    /** Players of the tier the team still needs. */
    missing: z.number().int(),
  })).optional(),
  /** What the visitor still has to do, only on the `my_team` view. */
  tasks: z.array(bbxLineSchema.extend({ href: z.string().nullable() })).optional(),
  /** Only on the `screening` view. */
  screening: bbxScreeningSchema.nullable().optional(),
});

export const bbxEditionContextSchema = z.object({
  contextVersion: z.literal(BBX_CONTEXT_VERSION),
  view: bbxEditionViewSchema,
  lng: bbxLngSchema,
  generatedAt: z.string(),
  tournament: bbxTournamentBlockSchema,
  edition: bbxEditionBlockSchema,
  divisions: z.array(bbxDivisionSchema),
  nav: z.array(bbxNavItemSchema),
  pagination: bbxPaginationSchema.optional(),
  /** On list views (those that take `?limit=`). */
  filters: bbxFiltersSchema.optional(),
  me: bbxMeSchema.nullable().optional(),
  rounds: z.array(bbxRoundSchema).optional(),
  matches: z.array(bbxMatchSchema).optional(),
  /** The same page of `matches` (or of `teamMatches`), grouped. */
  matchGroups: z.array(bbxMatchGroupSchema).optional(),
  teams: z.array(bbxTeamWithPlayersSchema).optional(),
  players: z.array(bbxPlayerSchema).optional(),
  staff: z.array(bbxStaffSchema).optional(),
  mappools: z.array(bbxMappoolSchema).optional(),
  lobbies: z.array(bbxLobbySchema).optional(),
  /** The same page of `lobbies`, grouped. */
  lobbyGroups: z.array(bbxLobbyGroupSchema).optional(),
  match: bbxMatchDetailSchema.nullable().optional(),
  team: bbxTeamWithPlayersSchema.nullable().optional(),
  teamMatches: z.array(bbxMatchSchema).optional(),
  staffGroups: z.array(bbxStaffGroupSchema).optional(),
  highlights: bbxHighlightsSchema.optional(),
  /** The query of the view (`q` of the search box). */
  query: z.object({ q: z.string().nullable() }).optional(),
  player: bbxPlayerSchema.nullable().optional(),
  mappool: bbxMappoolSchema.nullable().optional(),
  standings: z.array(bbxStandingsGroupSchema).optional(),
  brackets: z.array(bbxBracketSummarySchema).optional(),
  bracket: bbxBracketSchema.nullable().optional(),
  groups: z.array(bbxGroupSchema).optional(),
  stats: bbxStatsSchema.optional(),
  registration: bbxRegistrationSchema.optional(),
  format: bbxFormatSchema.optional(),
});
export type BbxEditionContext = z.infer<typeof bbxEditionContextSchema>;
export type BbxMe = z.infer<typeof bbxMeSchema>;
export type BbxTone = z.infer<typeof bbxToneSchema>;

export const bbxTournamentContextSchema = z.object({
  contextVersion: z.literal(BBX_CONTEXT_VERSION),
  view: bbxTournamentViewSchema,
  lng: bbxLngSchema,
  generatedAt: z.string(),
  tournament: bbxTournamentBlockSchema.extend({
    description: z.string().nullable(),
    bannerUrl: z.string().nullable(),
    isVerified: z.boolean(),
  }),
  editions: z.array(bbxEditionBlockSchema.extend({
    /** Short facts of the card: game mode, team format, rank range. */
    facts: z.array(z.string()),
    /** "2 feb 2027 - 27 feb 2027". */
    datesLabel: z.string().nullable(),
    /** Most important first (host, co-host…); `staffMore` is how many are not listed. */
    staff: z.array(bbxPersonSchema),
    staffMore: z.number().int(),
  })),
});
export type BbxTournamentContext = z.infer<typeof bbxTournamentContextSchema>;

/** Roots a template may read for `view`: common blocks + the view's sources. */
export function bbxContextRoots(view: BbxEditionView): string[] {
  const manifest = BBX_EDITION_VIEWS[view];
  const common = ['contextVersion', 'view', 'lng', 'generatedAt', 'tournament', 'edition', 'divisions', 'nav', 'me', 'query'];
  return [
    ...common,
    ...(manifest.paginated ? ['pagination'] : []),
    ...(manifest.params?.includes('limit') ? ['filters'] : []),
    ...manifest.sources.flatMap((source) => BBX_SOURCE_ROOTS[source]),
  ];
}

/** JSON Schema of the edition context, for editors (`GET /bbx/editions/:id/schema`). */
export function bbxEditionContextJsonSchema(): unknown {
  return z.toJSONSchema(bbxEditionContextSchema, { unrepresentable: 'any' });
}

export const bbxThemeSchema = z.object({
  /** `--bbx-*` variables from the edition branding (missing ones keep the site theme). */
  variables: z.record(z.string(), z.string()),
  /** Default bbxlang stylesheet, for renderers outside the site. */
  stylesheetUrl: z.string(),
  bannerUrl: z.string().nullable(),
  logoUrl: z.string().nullable(),
});
export type BbxTheme = z.infer<typeof bbxThemeSchema>;
