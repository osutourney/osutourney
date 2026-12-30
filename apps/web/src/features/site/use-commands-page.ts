"use client"

import type { BotCommandPageView } from "@osutourney/contracts/read-views"
import { useMemo } from "react"
import { useQuery } from "@tanstack/react-query"
import { apiGet } from "@/lib/api"
import { asPagedList, withPageParams } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"
import type { BotHelpCommand, BotHelpGroup } from "@/features/site/bot-commands-types"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { useUrlFilters } from "@/lib/use-url-filters"
import { FILTER_KEYS, type CommandPageItem, type CommandRow, commandUsage, capitalize } from "@/features/site/commands-model"

export function useCommandsPage({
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

  return {
    t,
    filters,
    paging,
    query,
    page,
    visible,
    categoryOptions,
    notes,
    error,
  }
}

export type CommandsPageModel = ReturnType<typeof useCommandsPage>
