"use client"

import "@osutourney/i18n/dashboard"
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  Badge,
  EmptyState,
  LoadingState,
  PageHeader,
  Stack,
} from "@osutourney/ui"
import { useQuery } from "@tanstack/react-query"
import { useMemo } from "react"
import { ListCount, ListFilters } from "@/components/list-filters"
import { ListPagination } from "@/components/list-pagination"
import { SiteContent } from "@/components/site-content"
import { asPagedList, withPageParams } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"
import { useUrlFilters } from "@/lib/use-url-filters"
import { getSiteContributors } from "@/features/site/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { contributorLinks } from "@/features/contributors/contributor-links"
import "@/components/shells/site-contributors.css"

function contributorAvatar(row: Record<string, unknown>): string | undefined {
  const fromLinks =
    row.links && typeof row.links === "object"
      ? (row.links as Record<string, unknown>).avatar
      : undefined
  if (typeof fromLinks === "string" && fromLinks.trim()) return fromLinks.trim()
  if (typeof row.avatar === "string" && row.avatar.trim()) return row.avatar.trim()
  return undefined
}

function contributorBio(row: Record<string, unknown>): string | null {
  const bio = row.bio ?? row.description
  if (bio != null && String(bio).trim()) return String(bio)
  return null
}

export function ContributorsClient({ initial }: { initial?: unknown }) {
  const { t } = useSiteI18n()
  const filters = useUrlFilters(["q"] as const, { searchKey: "q" })
  const paging = useListPage()
  const useInitial =
    paging.page === 1 && paging.limit === 20 && !filters.values.q && initial != null
  const query = useQuery({
    queryKey: ["contributors", paging.page, paging.limit, filters.values.q],
    queryFn: () =>
      getSiteContributors(withPageParams({ q: filters.values.q }, paging.page, paging.limit)),
    initialData: useInitial ? initial : undefined,
  })
  const page = useMemo(() => asPagedList<Record<string, unknown>>(query.data, paging.limit), [query.data, paging.limit])
  const items = page.items

  return (
    <SiteContent as="main">
      <PageHeader title={t("contributors.title")} description={t("contributors.description")} />

      <ListFilters
        search={filters.values.q}
        onSearchChange={(q) => filters.set({ q })}
        searchPlaceholder={t("dashboard:list.search")}
        activeCount={filters.activeCount}
        onClear={filters.clear}
      />
      {page.meta.total > 0 ? <ListCount shown={items.length} total={page.meta.total} /> : null}

      {query.isLoading && !query.data ? <LoadingState /> : null}

      {query.error ? (
        <EmptyState
          title={t("contributors.loadError")}
          description={t("contributors.loadErrorHint")}
        />
      ) : null}

      {!query.isLoading && !query.error && items.length === 0 ? (
        <EmptyState title={t("contributors.empty")} />
      ) : null}

      {!query.error && items.length > 0 ? (
        <ul className="site-contributors__ul-grid">
          {items.map((row) => {
            const id = String(row.id ?? row.name ?? "")
            const name =
              row.name != null && String(row.name).trim()
                ? String(row.name)
                : t("contributors.title")
            const roles = Array.isArray(row.roles)
              ? (row.roles as string[]).filter(Boolean)
              : []
            const links = contributorLinks(row.links)
            const avatar = contributorAvatar(row)
            const bio = contributorBio(row)
            const title =
              row.title != null && String(row.title).trim() ? String(row.title) : null

            return (
              <li key={id} className="site-contributors__li-row">
                <Avatar className="site-contributors__avatar">
                  {avatar ? <AvatarImage src={avatar} alt="" /> : null}
                  <AvatarFallback>{name.slice(0, 2).toUpperCase()}</AvatarFallback>
                </Avatar>
                <Stack spacing="tight" className="site-contributors__body">
                  <div>
                    <p className="site-contributors__p">{name}</p>
                    {title ? <p className="site-contributors__p-muted">{title}</p> : null}
                    {bio ? <p className="site-contributors__p-muted">{bio}</p> : null}
                  </div>
                  {roles.length > 0 ? (
                    <div className="site-contributors__row">
                      {roles.map((role) => (
                        <Badge key={role} variant="secondary">
                          {role}
                        </Badge>
                      ))}
                    </div>
                  ) : null}
                  {links.length > 0 ? (
                    <ul className="site-contributors__ul">
                      {links.map((link) => (
                        <li key={link.key}>
                          <a
                            href={link.href}
                            target="_blank"
                            rel="noreferrer"
                            className="site-contributors__a"
                          >
                            {link.label}
                          </a>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </Stack>
              </li>
            )
          })}
        </ul>
      ) : null}
      <ListPagination
        page={page.meta.page}
        limit={page.meta.limit}
        total={page.meta.total}
        pages={page.meta.pages}
        shown={items.length}
        disabled={query.isFetching}
        onPageChange={paging.setPage}
        onLimitChange={paging.setLimit}
      />
    </SiteContent>
  )
}