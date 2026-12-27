import { Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, Text } from "@osutourney/ui"
import { check } from "@tauri-apps/plugin-updater"
import { relaunch } from "@tauri-apps/plugin-process"
import { getVersion } from "@tauri-apps/api/app"
import { useEffect, useState } from "react"
import type { RefereeMessageKey } from "../../lib/i18n"
import { isTauriRuntime } from "../../lib/irc-bridge"
import { DEFAULT_API_URL } from "../../lib/remote-api"
import { compareSemver } from "../../lib/semver"

type RefUpdateGateProps = {
  t: (key: RefereeMessageKey) => string
}

type DesktopPolicy = {
  minSupportedVersion?: string
  latestVersion?: string | null
}

type SoftUpdate = {
  version: string
  body?: string | null
  install: () => Promise<void>
}

function parsePolicy(raw: unknown): DesktopPolicy {
  if (!raw || typeof raw !== "object") return {}
  const row = raw as Record<string, unknown>
  return {
    minSupportedVersion:
      typeof row.minSupportedVersion === "string" ? row.minSupportedVersion : undefined,
    latestVersion: typeof row.latestVersion === "string" ? row.latestVersion : null,
  }
}

export function RefUpdateGate({ t }: RefUpdateGateProps) {
  const [forced, setForced] = useState(false)
  const [soft, setSoft] = useState<SoftUpdate | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [currentVersion, setCurrentVersion] = useState<string>("")

  useEffect(() => {
    if (!isTauriRuntime()) return
    let cancelled = false

    void (async () => {
      try {
        const version = await getVersion()
        if (cancelled) return
        setCurrentVersion(version)

        let policy: DesktopPolicy = {}
        try {
          const res = await fetch(`${DEFAULT_API_URL}/referee/desktop-policy`, {
            headers: { Accept: "application/json" },
          })
          if (res.ok) policy = parsePolicy(await res.json())
        } catch {
          /* offline / API down — still try updater */
        }

        const min = policy.minSupportedVersion?.trim()
        const belowMin = Boolean(min && compareSemver(version, min) < 0)

        const update = await check()
        if (cancelled) return

        if (belowMin) {
          setForced(true)
          if (update) {
            setSoft({
              version: update.version,
              body: update.body,
              install: async () => {
                await update.downloadAndInstall()
                await relaunch()
              },
            })
          }
          return
        }

        if (update) {
          setSoft({
            version: update.version,
            body: update.body,
            install: async () => {
              await update.downloadAndInstall()
              await relaunch()
            },
          })
        }
      } catch (err) {
        if (!cancelled) {
          console.warn("Referee update check failed:", err)
        }
      }
    })()

    return () => {
      cancelled = true
    }
  }, [])

  async function handleUpdate() {
    if (!soft) return
    setBusy(true)
    setError(null)
    try {
      await soft.install()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setBusy(false)
    }
  }

  if (forced) {
    return (
      <div className="ref-update-gate ref-update-gate--forced" role="alertdialog" aria-modal="true">
        <div className="ref-update-gate__card">
          <Text style={{ fontWeight: 700, fontSize: "1.125rem" }}>{t("updateForcedTitle")}</Text>
          <Text muted>{t("updateForcedBody")}</Text>
          {currentVersion ? (
            <Text muted style={{ fontSize: "0.8125rem" }}>
              {t("updateCurrentVersion").replace("{version}", currentVersion)}
              {soft ? ` → ${soft.version}` : ""}
            </Text>
          ) : null}
          {error ? <Text className="ref-update-gate__error">{error}</Text> : null}
          <Button size="lg" disabled={!soft || busy} loading={busy} onClick={() => void handleUpdate()}>
            {t("updateNow")}
          </Button>
          {!soft ? <Text muted>{t("updateForcedNoPackage")}</Text> : null}
        </div>
      </div>
    )
  }

  return (
    <Dialog open={Boolean(soft)} onOpenChange={(open) => !open && !busy && setSoft(null)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("updateAvailableTitle")}</DialogTitle>
          <DialogDescription>
            {t("updateAvailableBody").replace("{version}", soft?.version ?? "")}
          </DialogDescription>
        </DialogHeader>
        {soft?.body ? <Text muted style={{ whiteSpace: "pre-wrap" }}>{soft.body}</Text> : null}
        {error ? <Text className="ref-update-gate__error">{error}</Text> : null}
        <div className="ref-update-gate__actions">
          <Button variant="outline" disabled={busy} onClick={() => setSoft(null)}>
            {t("updateLater")}
          </Button>
          <Button disabled={busy} loading={busy} onClick={() => void handleUpdate()}>
            {t("updateNow")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
