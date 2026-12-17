import { t as i18nT, type Locale } from "@osutourney/i18n"
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  Badge,
  Button,
  EmptyState,
  FilterSelect,
  ListCount,
  ListFilters,
  ListPagination,
  LoadingState,
  Panel,
  Stack,
  Text,
} from "@osutourney/ui"
import { IconBrandDiscord } from "@tabler/icons-react"
import { useQuery } from "@tanstack/react-query"
import { useEffect, useMemo, useState } from "react"
import type { RefereeMessageKey } from "../../lib/i18n"
import {
  refereeListPaginationLabels,
  refereePageRange,
} from "../../lib/list-pagination-labels"
import { asPagedList, DEFAULT_LIST_LIMIT, slicePaged } from "../../lib/paged-list"
import type {
  AuthUser,
  RefereeRemoteClient,
  StaffEdition,
  StaffTournament,
} from "../../lib/remote-api"

type StaffHomeProps = {
  t: (key: RefereeMessageKey) => string
  locale: Locale
  remote: RefereeRemoteClient
  user: AuthUser | null
  onOpenDiscordLogin: () => void
  onSelectEdition: (edition: StaffEdition, tournament?: StaffTournament) => void
}

function asText(value: unknown): string {
  return typeof value === "string" && value.trim() ? value.trim() : ""
}

