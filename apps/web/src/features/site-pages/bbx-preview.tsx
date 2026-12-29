"use client"

import type { Diagnostic } from "@bbxlang/html/editor"
import { BBX_SITE_ACTION_NAMES } from '@osutourney/contracts/bbx-actions';
import { Text } from "@osutourney/ui"
import { useDeferredValue, useEffect, useMemo, useState } from "react"
import { useNotify } from "@/components/notify/toast"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { BbxRuntime } from "./bbx-runtime"
import { drawSheet } from "./bbx-sheet"

export type Bbxlang = typeof import("@bbxlang/html/editor")

/** Loaded on demand: the editor build (render + lint in one module) is ~375 KB gzipped. */
let loading: Promise<Bbxlang> | null = null
export const loadBbxlang = () => (loading ??= import("@bbxlang/html/editor"))

/** The editor build of bbxlang, once loaded (`null` while loading, `false` if it failed). */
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
 * Live preview for the sheet editor: the view the public site renders with `data` (context
 * with labels resolved, plus `t`) and `lint` diagnostics against the site actions and the data. Actions are stubs that only say what they would do.
 */
export function BbxPreview({
  source,
  data,
  origin,
  width,
}: {
  source: string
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
    const diagnostics: Diagnostic[] = bbx.lint(deferred, {
      actions: BBX_SITE_ACTION_NAMES,
      ...(data ? { data } : {}),
    })
    return { view: drawSheet(bbx, deferred, data ?? {}, origin), diagnostics }
  }, [bbx, data, deferred, origin])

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
        <BbxRuntime className="bbx-view" view={result.view} actions={actions} locale={lng} />
      </div>
    </>
  )
}
