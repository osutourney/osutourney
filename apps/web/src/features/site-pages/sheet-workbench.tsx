"use client"

import type { BbxEditionContext, BbxTournamentContext } from '@osutourney/contracts/bbx-context';
import { BBX_SITE_ACTIONS } from '@osutourney/contracts/bbx-actions';
import { BBX_EDITION_VIEWS } from '@osutourney/contracts/bbx-context';
import { SITE_PAGE_BBCODE_MAX, type SiteViewKey } from '@osutourney/contracts/site-pages';
import {
  Button,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  Heading,
  Input,
  Text,
  Textarea,
  Toolbar,
} from "@osutourney/ui"
import { useQuery } from "@tanstack/react-query"
import { useMemo, useRef, useState } from "react"
import { FormField } from "@/components/form-field"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { apiGet } from "@/lib/api"
import { BbxPreview, useBbxlang } from "./bbx-preview"
import { InsertMenu } from "./insert-menu"
import { bbxMessages, contextLanguage, contextOrigin, resolveLabels } from "./bbx-sheet"
import type { SitePagesScope } from "./site-pages-api"
import "./site-pages-editor.css"

const WIDTHS = [
  { value: 375, label: "dashboard:sitePages.width375" },
  { value: 768, label: "dashboard:sitePages.width768" },
  { value: 1280, label: "dashboard:sitePages.width1280" },
] as const

const needsEntity = (scope: SitePagesScope | null, view: SiteViewKey | null) =>
  Boolean(scope?.kind === "edition" && view && BBX_EDITION_VIEWS[view as keyof typeof BBX_EDITION_VIEWS]?.entity)

/** Data the preview renders with: the real context of the view (drafts included, `me` of the editor). */
function useSheetContext(scope: SitePagesScope | null, view: SiteViewKey | null, lng: string, entityId: string) {
  const id = entityId.trim()
  const query = new URLSearchParams({ lng: lng === "en" ? "en" : "es", preview: "1" })
  if (scope?.kind === "edition") query.set("view", view ?? "rules")
  if (needsEntity(scope, view) && /^\d+$/.test(id)) query.set("id", id)
  const path =
    scope?.kind === "edition"
      ? `/bbx/editions/${encodeURIComponent(scope.id)}/context?${query}`
      : `/bbx/tournaments/${encodeURIComponent(scope?.id ?? "")}/context?view=home&lng=${query.get("lng")}`
  return useQuery({
    queryKey: ["bbx-editor-context", path],
    queryFn: () => apiGet<BbxEditionContext | BbxTournamentContext>(path),
    enabled: scope !== null,
    staleTime: 30_000,
  })
}

/**
 * Code and live preview of a sheet with the real data of `scope`, at phone, tablet and desktop
 * widths.
 */
export function SheetWorkbench({
  code,
  onCode,
  scope,
  view,
}: {
  code: string
  onCode: (code: string) => void
  scope: SitePagesScope | null
  /** View whose data the preview gets; null for custom pages. */
  view: SiteViewKey | null
}) {
  const { t, lng } = useSiteI18n()
  const bbx = useBbxlang()
  const field = useRef<HTMLTextAreaElement>(null)
  const [width, setWidth] = useState<number>(1280)
  const [entity, setEntity] = useState<{ view: SiteViewKey | null; id: string }>({ view, id: "" })
  const entityId = entity.view === view ? entity.id : ""
  const context = useSheetContext(scope, view, lng, entityId)
  const locale = contextLanguage(context.data ?? {}, lng)
  const messages = useMemo(() => bbxMessages(locale), [locale])
  const data = useMemo(
    () => (context.data ? { ...resolveLabels(context.data, messages), t: messages } : null),
    [context.data, messages],
  )
  const origin = context.data ? contextOrigin(context.data as { edition?: { href?: string } }) : null
  const components = useMemo(() => (bbx ? bbx.components : []), [bbx])

  return (
    <>
      <div className="site-pages-editor__panes">
        <div className="site-pages-editor__source">
          <InsertMenu field={field} code={code} onCode={onCode} />
          <FormField
            label={t("dashboard:sitePages.code")}
            description={t("dashboard:sitePages.remaining", { count: SITE_PAGE_BBCODE_MAX - code.length })}
          >
            <Textarea
              ref={field}
              className="site-pages-editor__code"
              spellCheck={false}
              value={code}
              maxLength={SITE_PAGE_BBCODE_MAX}
              onChange={(e) => onCode(e.target.value)}
            />
          </FormField>
        </div>
        <div className="site-pages-editor__preview">
          <Toolbar>
            <Text muted className="site-pages-editor__preview-label">
              {t("dashboard:sitePages.preview")}
            </Text>
            {WIDTHS.map(({ value, label }) => (
              <Button key={value} size="sm" variant={width === value ? "default" : "ghost"} onClick={() => setWidth(value)}>
                {t(label)}
              </Button>
            ))}
          </Toolbar>
          {needsEntity(scope, view) ? (
            <FormField label={t("dashboard:sitePages.entityId")} description={t("dashboard:sitePages.entityIdHint")}>
              <Input
                value={entityId}
                inputMode="numeric"
                maxLength={18}
                onChange={(e) => setEntity({ view, id: e.target.value })}
              />
            </FormField>
          ) : null}
          {context.isError ? <Text muted>{t("dashboard:sitePages.contextFailed")}</Text> : null}
          <BbxPreview source={code} data={data} origin={origin} width={width} />
        </div>
      </div>

      <Collapsible>
        <CollapsibleTrigger render={<Button variant="ghost" size="sm" />}>
          {t("dashboard:sitePages.reference")}
        </CollapsibleTrigger>
        <CollapsibleContent>
          <div className="site-pages-editor__reference">
            <section>
              <Heading level={4}>{t("dashboard:sitePages.components")}</Heading>
              <ul>
                {components.map((component) => (
                  <li key={component.name}>
                    <code>
                      [{component.name}
                      {component.attrs.map((attr) => ` ${attr.name}`).join("")}]
                    </code>
                    {component.doc ? <small> — {component.doc}</small> : null}
                  </li>
                ))}
              </ul>
            </section>
            <section>
              <Heading level={4}>{t("dashboard:sitePages.actions")}</Heading>
              <ul>
                {BBX_SITE_ACTIONS.map((action) => (
                  <li key={action.name}>
                    <code>
                      [{action.type} action={action.name}]
                    </code>
                    <small> — {action.doc}</small>
                  </li>
                ))}
              </ul>
            </section>
            <section>
              <Heading level={4}>{t("dashboard:sitePages.context")}</Heading>
              <pre className="site-pages-editor__json">{context.data ? JSON.stringify(context.data, null, 2) : "…"}</pre>
            </section>
          </div>
        </CollapsibleContent>
      </Collapsible>
    </>
  )
}
