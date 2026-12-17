"use client"

import { createContext, useContext, type ReactNode } from "react"
import type { PortalCollectionQuery, PortalDataItem } from "./data-bindings"

export type PortalActionPayload = Record<string, unknown>

export type PortalDataBag = {
  /** Rows for a curated source id (pre-filter). */
  itemsForSource: (source: string) => PortalDataItem[]
  loading?: boolean
  /** Host app wires register / schedule / lobby join / navigate. */
  runAction?: (
    action: string,
    payload: PortalActionPayload,
  ) => void | Promise<void>
  actionPending?: boolean
}

const PortalDataContext = createContext<PortalDataBag | null>(null)
const PortalItemContext = createContext<PortalDataItem | null>(null)

export function PortalDataBridge({
  value,
  children,
}: {
  value: PortalDataBag | null
  children: ReactNode
}) {
  return <PortalDataContext.Provider value={value}>{children}</PortalDataContext.Provider>
}

export function PortalItemScope({
  item,
  children,
}: {
  item: PortalDataItem
  children: ReactNode
}) {
  return <PortalItemContext.Provider value={item}>{children}</PortalItemContext.Provider>
}

export function usePortalDataBag(): PortalDataBag | null {
  return useContext(PortalDataContext)
}

export function usePortalItem(): PortalDataItem | null {
  return useContext(PortalItemContext)
}

export type { PortalCollectionQuery, PortalDataItem }
