"use client"

import { BBX_SITE_ACTION_NAMES, SITE_COMPONENTS_LIBRARY } from "@osutourney/contracts"
import { Text } from "@osutourney/ui"
import type { Diagnostic } from "bbxlang"
import { useDeferredValue, useEffect, useMemo, useState } from "react"
import { useNotify } from "@/components/notify/toast"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { BbxRuntime } from "./bbx-runtime"
import { localizeHrefs } from "./bbx-sheet"

export type Bbxlang = typeof import("bbxlang")

/** Loaded on demand: the full build (render + lint) embeds ~0.5 MB of WebAssembly. */
let loading: Promise<Bbxlang> | null = null
export const loadBbxlang = () => (loading ??= import("bbxlang"))

/** The full bbxlang build, once loaded (`null` while loading, `false` if it failed). */
export function useBbxlang(): Bbxlang | null | false {
  const [bbx, setBbx] = useState<Bbxlang | null | false>(null)
  useEffect(() => {
    let alive = true
    loadBbxlang()
      .then((mod) => alive && setBbx(mod))
      .catch((error: unknown) => {
        console.error("bbxlang failed to load", error)
        if (alive) setBbx(false)
      })
    return () => {
      alive = false
    }
  }, [])
  return bbx
}

/**
 * Live preview for the sheet editor: the HTML the public site renders with `data` (context
 * with labels resolved, plus `t`) and `lint` diagnostics against the site actions, the
 * `ot-*` library and the data. Actions are stubs that only say what they would do.
 */
export function BbxPreview({
  source,
  components: library,
  data,
  origin,
  width,
}: {
  source: string
  /** Source of the `ot-*` library. */
  components: string
  data: Record<string, unknown> | null
  origin: string | null
  width: number
}) {
  const { t, lng } = useSiteI18n()
  const notify = useNotify()
  const bbx = useBbxlang()
  const deferred = useDeferredValue(source)

  const result = useMemo(() => {
    if (!bbx) return null
    const components = { [SITE_COMPONENTS_LIBRARY]: library }
    const diagnostics: Diagnostic[] = bbx.lint(deferred, {
      actions: BBX_SITE_ACTION_NAMES,
      components,
      ...(data ? { data } : {}),
    })
    const html = localizeHrefs(bbx.render(deferred, data ?? {}, { components }), origin)
    return { html, diagnostics }
  }, [bbx, data, deferred, library, origin])

  const actions = useMemo(
    () =>
      Object.fromEntries(
        BBX_SITE_ACTION_NAMES.map((name) => [
          name,
          () => notify.info(t("dashboard:sitePages.actionStub", { name })),
        ]),
      ),
    [notify, t],
  )

  if (bbx === false) return <Text muted>{t("dashboard:sitePages.previewFailed")}</Text>
  if (!result) return <Text muted>{t("dashboard:sitePages.previewLoading")}</Text>

  return (
    <>
      {result.diagnostics.length > 0 ? (
        <ul className="site-pages-editor__diagnostics" aria-label={t("dashboard:sitePages.diagnostics")}>
          {result.diagnostics.map((d, i) => (
            <li key={`${d.code}-${d.span.start}-${i}`} data-severity={d.severity}>
              <code>
                {d.file ? `${d.file} ` : ""}
                {d.range.start.line}:{d.range.start.column} {d.code}
              </code>{" "}
              {d.message}
              {d.hint ? <small> — {d.hint}</small> : null}
            </li>
          ))}
        </ul>
      ) : null}
      <div className="site-pages-editor__frame" data-width={width}>
        <BbxRuntime className="bbx-view" html={result.html} actions={actions} locale={lng} />
      </div>
    </>
  )
}
