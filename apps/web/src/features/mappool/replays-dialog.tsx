"use client"

import type { ReplayView } from "@osutourney/contracts"
import {
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  EmptyState,
  LoadingState,
  Stack,
  Text,
} from "@osutourney/ui"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useRef, useState } from "react"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { useNotify } from "@/components/notify/toast"
import { useAuth } from "@/features/auth/auth-provider"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { deleteReplay, listReplays, uploadReplay } from "@/features/mappool/replays-api"
import { formatDateTime } from "@/lib/format-date"

export type ReplayTarget = { osuBeatmapId: number; title: string }

/** Replays of one map of a pool: stats, download and upload. */
export function ReplaysDialog({
  mappoolId,
  target,
  canUpload,
  canManage,
  onClose,
}: {
  mappoolId: string
  /** `null` keeps it closed. */
  target: ReplayTarget | null
  canUpload: boolean
  canManage: boolean
  onClose: () => void
}) {
  return (
    <Dialog open={target !== null} onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>{target?.title}</DialogTitle>
        </DialogHeader>
        {target ? (
          <Replays
            mappoolId={mappoolId}
            osuBeatmapId={target.osuBeatmapId}
            canUpload={canUpload}
            canManage={canManage}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function Replays({
  mappoolId,
  osuBeatmapId,
  canUpload,
  canManage,
}: {
  mappoolId: string
  osuBeatmapId: number
  canUpload: boolean
  canManage: boolean
}) {
  const { t, lng } = useSiteI18n()
  const { user } = useAuth()
  const notify = useNotify()
  const feedback = useFeedback()
  const qc = useQueryClient()
  const queryKey = ["replays", mappoolId, osuBeatmapId]
  const replays = useQuery({ queryKey, queryFn: () => listReplays(mappoolId, osuBeatmapId) })
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)

  async function run(action: () => Promise<unknown>, done: string) {
    setBusy(true)
    try {
      await action()
      notify.success(done)
      await qc.invalidateQueries({ queryKey })
    } catch (error) {
      notify.error(error)
    } finally {
      setBusy(false)
    }
  }

  async function remove(replay: ReplayView) {
    const ok = await feedback.confirm({ title: t("dashboard:mappools.deleteReplay"), destructive: true })
    if (ok) await run(() => deleteReplay(mappoolId, replay.id), t("dashboard:common.deleted"))
  }

  return (
    <Stack spacing="loose">
      {canUpload ? (
        <div>
          <input
            ref={input}
            type="file"
            accept=".osr"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ""
              if (file) {
                void run(() => uploadReplay(mappoolId, osuBeatmapId, file), t("dashboard:mappools.replayUploaded"))
              }
            }}
          />
          <Button disabled={busy} onClick={() => input.current?.click()}>
            {t("dashboard:mappools.uploadReplay")}
          </Button>
        </div>
      ) : null}
      {replays.isLoading ? <LoadingState /> : null}
      {replays.data && !replays.data.length ? <EmptyState title={t("dashboard:mappools.noReplays")} /> : null}
      {(replays.data ?? []).map((replay) => (
        <Stack key={replay.id} spacing="tight">
          <Stack row wrap spacing="tight" style={{ alignItems: "center" }}>
            <Text style={{ fontWeight: 600 }}>{replay.playerName}</Text>
            <Text>{replay.mods.length ? `+${replay.mods.join("")}` : "NM"}</Text>
            <Text>{replay.score.toLocaleString(lng)}</Text>
            <Text>{replay.accuracy.toFixed(2)}%</Text>
            <Text>{replay.maxCombo}x</Text>
          </Stack>
          <Stack row wrap spacing="tight" style={{ alignItems: "center" }}>
            <Text muted>
              300: {replay.n300} · 100: {replay.n100} · 50: {replay.n50} · {t("dashboard:mappools.misses")}: {replay.miss}
            </Text>
            <Text muted>{formatDateTime(replay.playedAt, { locale: lng })}</Text>
            {replay.uploader ? (
              <Text muted>{t("dashboard:mappools.uploadedBy", { name: replay.uploader })}</Text>
            ) : null}
            <a href={replay.url} download={`${replay.playerName}.osr`}>
              {t("dashboard:mappools.download")}
            </a>
            {canManage || String(replay.uploaded_by) === String(user?.id) ? (
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => void remove(replay)}>
                {t("dashboard:common.delete")}
              </Button>
            ) : null}
          </Stack>
        </Stack>
      ))}
    </Stack>
  )
}
