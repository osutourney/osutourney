"use client"

import type { BotCommandPageView } from '@osutourney/contracts/read-views';
import {
  Badge,
  Button,
  cn,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  EmptyState,
} from "@osutourney/ui"
import { IconChevronDown, IconTerminal2 } from "@tabler/icons-react"
import { useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { FilterSelect, ListCount, ListFilters } from "@/components/list-filters"
import { ListPagination } from "@/components/list-pagination"
import { apiGet } from "@/lib/api"
import { asPagedList, withPageParams } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"
import { SiteContent } from "@/components/site-content"
import type {
  BotHelpCommand,
  BotHelpGroup,
  BotHelpRole,
} from "@/features/site/bot-commands-types"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { useUrlFilters } from "@/lib/use-url-filters"
import "@/components/shells/site-bot-commands-commands.css"

const FILTER_KEYS = ["q", "role", "category"] as const
const ROLE_ORDER: BotHelpRole[] = ["anyone", "staff", "admin"]

type CommandRow = { group: BotHelpGroup; command: BotHelpCommand; usage: string }

function roleBadgeVariant(
  role: BotHelpRole,
): "default" | "secondary" | "outline" | "destructive" {
  switch (role) {
    case "admin":
      return "destructive"
    case "staff":
      return "default"
    default:
      return "outline"
  }
}

function capitalize(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1)
}

function commandUsage(groupName: string, commandName: string) {
  if (groupName === commandName) return `/${commandName}`
  return `/${groupName} ${commandName}`
}

function writeClipboard(text: string) {
  if (typeof navigator === "undefined" || !navigator.clipboard) return
  void navigator.clipboard.writeText(text)
}

function CommandItem({ row }: { row: CommandRow }) {
  const { t } = useSiteI18n()
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const { group, command, usage } = row

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <section className="site-bot-commands-commands__group-section-section-box">
        <div className="site-bot-commands-commands__command-row">
          <CollapsibleTrigger
            className={cn(
              "site-bot-commands-commands__group-section-collapsible-trigger-row",
              "site-bot-commands-commands__group-section-collapsible-trigger",
            )}
          >
            <span className="site-bot-commands-commands__command-card-stack">
              <span className="site-bot-commands-commands__group-heading">
                <IconTerminal2 className="site-bot-commands-commands__group-section-icon-terminal2-icon" />
                <span className="site-bot-commands-commands__group-section-text">
                  {commandUsage(group.name, command.name)}
                </span>
                <Badge variant="secondary">{capitalize(group.name)}</Badge>
              </span>
              <span className="site-bot-commands-commands__group-section-muted">
                {command.description}
              </span>
            </span>
            <IconChevronDown
              className={cn(
                "site-bot-commands-commands__group-section-icon-chevron-down-muted",
                open && "site-bot-commands-commands__group-section-icon-chevron-down",
              )}
            />
          </CollapsibleTrigger>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              writeClipboard(usage)
              setCopied(true)
              window.setTimeout(() => setCopied(false), 1500)
            }}
          >
            {copied ? t("commands.copied") : t("commands.copy")}
          </Button>
        </div>
        <CollapsibleContent>
          <div className="site-bot-commands-commands__command-card-article-box">
            <div className="site-bot-commands-commands__command-card-row">
              <div className="site-bot-commands-commands__command-card-stack">
                <p className="site-bot-commands-commands__command-card-p-muted">
                  {t("commands.usage")}
                </p>
                <code className="site-bot-commands-commands__command-card-code">{usage}</code>
              </div>
              <div className="site-bot-commands-commands__command-card-row-2">
                <Badge variant={roleBadgeVariant(command.min_role)}>
                  {t(`commands.roles.${command.min_role}`)}
                </Badge>
                {command.requires_active_edition ? (
                  <Badge variant="outline">{t("commands.activeEditionRequired")}</Badge>
                ) : null}
              </div>
            </div>
          </div>
        </CollapsibleContent>
      </section>
    </Collapsible>
  )
}

type CommandPageItem = {
  group: string
  groupDescription?: string
  name: string
  description: string
  min_role: BotHelpRole
}

export function CommandsClient({
  categories,
  notes,
  error,
}: {
  categories: string[]
  notes?: string[]
  error?: string | null
}) {
  const { t, lng } = useSiteI18n()
  const filters = useUrlFilters(FILTER_KEYS, { searchKey: "q" })
  const paging = useListPage()
  const query = useQuery({
    queryKey: ["bot-commands", lng, paging.page, paging.limit, filters.values],
    queryFn: () =>
      apiGet<BotCommandPageView>(
        `/bot-commands?${new URLSearchParams(
          withPageParams(
            {
              lang: lng,
              q: filters.values.q,
              role: filters.values.role,
              category: filters.values.category,
            },
            paging.page,
            paging.limit,
          ),
        )}`,
      ),
    enabled: !error,
  })
  const page = asPagedList<CommandPageItem>(query.data, paging.limit)
  const visible = useMemo<CommandRow[]>(
    () =>
      page.items.map((item) => {
        const group: BotHelpGroup = {
          name: item.group,
          description: item.groupDescription ?? "",
          commands: [],
        }
        const command: BotHelpCommand = {
          name: item.name,
          description: item.description,
          min_role: item.min_role,
          example: commandUsage(item.group, item.name),
        }
        return { group, command, usage: commandUsage(item.group, item.name) }
      }),
    [page.items],
  )
  const categoryOptions = useMemo(() => {
    const facets = page.meta.facets
    const fromApi = facets && Array.isArray(facets.categories) ? facets.categories.map(String) : []
    return (fromApi.length ? fromApi : categories).map((name) => ({
      value: name,
      label: capitalize(name),
    }))
  }, [categories, page.meta.facets])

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
