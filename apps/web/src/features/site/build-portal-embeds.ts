import type { EmbedData } from "@osutourney/portal"
import type { SitePortalBundle } from "@/features/site/api"
import { asRecord, asRecordArray } from "@/lib/format-record"
import { withPortalPreview } from "@/lib/portal-preview"
import type { EditionModules } from "@/lib/edition-portal-theme"

function formatWhen(value: unknown, locale: string): string | undefined {
  if (value == null || value === "") return undefined
  const date = value instanceof Date ? value : new Date(String(value))
  if (Number.isNaN(date.getTime())) return String(value)
  return new Intl.DateTimeFormat(locale === "en" ? "en-US" : "es", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date)
}

function formatDateRange(
  startsAt: unknown,
  endsAt: unknown,
  locale: string,
): string | undefined {
  const start = formatWhen(startsAt, locale)
  const end = formatWhen(endsAt, locale)
  if (start && end) return `${start} – ${end}`
  return start ?? end
}

function roundLifecycleStatus(startsAt: unknown, endsAt: unknown, now = Date.now()): string {
  const start = startsAt ? new Date(String(startsAt)).getTime() : Number.NaN
  const end = endsAt ? new Date(String(endsAt)).getTime() : Number.NaN
  if (Number.isFinite(start) && Number.isFinite(end) && now >= start && now <= end) return "active"
  if (Number.isFinite(end) && now > end) return "completed"
  if (Number.isFinite(start) && now < start) return "upcoming"
  if (Number.isFinite(start) && !Number.isFinite(end) && now >= start) return "active"
  return "scheduled"
}

function parseStar(value: unknown): number | undefined {
  if (value == null || value === "") return undefined
  const n = Number(value)
  return Number.isFinite(n) ? n : undefined
}

function formatStar(value: number): string {
  return value.toFixed(2)
}

/** Pure mapper so RSC pages and the client hook share the same embed HTML shape. */
export function buildPortalEmbedsFromBundle(input: {
  bundle: SitePortalBundle | Record<string, unknown> | null | undefined
  editionId: string
  tournamentId: string
  lng: string
  modules: EditionModules
  preview?: boolean
  matchLabel: string
}): EmbedData {
  const locale = input.lng || "es"
  const base = `/${locale}/tournaments/${input.tournamentId}/editions/${input.editionId}`
  const href = (path: string) => withPortalPreview(path, Boolean(input.preview))
  const bundle = (input.bundle ?? {}) as SitePortalBundle

  const rounds = (bundle.rounds ?? []) as Record<string, unknown>[]
  const matches = (bundle.matches ?? []) as Record<string, unknown>[]
  const teams = (bundle.teams ?? []) as Record<string, unknown>[]
  const ladderBoard = bundle.ladderBoard
  const mappoolRows = (bundle.mappools ?? []) as Record<string, unknown>[]

  const roundRows = rounds
    .slice()
    .sort((a, b) => Number(a.index ?? 0) - Number(b.index ?? 0))
    .map((row, i) => {
      const id = String(row.id ?? `round-${i}`)
      const startsAt = row.startsAt ?? row.starts_at
      const endsAt = row.endsAt ?? row.ends_at
      const status = roundLifecycleStatus(startsAt, endsAt)
      return {
        id: `round-${id}`,
        label: String(row.name ?? row.title ?? `Round ${i + 1}`),
        when: formatDateRange(startsAt, endsAt, locale),
        status,
        kind: "round" as const,
        href: href(`${base}/schedule`),
      }
    })

  const matchRows = matches.slice(0, 20).map((row, i) => {
    const id = String(row.id ?? i)
    return {
      id: `match-${id}`,
      label: String(row.name ?? row.title ?? `${input.matchLabel} ${i + 1}`),
      when: formatWhen(row.scheduledAt ?? row.scheduled_at, locale),
      status: row.status == null ? undefined : String(row.status),
      kind: "match" as const,
      href: href(`${base}/matches/${id}`),
    }
  })

  const activeRounds = roundRows.filter((row) => row.status === "active")
  const otherRounds = roundRows.filter((row) => row.status !== "active")
  const schedule = [...activeRounds, ...otherRounds, ...matchRows].slice(0, 24)

  const detailedPools = mappoolRows.slice(0, 8).map((pool) => {
    const id = String(pool.id)
    const beatmaps = (Array.isArray(pool.beatmaps) ? pool.beatmaps : []) as Record<string, unknown>[]
    const tb = beatmaps.find((bm) => String(bm.slot ?? "").toUpperCase().startsWith("TB"))
    const first = tb ?? beatmaps[0]
    const firstMeta = asRecord(first?.metadata) ?? {}
    const rules = asRecord(pool.rules) ?? {}
    const stars = beatmaps
      .map((bm) =>
        parseStar(bm.starRatingMods ?? bm.star_rating_mods ?? bm.starRating ?? bm.star_rating),
      )
      .filter((n): n is number => n != null)
    const starRatingMin = stars.length ? formatStar(Math.min(...stars)) : undefined
    const starRatingMax = stars.length ? formatStar(Math.max(...stars)) : undefined
    return {
      id,
      label: String(pool.name ?? pool.title ?? `Pool ${id}`),
      coverUrl: String(
        pool.coverUrl
          ?? rules.coverUrl
          ?? firstMeta.coverUrl
          ?? firstMeta.cover_url
          ?? "",
      ) || undefined,
      roundLabel: (() => {
        const label = pool.roundName ?? pool.round_name
        return label == null || label === "" ? undefined : String(label)
      })(),
      status: pool.status == null ? undefined : String(pool.status),
      starRatingMin,
      starRatingMax,
      maps: beatmaps.slice(0, 12).map((bm) => {
        const meta = asRecord(bm.metadata) ?? {}
        const sr = parseStar(
          bm.starRatingMods ?? bm.star_rating_mods ?? bm.starRating ?? bm.star_rating,
        )
        return {
          id: String(bm.id),
          slot: String(bm.slot ?? ""),
          title: String(bm.title ?? bm.osuBeatmapId ?? bm.id),
          coverUrl: String(meta.coverUrl ?? meta.cover_url ?? "") || undefined,
          artist: bm.artist == null ? undefined : String(bm.artist),
          starRating: sr == null ? undefined : formatStar(sr),
        }
      }),
    }
  })

  return {
    roster: teams.slice(0, 50).map((team, index) => {
      const id = String(team.id ?? index)
      return {
        id,
        label: String(team.name ?? team.tag ?? id),
        division_id: team.division_id == null && team.divisionId == null
          ? undefined
          : String(team.division_id ?? team.divisionId),
      }
    }),
    schedule,
    standings: asRecordArray(asRecord(ladderBoard)?.divisions)
      .slice(0, input.modules.multiDivision ? undefined : 1)
      .flatMap((division) =>
        asRecordArray(division.teams).map((team, index) => {
          const id = String(team.id ?? `${String(division.id)}-${index}`)
          const position = team.position ?? index + 1
          return {
            id,
            label: `${String(division.name ?? "Division")} · ${String(team.name ?? id)}`,
            value: `#${position}${team.points == null ? "" : ` · ${String(team.points)} pts`}`,
            href: href(`${base}/standings`),
            division_id: String(division.id),
          }
        }),
      ),
    mappools: detailedPools.map((pool) => ({
      ...pool,
      division_id: undefined,
    })),
  }
}
