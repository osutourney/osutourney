import { z } from 'zod/v4';

/** Where a match, lobby or round stands: the `?status=` filter, and the order of the lists. */
export const bbxListPhaseSchema = z.enum(['live', 'upcoming', 'finished']);

export type BbxListPhase = z.infer<typeof bbxListPhaseSchema>;

/* ---------------------------------------------------------------- blocks */

/**
 * ISO date plus its label in the requested locale (UTC, e.g. "21 dic 2026, 18:00 UTC"), and the
 * same instant on the tournament's calendar (its time zone): day, time, and both with the zone.
 */
export const when = z.object({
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
export const statusFields = {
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

/** A published staff event of the edition (a showcase, a seed reveal…). */
export const bbxEventSchema = z.object({
  id: z.number().int(),
  kind: z.string(),
  kindLabelKey: z.string().nullable(),
  kindLabel: z.string().nullable(),
  title: z.string(),
  description: z.string(),
  ...statusFields,
  /** Scheduled and not over yet: worth a reminder button. */
  isUpcoming: z.boolean(),
  startsAt: when,
  endsAt: when,
  icon: z.string(),
  color: z.string(),
  links: z.array(z.object({ href: z.string(), label: z.string(), icon: z.string(), color: z.string().nullable() })),
});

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
  /** `live`, `soon`, `overdue`, `upcoming`, `pending`, `finished` or `cancelled`. */
  phase: z.string(),
  phaseLabelKey: z.string(),
  phaseLabel: z.string().nullable(),
  /** Accent of the phase, for `color=`. */
  phaseColor: z.string().nullable(),
  isLive: z.boolean(),
  isFinished: z.boolean(),
  bestOf: z.number().int().nullable(),
  /** "BO9", null when unknown. */
  bestOfLabel: z.string().nullable(),
  /** The best-of without "BO" ("9"), to write it in words. */
  bestOfValue: z.string().nullable(),
  /** Name staff gave the match ("Showmatch"), shown when there is one. */
  /** Not played nor cancelled: a reminder still makes sense. */
  canRemind: z.boolean(),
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
  /** Every recording; `part` numbers them when there is more than one. */
  vods: z.array(z.object({ href: z.string(), part: z.string() })),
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
  totals: z.object({
    maps: z.number().int(),
    a: z.object({ won: z.number().int(), points: z.string() }),
    b: z.object({ won: z.number().int(), points: z.string() }),
  }).nullable(),
  games: z.array(z.object({
    number: z.number().int(),
    slot: z.string().nullable(),
    slotColor: z.string().nullable(),
    title: z.string().nullable(),
    artist: z.string().nullable(),
    difficulty: z.string().nullable(),
    starRating: z.string().nullable(),
    coverUrl: z.string().nullable(),
    /** Points between both sides. */
    margin: z.string().nullable(),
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
  osuUrl: z.string().nullable(),
  discordUsername: z.string().nullable(),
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
  /** Showcase videos; `part` numbers them when there is more than one. */
  showcases: z.array(z.object({ href: z.string(), part: z.string() })),
  /** The latest stream link of the pool. */
  streamUrl: z.string().nullable(),
  /** `!mp` commands of every map, ready to copy. */
  mpCommands: z.string().nullable(),
  poolers: z.array(bbxPersonSchema),
  /** "4.3 / 5 · 12": average of its public reviews and how many; `null` without any. */
  ratingLabel: z.string().nullable(),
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
    roleList: z.array(z.object({ role: z.string(), labelKey: z.string(), label: z.string().nullable() })),
    otherRoles: z.array(z.object({ role: z.string(), labelKey: z.string(), label: z.string().nullable() })),
  })),
});
