"use client"

import { Button, Stack, Text, Toolbar } from "@osutourney/ui"
import { useRef, useState } from "react"
import {
  uploadEditionPortalMedia,
  uploadTournamentPortalMedia,
} from "@/features/dashboard/api"

export type PortalMediaSource = {
  icon?: string | null
  cover?: string | null
  banner?: string | null
  favicon?: string | null
  mediaLibrary?: unknown
}

function collectUrls(source: PortalMediaSource | null | undefined): string[] {
  if (!source) return []
  const fromSlots = [source.icon, source.cover, source.banner, source.favicon].filter(
    (u): u is string => typeof u === "string" && u.trim().length > 0,
  )
  const fromLibrary = Array.isArray(source.mediaLibrary)
    ? source.mediaLibrary.filter((u): u is string => typeof u === "string" && u.trim().length > 0)
    : []
  return [...new Set([...fromLibrary, ...fromSlots])]
}

export function PortalMediaPicker({
  ownerId,
  scope = "edition",
  source,
  value,
  onPick,
  onLibraryChange,
  t,
  onError,
  onUploaded,
}: {
  ownerId: string
  scope?: "edition" | "tournament"
  source: PortalMediaSource | null | undefined
  value?: string | null
  onPick: (url: string) => void
  onLibraryChange?: (portal: Record<string, unknown>) => void
  t: (key: string, vars?: Record<string, string | number>) => string
  onError: (message: string) => void
  onUploaded?: () => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const urls = collectUrls(source)
  const canUpload = ownerId.trim().length > 0

  async function onFile(file: File | undefined) {
    if (!file) return
    if (!canUpload) {
      onError(t("dashboard:portal.mediaMissingOwner"))
      return
    }
    setBusy(true)
    try {
      const res = scope === "tournament"
        ? await uploadTournamentPortalMedia(ownerId, file)
        : await uploadEditionPortalMedia(ownerId, file)
      if (res.url) {
        onPick(res.url)
        if (res.portal && onLibraryChange) onLibraryChange(res.portal as Record<string, unknown>)
        onUploaded?.()
      }
    } catch (e) {
      onError(String(e))
    } finally {
      setBusy(false)
      if (inputRef.current) inputRef.current.value = ""
    }
  }

  return (
    <Stack spacing="tight" className="portal-media-picker">
      <Toolbar>
        <Button
          size="sm"
          variant="secondary"
          disabled={busy || !canUpload}
          onClick={() => inputRef.current?.click()}
        >
          {busy ? t("dashboard:portal.mediaUploading") : t("dashboard:portal.mediaUpload")}
        </Button>
        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          hidden
          onChange={(e) => void onFile(e.target.files?.[0])}
        />
      </Toolbar>
      {urls.length === 0 ? (
        <Text muted>{t("dashboard:portal.mediaEmpty")}</Text>
      ) : (
        <ul className="portal-media-picker__grid" aria-label={t("dashboard:portal.mediaLibrary")}>
          {urls.map((url) => {
            const selected = value === url
            return (
              <li key={url}>
                <button
                  type="button"
                  className={
                    selected
                      ? "portal-media-picker__thumb is-selected"
                      : "portal-media-picker__thumb"
                  }
                  title={url}
                  onClick={() => onPick(url)}
                >
                  <img src={url} alt="" />
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {value ? (
        <Text muted className="portal-media-picker__current">
          {t("dashboard:portal.mediaSelected")}
        </Text>
      ) : null}
    </Stack>
  )
}
