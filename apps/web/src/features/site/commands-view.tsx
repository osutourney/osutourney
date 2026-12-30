"use client"

import { EmptyState } from "@osutourney/ui"
import { FilterSelect, ListCount, ListFilters } from "@/components/list-filters"
import { ListPagination } from "@/components/list-pagination"
import { SiteContent } from "@/components/site-content"
import { ROLE_ORDER } from "@/features/site/commands-model"
import { CommandItem } from "@/features/site/command-item"
import type { CommandsPageModel } from "@/features/site/use-commands-page"

export function CommandsView({ model }: { model: CommandsPageModel }) {
  const {
    t,
    filters,
    paging,
    query,
    page,
    visible,
    categoryOptions,
    notes,
    error,
  } = model

  return (
    <SiteContent as="main">
      <div className="site-bot-commands-commands__commands-page-box">
        <h1 className="site-bot-commands-commands__commands-page-h1">{t("commands.title")}</h1>
        <p className="site-bot-commands-commands__commands-page-p-muted">
          {t("commands.description")}
        </p>
      </div>

      {error ? (
        <EmptyState title={t("commands.loadError")} description={t("commands.loadErrorHint")} />
      ) : (
        <>
          {notes?.length ? (
            <div className="site-bot-commands-commands__commands-page-grid">
              {notes.map((note) => (
                <p key={note}>{note}</p>
              ))}
            </div>
          ) : null}

          <ListFilters
            search={filters.values.q}
            onSearchChange={(q) => filters.set({ q })}
            searchPlaceholder={t("commands.searchPlaceholder")}
            activeCount={filters.activeCount}
            onClear={filters.clear}
          >
            <FilterSelect
              label={t("commands.rolesLabel")}
              value={filters.values.role}
              onChange={(role) => filters.set({ role })}
              options={ROLE_ORDER.map((role) => ({
                value: role,
                label: t(`commands.roles.${role}`),
              }))}
            />
            <FilterSelect
              label={t("commands.categoryLabel")}
              value={filters.values.category}
              onChange={(category) => filters.set({ category })}
              options={categoryOptions}
            />
          </ListFilters>

          {query.isLoading ? <p className="list-filters__count">{t("common.loading")}</p> : null}
          {query.isError ? (
            <EmptyState title={t("commands.loadError")} description={t("commands.loadErrorHint")} />
          ) : null}
          {page.meta.total > 0 ? (
            <ListCount shown={visible.length} total={page.meta.total} />
          ) : null}

          {!query.isLoading && !query.isError && visible.length === 0 ? (
            <EmptyState title={t("commands.empty")} description={t("commands.emptyHint")} />
          ) : (
            <div className="site-bot-commands-commands__commands-page-grid-2">
              {visible.map((row) => (
                <CommandItem key={`${row.group.name}:${row.command.name}`} row={row} />
              ))}
            </div>
          )}
          <ListPagination
            page={page.meta.page}
            limit={page.meta.limit}
            total={page.meta.total}
            pages={page.meta.pages}
            shown={visible.length}
            disabled={query.isFetching}
            onPageChange={paging.setPage}
            onLimitChange={paging.setLimit}
          />
        </>
      )}
    </SiteContent>
  )
}
