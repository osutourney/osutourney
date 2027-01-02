"use client"

import "@osutourney/i18n/dashboard"

import type { View } from "@bbxlang/html"
import { BBX_SITE_ACTION_NAMES } from '@osutourney/contracts/bbx-actions';
import {
  SHEET_PREVIEW_READY,
  sheetPreviewMessageSchema,
  type SheetPreviewMessage,
} from '@osutourney/contracts/site-pages';
import {
  Sidebar,
  SidebarContent,
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
  Text,
} from "@osutourney/ui"
import { useEffect, useMemo, useState, type CSSProperties, type SyntheticEvent } from "react"
import { useNotify } from "@/components/notify/toast"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { useUiPortalHost } from "@/hooks/use-ui-portal-host"
import { BbxRuntime } from "./bbx-runtime"
import "@/components/shells/shell.css"

/** Links and forms of the sheet stay on the preview. */
const stay = (event: SyntheticEvent) => {
  if (event.type === "click" && !(event.target as Element).closest("a[href]")) return
  event.preventDefault()
}

/**
 * The public page of a sheet inside the editor's frame: same shell, theme and width as the site,
 * so its media queries behave as they will there. Actions only say what they would do.
 */
export function SheetPreviewSurface({ lng }: { lng: string }) {
  const { t } = useSiteI18n(lng)
  const notify = useNotify()
  const portalHost = useUiPortalHost()
  const [message, setMessage] = useState<SheetPreviewMessage | null>(null)

  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== window.parent) return
      const parsed = sheetPreviewMessageSchema.safeParse(event.data)
      if (parsed.success) setMessage(parsed.data)
    }
    window.addEventListener("message", receive)
    window.parent.postMessage({ type: SHEET_PREVIEW_READY }, window.location.origin)
    return () => window.removeEventListener("message", receive)
  }, [])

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

  if (!message) return <Text muted>{t("dashboard:sitePages.previewLoading")}</Text>

  return (
    <SidebarProvider>
      <div
        ref={portalHost}
        className={`dash-shell dash-shell--sidebar portal-shell${message.surface === "tournament" ? " tournament-hub" : ""}`}
        style={message.themeStyle as CSSProperties}
        lang={message.locale}
      >
        <div className="portal-shell__backdrop" aria-hidden />
        <Sidebar collapsible="icon" variant="inset">
          <SidebarContent />
        </Sidebar>
        <SidebarInset className="dash-shell__inset">
          <header className="dash-shell__topbar dashboard-shell__header portal-shell__header">
            <div className="dashboard-shell__header-inner portal-shell__header-inner">
              <SidebarTrigger />
              <div className="portal-shell__header-meta">
                <Text className="portal-shell__header-title">{message.title}</Text>
              </div>
            </div>
          </header>
          <div className="dash-shell__content dashboard-shell__body" onClickCapture={stay} onSubmitCapture={stay}>
            <BbxRuntime
              className="bbx-view"
              view={message.view as unknown as View}
              actions={actions}
              locale={message.locale}
            />
          </div>
        </SidebarInset>
      </div>
    </SidebarProvider>
  )
}
