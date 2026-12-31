import { statusClass, statusText } from "../../lib/status-text"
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
import {
  IconLogin2,
  IconDownload,
  IconSwords,
  IconTrash,
  IconTrophy,
} from "@tabler/icons-react"
import { useQuery } from "@tanstack/react-query"
import { useEffect, useMemo, useState } from "react"
import type { RefereeMessageKey } from "../../lib/i18n"
import {
  refereeListPaginationLabels,
  refereePageRange,
} from "../../lib/list-pagination-labels"
import { saveJsonFile } from "../../lib/local/file-dialog"
import { bundleToStaffEdition, bundleToStaffTournament } from "../../lib/local/mappers"
import {
  exportLocalBundleJson,
  listLocalBundles,
  removeLocalBundle,
  subscribeLocalStore,
} from "../../lib/local/store"
import { asPagedList, DEFAULT_LIST_LIMIT, slicePaged } from "../../lib/paged-list"
import type {
  AuthUser,
  RefereeRemoteClient,
  StaffEdition,
  StaffTournament,
} from "../../lib/remote-api"
import { ConfirmActionDialog } from "../workspace/confirm-action-dialog"
import { LocalEditionActions } from "../local/local-edition-actions"

type StaffHomeProps = {
  t: (key: RefereeMessageKey) => string
  locale: Locale
  remote: RefereeRemoteClient
  user: AuthUser | null
  onOpenLogin: () => void
  onSelectEdition: (edition: StaffEdition, tournament?: StaffTournament) => void
}

type SourceFilter = "" | "local" | "remote"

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

function isLocalCard(card: StaffEdition): boolean {
  return card.kind === "local"
}

