"use client"

import type { Diagnostic } from "@bbxlang/html/editor"
import type { BbxEditionContext, BbxTournamentContext } from '@osutourney/contracts/bbx-context';
import { BBX_SITE_ACTION_NAMES } from '@osutourney/contracts/bbx-actions';
import { BBX_EDITION_VIEWS } from '@osutourney/contracts/bbx-context';
import {
  SHEET_PREVIEW_RENDER,
  SITE_PAGE_BBCODE_MAX,
  type SheetPreviewMessage,
  type SiteViewKey,
} from '@osutourney/contracts/site-pages';
import { Button, IconButton, Input, Text } from "@osutourney/ui"
import {
  IconArrowsMaximize,
  IconArrowsMinimize,
  IconDeviceDesktop,
  IconDeviceMobile,
  IconDeviceTablet,
  IconWand,
} from "@tabler/icons-react"
import { useQuery } from "@tanstack/react-query"
import {
  useDeferredValue,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react"
import { useNotify } from "@/components/notify/toast"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { apiGet } from "@/lib/api"
import { drawSheet, bbxMessages, contextLanguage, contextOrigin, resolveLabels } from "./bbx-sheet"
import { InsertMenu } from "./insert-menu"
import type { SitePagesScope } from "./site-pages-api"
import { applyEdits, changedRange } from "./sheet-code"
import { SheetCodeEditor, type SheetCodeHandle } from "./sheet-code-editor"
import { SheetPreviewFrame } from "./sheet-preview-frame"
import { SheetReference } from "./sheet-reference"
import { insertSnippet, type SheetSnippet } from "./sheet-snippets"
import { useBbxlang } from "./use-bbxlang"
import { useElementSize } from "./use-element-size"
import { useFillHeight } from "./use-fill-height"
import { usePreviewTheme } from "./use-preview-theme"
import "./site-pages-editor.css"

const WIDTHS = [
  { value: 375, label: "dashboard:sitePages.width375", Icon: IconDeviceMobile },
  { value: 768, label: "dashboard:sitePages.width768", Icon: IconDeviceTablet },
  { value: 1280, label: "dashboard:sitePages.width1280", Icon: IconDeviceDesktop },
] as const

/** Below this width code and preview take turns. */
const SPLIT_FROM = 800
const SPLIT_RANGE = { min: 25, max: 75, step: 5 }
const clampSplit = (value: number) => Math.min(SPLIT_RANGE.max, Math.max(SPLIT_RANGE.min, value))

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
 * The sheet editor: highlighted code with its problems beside the public page drawn with the
 * real data of `scope`, at phone, tablet and desktop widths. Fills the height left on screen.
 */
export function SheetWorkbench({
  code,
  onCode,
  scope,
  view,
  docKey,
  title,
  picker,
  actions,
  header,
  onSave,
}: {
  code: string
  onCode: (code: string) => void
  scope: SitePagesScope | null
  /** View whose data the preview gets; null for custom pages. */
  view: SiteViewKey | null
  /** Which sheet this is: each one has its own undo history. */
  docKey: string
  title: string
  /** Chooses the sheet, at the start of the toolbar. */
  picker: ReactNode
  /** Save, publish, restore: at the end of the toolbar. */
  actions: ReactNode
  /** Fields of the sheet, between the toolbar and the panes. */
  header?: ReactNode
  /** Ctrl+S; absent while there is nothing to save. */
  onSave?: () => void
}) {
  const { t, lng } = useSiteI18n()
  const notify = useNotify()
  const bbx = useBbxlang()
  const root = useRef<HTMLDivElement>(null)
  const panes = useRef<HTMLDivElement>(null)
  const editor = useRef<SheetCodeHandle>(null)
  const status = useId()
  const fill = useFillHeight(root)
  const rootWidth = useElementSize(root).width
  const narrow = rootWidth > 0 && rootWidth < SPLIT_FROM
  const [shown, setShown] = useState<"code" | "preview">("code")
  const [split, setSplit] = useState(50)
  const [fullscreen, setFullscreen] = useState(false)
  const [width, setWidth] = useState<number>(1280)
  const [entity, setEntity] = useState<{ view: SiteViewKey | null; id: string }>({ view, id: "" })
  const entityId = entity.view === view ? entity.id : ""
  const context = useSheetContext(scope, view, lng, entityId)
  const themeStyle = usePreviewTheme(scope)
  const locale = contextLanguage(context.data ?? {}, lng)
  const messages = useMemo(() => bbxMessages(locale), [locale])
  const data = useMemo(
    () => (context.data ? { ...resolveLabels(context.data, messages), t: messages } : null),
    [context.data, messages],
  )
  const origin = context.data ? contextOrigin(context.data as { edition?: { href?: string } }) : null
  const deferred = useDeferredValue(code)

  const diagnostics = useMemo<Diagnostic[]>(
    () => (bbx ? bbx.lint(deferred, { actions: BBX_SITE_ACTION_NAMES, ...(data ? { data } : {}) }) : []),
    [bbx, data, deferred],
  )
  const message = useMemo<SheetPreviewMessage | null>(
    () =>
      bbx
        ? {
            type: SHEET_PREVIEW_RENDER,
            view: drawSheet(bbx, deferred, data ?? {}, origin) as unknown as Record<string, unknown>,
            themeStyle,
            locale,
            surface: scope?.kind === "tournament" ? "tournament" : "edition",
            title,
          }
        : null,
    [bbx, data, deferred, origin, themeStyle, locale, scope?.kind, title],
  )

  /** Replaces the whole code through the textarea, so it can be undone. */
  function replaceCode(next: string) {
    if (next === code) return
    if (next.length > SITE_PAGE_BBCODE_MAX) {
      notify.error(t("dashboard:sitePages.tooLong"))
      return
    }
    const change = changedRange(code, next)
    const { start } = editor.current?.selection() ?? { start: change.from }
    const caret = Math.min(start, next.length)
    editor.current?.apply({ ...change, selectStart: caret, selectEnd: caret })
  }

  /** Code that does not parse is left as it is. */
  function format() {
    if (!bbx) return
    try {
      replaceCode(bbx.format(code))
    } catch (error) {
      if (!(error instanceof bbx.BbxError)) throw error
      notify.error(t("dashboard:sitePages.formatFailed"))
    }
  }

  function insert(snippet: SheetSnippet) {
    setShown("code")
    const { start, end } = editor.current?.selection() ?? { start: code.length, end: code.length }
    const result = insertSnippet(code, start, end, snippet, t("dashboard:sitePages.insert.example"))
    // After the menu gives the focus back and the code pane is on screen.
    setTimeout(() => editor.current?.apply({ from: start, to: end, ...result }))
  }

  function jump(item: Diagnostic) {
    setShown("code")
    setTimeout(() => editor.current?.jump(item.range.start.line, item.range.start.column))
  }

  const keys = useRef({ onSave, format })
  keys.current = { onSave, format }
  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.code === "KeyS") {
        event.preventDefault()
        keys.current.onSave?.()
        return
      }
      if (event.shiftKey && event.altKey && event.code === "KeyF") {
        event.preventDefault()
        keys.current.format()
        return
      }
      // A menu or drawer closes with Escape first.
      if (event.key === "Escape" && !event.defaultPrevented && !(event.target instanceof HTMLTextAreaElement)) {
        setFullscreen(false)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [])

  function drag(event: PointerEvent<HTMLDivElement>) {
    const box = panes.current?.getBoundingClientRect()
    if (!box || !event.currentTarget.hasPointerCapture(event.pointerId)) return
    setSplit(clampSplit(((event.clientX - box.left) / box.width) * 100))
  }

  function nudge(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return
    event.preventDefault()
    const step = event.key === "ArrowLeft" ? -SPLIT_RANGE.step : SPLIT_RANGE.step
    setSplit((value) => clampSplit(value + step))
  }

  const formatLabel = t("dashboard:sitePages.format")
  const fullscreenLabel = t(fullscreen ? "dashboard:sitePages.exitFullscreen" : "dashboard:sitePages.fullscreen")

  return (
    <div
      ref={root}
      className="sheet-editor"
      data-fullscreen={fullscreen || undefined}
      data-narrow={narrow || undefined}
      data-shown={shown}
      style={fill && !fullscreen ? { height: fill } : undefined}
    >
      <div className="sheet-editor__toolbar">
        {picker}
        <InsertMenu onInsert={insert} />
        <Button variant="outline" size="sm" disabled={!bbx} onClick={format} title={`${formatLabel} (Shift+Alt+F)`}>
          <IconWand className="icon" aria-hidden />
          {formatLabel}
        </Button>
        {narrow ? (
          <div className="sheet-editor__group" role="group" aria-label={t("dashboard:sitePages.viewSwitch")}>
            {(["code", "preview"] as const).map((value) => (
              <Button
                key={value}
                size="sm"
                variant={shown === value ? "default" : "ghost"}
                aria-pressed={shown === value}
                onClick={() => setShown(value)}
              >
                {t(value === "code" ? "dashboard:sitePages.codeView" : "dashboard:sitePages.preview")}
              </Button>
            ))}
          </div>
        ) : null}
        <div className="sheet-editor__group" role="group" aria-label={t("dashboard:sitePages.previewWidth")}>
          {WIDTHS.map(({ value, label, Icon }) => (
            <IconButton
              key={value}
              size="icon-sm"
              variant={width === value ? "default" : "ghost"}
              aria-pressed={width === value}
              aria-label={t(label)}
              title={t(label)}
              onClick={() => {
                setWidth(value)
                setShown("preview")
              }}
            >
              <Icon aria-hidden />
            </IconButton>
          ))}
        </div>
        <SheetReference components={bbx ? bbx.components : []} data={context.data} />
        <IconButton
          size="icon-sm"
          variant="ghost"
          aria-pressed={fullscreen}
          aria-label={fullscreenLabel}
          title={fullscreenLabel}
          onClick={() => setFullscreen((value) => !value)}
        >
          {fullscreen ? <IconArrowsMinimize aria-hidden /> : <IconArrowsMaximize aria-hidden />}
        </IconButton>
        <div className="sheet-editor__actions">{actions}</div>
      </div>

      {header ? <div className="sheet-editor__header">{header}</div> : null}
      {needsEntity(scope, view) ? (
        <label className="sheet-editor__entity">
          <span>{t("dashboard:sitePages.entityId")}</span>
          <Input
            value={entityId}
            inputMode="numeric"
            maxLength={18}
            onChange={(e) => setEntity({ view, id: e.target.value })}
          />
          <Text muted>{t("dashboard:sitePages.entityIdHint")}</Text>
        </label>
      ) : null}
      {context.isError ? <Text muted>{t("dashboard:sitePages.contextFailed")}</Text> : null}

      <div ref={panes} className="sheet-editor__panes" style={{ "--sheet-split": `${split}%` } as CSSProperties}>
        <div className="sheet-editor__source">
          <SheetCodeEditor
            key={docKey}
            ref={editor}
            code={code}
            onCode={onCode}
            bbx={bbx}
            diagnostics={diagnostics}
            label={t("dashboard:sitePages.code")}
            describedBy={status}
          />
          <div className="sheet-editor__status" id={status}>
            <span>{t("dashboard:sitePages.tabHint")}</span>
            <span>{t("dashboard:sitePages.remaining", { count: SITE_PAGE_BBCODE_MAX - code.length })}</span>
          </div>
          {bbx === false ? <Text muted>{t("dashboard:sitePages.previewFailed")}</Text> : null}
          {diagnostics.length > 0 ? (
            <ul className="sheet-editor__problems" aria-label={t("dashboard:sitePages.diagnostics")}>
              {diagnostics.map((item, i) => (
                <li key={`${item.code}-${item.span.start}-${i}`} data-severity={item.severity}>
                  <button type="button" className="sheet-editor__problem" onClick={() => jump(item)}>
                    <code>
                      {item.range.start.line}:{item.range.start.column}
                    </code>
                    <span>
                      <strong>{t(`dashboard:sitePages.severity.${item.severity}`)}</strong> {item.message}
                      {item.hint ? <small> — {item.hint}</small> : null}
                    </span>
                  </button>
                  {item.fix && !item.file ? (
                    <Button
                      size="sm"
                      variant="outline"
                      title={item.fix.message}
                      onClick={() => {
                        setShown("code")
                        // The list can be a keystroke behind the code.
                        if (deferred === code) replaceCode(applyEdits(code, item.fix!.edits))
                      }}
                    >
                      {t("dashboard:sitePages.fix")}
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        <div
          className="sheet-editor__splitter"
          role="separator"
          tabIndex={0}
          aria-orientation="vertical"
          aria-label={t("dashboard:sitePages.splitter")}
          aria-valuemin={SPLIT_RANGE.min}
          aria-valuemax={SPLIT_RANGE.max}
          aria-valuenow={Math.round(split)}
          onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
          onPointerMove={drag}
          onKeyDown={nudge}
        />
        <div className="sheet-editor__preview">
          <SheetPreviewFrame lng={lng} width={width} message={message} title={t("dashboard:sitePages.preview")} />
        </div>
      </div>
    </div>
  )
}