function formatRoleLabel(role: string): string {
  return role.replace(/[_-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
}

function formatDateRange(start?: string | null, end?: string | null, locale = "es"): string | null {
  const fmt = (iso?: string | null) => {
    if (!iso) return null
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) return null
    return new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(d)
  }
  const s = fmt(start)
  const e = fmt(end)
  if (s && e) return `${s} – ${e}`
  return s ?? e
}

function editionArtUrl(card: StaffEdition): string | null {
  return asText(card.cover) || asText(card.banner) || asText(card.icon) || null
}

export function StaffHome({
  t,
  locale,
  remote,
  user,
  onOpenDiscordLogin,
  onSelectEdition,
}: StaffHomeProps) {
  const [search, setSearch] = useState("")
  const [tournamentFilter, setTournamentFilter] = useState("")
  const [roleFilter, setRoleFilter] = useState("")
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(DEFAULT_LIST_LIMIT)

  const editionsQuery = useQuery({
    queryKey: ["my-staff-editions", user?.id],
    queryFn: () => remote.listMyEditions(),
    enabled: Boolean(user),
  })

  const allEditions = useMemo(
    () => asPagedList<StaffEdition>(editionsQuery.data).items,
    [editionsQuery.data],
  )

  const tournamentOptions = useMemo(() => {
    const map = new Map<string, string>()
    for (const card of allEditions) {
      const tid = card.tournament_id != null ? String(card.tournament_id) : ""
      const tname = asText(card.name) || asText(card.tournamentName)
      if (tid && tname && !map.has(tid)) map.set(tid, tname)
    }
    return [...map.entries()]
      .sort((a, b) => a[1].localeCompare(b[1]))
      .map(([value, label]) => ({ value, label }))
  }, [allEditions])

  const roleOptions = useMemo(() => {
    const set = new Set<string>()
    for (const card of allEditions) {
      for (const role of card.staff_roles ?? []) {
        if (role.trim()) set.add(role.trim())
      }
    }
    return [...set]
      .sort((a, b) => a.localeCompare(b))
      .map((value) => ({ value, label: formatRoleLabel(value) }))
  }, [allEditions])

  const visibleEditions = useMemo(() => {
    const q = search.trim().toLowerCase()
    return allEditions.filter((card) => {
      if (tournamentFilter && String(card.tournament_id ?? "") !== tournamentFilter) return false
      if (roleFilter && !(card.staff_roles ?? []).includes(roleFilter)) return false
      if (!q) return true
      const haystack = [
        card.name,
        card.edition_name,
        card.tournamentName,
        card.status,
        ...(card.staff_roles ?? []),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
      return haystack.includes(q)
    })
  }, [allEditions, search, tournamentFilter, roleFilter])

  const paged = useMemo(
    () => slicePaged(visibleEditions, page, limit),
    [visibleEditions, page, limit],
  )

  useEffect(() => {
    setPage(1)
  }, [search, tournamentFilter, roleFilter, limit])

  useEffect(() => {
    if (page > paged.meta.pages) setPage(paged.meta.pages)
  }, [page, paged.meta.pages])

  if (!user) {
    return (
      <div className="ref-gate">
        <Panel>
          <Panel.Header>
            <Text style={{ fontWeight: 700 }}>{t("signInTitle")}</Text>
          </Panel.Header>
          <Panel.Body>
            <Stack spacing="loose">
              <Text muted>{t("signInBody")}</Text>
              <Button onClick={onOpenDiscordLogin}>
                <IconBrandDiscord size={18} />
                <span>{t("signInDiscord")}</span>
              </Button>
            </Stack>
          </Panel.Body>
        </Panel>
      </div>
    )
  }

  const activeCount = (tournamentFilter ? 1 : 0) + (roleFilter ? 1 : 0)
  const clearFilters = () => {
    setSearch("")
    setTournamentFilter("")
    setRoleFilter("")
  }

  const range = refereePageRange(
    paged.meta.page,
    paged.meta.limit,
    paged.meta.total,
    paged.items.length,
  )

  return (
    <Stack spacing="loose">
      <div>
        <Text style={{ fontWeight: 700, fontSize: "1.25rem" }}>{t("homeTitle")}</Text>
        <Text muted>{t("homeSubtitle")}</Text>
      </div>

      <ListFilters
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder={i18nT(locale, "dashboard:list.search")}
        activeCount={activeCount}
        onClear={clearFilters}
        defaultOpen
        labels={{
          search: i18nT(locale, "dashboard:list.search"),
          allFilters: i18nT(locale, "dashboard:list.allFilters"),
          clearFilters: i18nT(locale, "dashboard:list.clearFilters"),
        }}
      >
        <FilterSelect
          label={i18nT(locale, "dashboard:nav.tournaments")}
          value={tournamentFilter}
          onChange={setTournamentFilter}
          options={tournamentOptions}
          allLabel={i18nT(locale, "dashboard:list.all")}
        />
        <FilterSelect
          label={i18nT(locale, "dashboard:staff.rolesTitle")}
          value={roleFilter}
          onChange={setRoleFilter}
          options={roleOptions}
          allLabel={i18nT(locale, "dashboard:list.all")}
        />
      </ListFilters>

      {editionsQuery.isLoading ? (
        <LoadingState />
      ) : allEditions.length === 0 ? (
        <EmptyState title={t("homeEmpty")} />
      ) : (
        <>
          <ListCount
            shown={paged.items.length}
            total={paged.meta.total}
            label={
              visibleEditions.length === allEditions.length && paged.meta.pages <= 1
                ? i18nT(locale, "dashboard:list.count", { count: allEditions.length })
                : i18nT(locale, "dashboard:list.countFiltered", {
                    shown: paged.items.length,
                    total: paged.meta.total,
                  })
            }
          />
          {paged.items.length === 0 ? (
            <EmptyState title={i18nT(locale, "dashboard:list.emptyFiltered")}>
              <Button variant="outline" onClick={clearFilters}>
                {i18nT(locale, "dashboard:list.clearFilters")}
              </Button>
            </EmptyState>
          ) : (
            <div className="ref-edition-grid">
              {paged.items.map((card) => {
                const editionId = card.edition_id ?? card.id
                const tournamentName =
                  asText(card.name) || asText(card.tournamentName) || `Edition #${editionId}`
                const editionLabel = asText(card.edition_name) || asText(card.name)
                const art = editionArtUrl(card)
                const icon = asText(card.icon) || art
                const teamSize = card.team_size ?? card.teamSize
                const dates = formatDateRange(card.starts_at, card.ends_at, locale)
                const roles = card.staff_roles ?? []
                const tournament: StaffTournament | undefined =
                  card.tournament_id != null
                    ? { id: card.tournament_id, name: tournamentName, logo_url: icon }
                    : undefined
                const normalizedEdition: StaffEdition = {
                  ...card,
                  id: editionId,
                  name: editionLabel,
                  tournamentName,
                }

                return (
                  <article
                    key={String(editionId)}
                    className="ref-edition-card"
                    role="button"
                    tabIndex={0}
                    onClick={() => onSelectEdition(normalizedEdition, tournament)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault()
                        onSelectEdition(normalizedEdition, tournament)
                      }
                    }}
                  >
                    <div className="ref-edition-card__art">
                      {art ? (
                        <img src={art} alt="" className="ref-edition-card__image" loading="lazy" />
                      ) : (
                        <div className="ref-edition-card__fallback" />
                      )}
                      <div className="ref-edition-card__shade" />
                    </div>
                    <div className="ref-edition-card__identity">
                      <Avatar className="ref-edition-card__icon">
                        {icon ? <AvatarImage src={icon} alt="" /> : null}
                        <AvatarFallback>{tournamentName.slice(0, 2).toUpperCase()}</AvatarFallback>
                      </Avatar>
                      <div className="ref-edition-card__headline">
                        <p className="ref-edition-card__title">{tournamentName}</p>
                        {editionLabel && editionLabel !== tournamentName ? (
                          <p className="ref-edition-card__edition">{editionLabel}</p>
                        ) : null}
                      </div>
                    </div>
                    <div className="ref-edition-card__body">
                      <div className="ref-edition-card__chips">
                        {card.status ? <Badge variant="outline">{card.status}</Badge> : null}
                        {card.gamemode ? <Badge variant="secondary">{card.gamemode}</Badge> : null}
                        {teamSize ? (
                          <Badge variant="secondary">
                            {teamSize}v{teamSize}
                          </Badge>
                        ) : null}
                        {roles.map((role) => (
                          <Badge key={role} variant="default">
                            {formatRoleLabel(role)}
                          </Badge>
                        ))}
                      </div>
                      {dates ? <p className="ref-edition-card__meta">{dates}</p> : null}
                    </div>
                  </article>
                )
              })}
            </div>
          )}
          <ListPagination
            page={paged.meta.page}
            pages={paged.meta.pages}
            total={paged.meta.total}
            limit={paged.meta.limit}
            from={range.from}
            to={range.to}
            disabled={editionsQuery.isFetching}
            onPageChange={setPage}
            onLimitChange={setLimit}
            labels={refereeListPaginationLabels(
              locale,
              paged.meta.page,
              paged.meta.pages,
              range.from,
              range.to,
              paged.meta.total,
            )}
          />
        </>
      )}
    </Stack>
  )
}
