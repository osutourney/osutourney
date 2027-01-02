"use client"

import * as React from "react"

/** Texts the kit writes itself. The app passes them in its language; English is the fallback. */
export type UiLabels = {
  all: string
  calendar: string
  close: string
  loading: string
  move: string
  noResults: string
  open: string
  reset: string
  resize: string
  showPassword: string
  sidebar: string
  toggleSidebar: string
}

const DEFAULT_LABELS: UiLabels = {
  all: "All",
  calendar: "Calendar",
  close: "Close",
  loading: "Loading…",
  move: "Move window",
  noResults: "No results",
  open: "Open",
  reset: "Reset",
  resize: "Resize window",
  showPassword: "Show password",
  sidebar: "Sidebar",
  toggleSidebar: "Toggle sidebar",
}

const UiLabelsContext = React.createContext<UiLabels>(DEFAULT_LABELS)

export function UiLabelsProvider({ labels, children }: { labels: UiLabels; children: React.ReactNode }) {
  return <UiLabelsContext.Provider value={labels}>{children}</UiLabelsContext.Provider>
}

export function useUiLabels(): UiLabels {
  return React.useContext(UiLabelsContext)
}
