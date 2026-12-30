import { t as i18nT, type Locale } from "@osutourney/i18n"
import { IconHome } from "@tabler/icons-react"
import type { RefereeMessageKey } from "../../lib/i18n"
import { tabMatchIndex, type OpenMatchTab } from "../../lib/match-tabs"

type RefWorkspaceTabsProps = {
  t: (key: RefereeMessageKey) => string
  locale: Locale
  openTabs: OpenMatchTab[]
  activeTabId: string
  onSelectTab: (id: string) => void
  onCloseTab: (id: string) => void
}

/** Navigation / Multi-match tabs */
export function RefWorkspaceTabs({
  t,
  locale,
  openTabs,
  activeTabId,
  onSelectTab,
  onCloseTab,
}: RefWorkspaceTabsProps) {
  return (
    <nav className="ref-shell__tabs" aria-label="Workspace tabs">
      <button
        type="button"
        className={`ref-shell__tab${activeTabId === "home" ? " ref-shell__tab--active" : ""}`}
        onClick={() => onSelectTab("home")}
      >
        <IconHome size={15} />
        <span>{i18nT(locale, "nav.home")}</span>
      </button>

      {openTabs.map((tab) => {
        const id = String(tab.lobby.id)
        const idx = tabMatchIndex(tab.lobby.settings)
        const indexLabel = idx != null
          ? t("matchIndexBadge").replace("{n}", String(idx))
          : null
        return (
          <button
            key={id}
            type="button"
            className={`ref-shell__tab${activeTabId === id ? " ref-shell__tab--active" : ""}`}
            onClick={() => onSelectTab(id)}
          >
            {indexLabel ? <span className="ref-shell__tab-index">{indexLabel}</span> : null}
            <span>{tab.lobby.name}</span>
            <span
              role="button"
              tabIndex={0}
              className="ref-shell__tab-close"
              aria-label="Close tab"
              onClick={(e) => {
                e.stopPropagation()
                onCloseTab(id)
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.stopPropagation()
                  onCloseTab(id)
                }
              }}
            >
              ×
            </span>
          </button>
        )
      })}
    </nav>
  )
}
