"use client"

import type { SiteTemplateDto, SiteTemplateKey } from '@osutourney/contracts/site-templates';
import { useQuery } from "@tanstack/react-query"
import { apiGet } from "@/lib/api"

export const siteTemplateQueryKey = (key: SiteTemplateKey) => ["site-template", key] as const

/** A shared template of the site (`tournament:home`, `edition:<view>`). */
export function useSiteTemplate(key: SiteTemplateKey | null) {
  return useQuery({
    queryKey: siteTemplateQueryKey(key ?? "tournament:home"),
    queryFn: () => apiGet<SiteTemplateDto>(`/site/templates/${key}`),
    enabled: key !== null,
  })
}