export function StaffHome({
  t,
  locale,
  remote,
  user,
  onOpenLogin,
  onSelectEdition,
}: StaffHomeProps) {
  const [search, setSearch] = useState("")
  const [tournamentFilter, setTournamentFilter] = useState("")
  const [roleFilter, setRoleFilter] = useState("")
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>("")
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(DEFAULT_LIST_LIMIT)
  const [localTick, setLocalTick] = useState(0)
  const [deleteId, setDeleteId] = useState<string | null>(null)

  const editionsQuery = useQuery({
    queryKey: ["my-staff-editions", user?.id],
    queryFn: () => remote.listMyEditions(),
    enabled: Boolean(user),
  })

  useEffect(() => subscribeLocalStore(() => setLocalTick((n) => n + 1)), [])

  const remoteEditions = useMemo(
    () => asPagedList<StaffEdition>(editionsQuery.data).items,
    [editionsQuery.data],
  )

  const localEditions = useMemo(() => {
    void localTick
    return listLocalBundles().map((bundle) => {
      const edition = bundleToStaffEdition(bundle)
      const tournament = bundleToStaffTournament(bundle)
      return {
        ...edition,
        name: tournament.name,
        edition_name: edition.name,
        tournamentName: tournament.name,
        tournament,
      } satisfies StaffEdition
    })
  }, [localTick])

  const allEditions = useMemo(
    () => [...localEditions, ...remoteEditions],
    [localEditions, remoteEditions],
  )

  const tournamentOptions = useMemo(() => {
    const map = new Map<string, string>()
    for (const card of allEditions) {
      const tid = card.tournament_id != null ? String(card.tournament_id) : ""
      const tname = asText(card.tournamentName) || asText(card.name)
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

  const sourceOptions = useMemo(
    () => [
      { value: "local", label: t("localFilterLocal") },
      { value: "remote", label: t("localFilterRemote") },
    ],
    [t],
  )

  const visibleEditions = useMemo(() => {
    const q = search.trim().toLowerCase()
    return allEditions.filter((card) => {
      const local = isLocalCard(card)
      if (sourceFilter === "local" && !local) return false
      if (sourceFilter === "remote" && local) return false
      if (tournamentFilter && String(card.tournament_id ?? "") !== tournamentFilter) return false
      if (roleFilter && !(card.staff_roles ?? []).includes(roleFilter)) return false
      if (!q) return true
      const haystack = [
        card.name,
        card.edition_name,
        card.tournamentName,
        card.status,
        local ? "local" : "",
        ...(card.staff_roles ?? []),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
      return haystack.includes(q)
    })
  }, [allEditions, search, tournamentFilter, roleFilter, sourceFilter])

  const paged = useMemo(
    () => slicePaged(visibleEditions, page, limit),
    [visibleEditions, page, limit],
  )

  useEffect(() => {
    setPage(1)
  }, [search, tournamentFilter, roleFilter, sourceFilter, limit])

  useEffect(() => {
    if (page > paged.meta.pages) setPage(paged.meta.pages)
  }, [page, paged.meta.pages])

  if (!user) {
    return (
      <div className="ref-gate">
        {/* The path the app walks you through, as a picture: account -> tournament -> match. */}
        <div className="ref-gate__path" aria-hidden>
          <span className="ref-gate__node ref-gate__node--on">
            <IconLogin2 size={26} />
          </span>
          <span className="ref-gate__link" />
          <span className="ref-gate__node">
            <IconTrophy size={26} />
          </span>
          <span className="ref-gate__link" />
          <span className="ref-gate__node">
            <IconSwords size={26} />
          </span>
        </div>
        <h1 className="ref-gate__title">{t("signInTitle")}</h1>
        <p className="ref-gate__body">{t("signInBody")}</p>
        <Button size="lg" onClick={onOpenLogin}>
          <IconLogin2 size={20} />
          <span>{t("signIn")}</span>
        </Button>
      </div>
    )
  }

  const activeCount =
    (tournamentFilter ? 1 : 0) + (roleFilter ? 1 : 0) + (sourceFilter ? 1 : 0)
  const clearFilters = () => {
    setSearch("")
    setTournamentFilter("")
    setRoleFilter("")
    setSourceFilter("")
  }

  const range = refereePageRange(
    paged.meta.page,
    paged.meta.limit,
    paged.meta.total,
    paged.items.length,
  )

  async function handleExport(editionId: string, name: string) {
    const json = exportLocalBundleJson(editionId)
    const safe = name.replace(/[^\w.-]+/g, "_").slice(0, 64) || "local-edition"
    await saveJsonFile(`${safe}.json`, json)
  }

  function handleDelete() {
    if (!deleteId) return
    removeLocalBundle(deleteId)
    setDeleteId(null)
    setLocalTick((n) => n + 1)
  }

  const loading = editionsQuery.isLoading && localEditions.length === 0
  const empty = !loading && allEditions.length === 0

  return (
    <Stack spacing="loose">
      <div>
        <div className="ref-local-section__head">
          <div>
            <Text style={{ fontWeight: 700, fontSize: "1.25rem" }}>{t("homeTitle")}</Text>
            <Text muted>{t("homeSubtitle")}</Text>
          </div>
        </div>
        <LocalEditionActions
          t={t}
          onOpened={onSelectEdition}
          onStoreChanged={() => setLocalTick((n) => n + 1)}
        />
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
          label={t("localFilterSource")}
          value={sourceFilter}
          onChange={(value) => setSourceFilter((value as SourceFilter) || "")}
          options={sourceOptions}
          allLabel={t("localFilterAll")}
        />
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

      {loading ? (
        <LoadingState />
      ) : empty ? (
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
                const local = isLocalCard(card)
                const editionId = card.edition_id ?? card.id
                const tournamentName =
                  asText(card.tournamentName) ||
                  asText(card.name) ||
                  `Edition #${editionId}`
                const editionLabel = asText(card.edition_name) || asText(card.name)
                const art = editionArtUrl(card)
                const icon = asText(card.icon) || art
                const teamSize = card.team_size ?? card.teamSize
                const dates = formatDateRange(card.starts_at, card.ends_at, locale)
                const roles = card.staff_roles ?? []
                const tournament: StaffTournament | undefined =
                  card.tournament ??
                  (card.tournament_id != null
                    ? { id: card.tournament_id, name: tournamentName, logo_url: icon }
                    : undefined)
                const normalizedEdition: StaffEdition = {
                  ...card,
                  id: editionId,
                  name: local ? editionLabel : editionLabel,
                  tournamentName,
                }

                return (
                  <article
                    key={`${local ? "local" : "remote"}-${String(editionId)}`}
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
                        {local ? <Badge variant="secondary">{t("localBadge")}</Badge> : null}
                        {card.status ? <Badge variant="outline" className={statusClass("edition", card.status)}>{statusText(locale, "edition", card.status)}</Badge> : null}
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
                      {local ? (
                        <div
                          className="ref-local-section__actions"
                          onClick={(event) => event.stopPropagation()}
                          onKeyDown={(event) => event.stopPropagation()}
                        >
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => void handleExport(String(editionId), tournamentName)}
                          >
                            <IconDownload size={15} />
                            <span>{t("localExport")}</span>
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => setDeleteId(String(editionId))}
                          >
                            <IconTrash size={15} />
                            <span>{t("localDelete")}</span>
                          </Button>
                        </div>
                      ) : null}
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

      <ConfirmActionDialog
        open={Boolean(deleteId)}
        title={t("localDelete")}
        body={t("localDeleteConfirm")}
        cancelLabel={t("cancel")}
        confirmLabel={t("localDelete")}
        onOpenChange={(open) => {
          if (!open) setDeleteId(null)
        }}
        onConfirm={handleDelete}
      />
    </Stack>
  )
}
