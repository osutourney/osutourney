"use client"

import type { ReplayView } from '@osutourney/contracts/features';
import { Badge, Button, EmptyState, LoadingState, Stack, Text } from "@osutourney/ui"
import { IconDeviceGamepad2, IconDownload, IconTrash, IconUpload } from "@tabler/icons-react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useRef, useState } from "react"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { IconAction } from "@/components/icon-action"
import { useNotify } from "@/components/notify/toast"
import { useAuth } from "@/features/auth/auth-provider"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { deleteReplay, listReplays, uploadReplay } from "@/features/mappool/replays-api"
import { formatDateTime } from "@/lib/format-date"

/** Replays of one map of a pool: stats, download and upload. */
export function Replays({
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
          <Button size="sm" disabled={busy} onClick={() => input.current?.click()}>
            <IconUpload size={14} aria-hidden />
            {t("dashboard:mappools.uploadReplay")}
          </Button>
        </div>
      ) : null}
      {replays.isLoading ? <LoadingState /> : null}
      {replays.data && !replays.data.length ? (
        <EmptyState icon={<IconDeviceGamepad2 size={28} />} title={t("dashboard:mappools.noReplays")} />
      ) : null}
      {(replays.data ?? []).map((replay) => (
        <div key={replay.id} className="replay-row">
          <Stack spacing="tight" className="replay-row__main">
            <Stack row wrap spacing="tight" style={{ alignItems: "center" }}>
              <strong>{replay.playerName}</strong>
              <Badge variant="secondary">{replay.mods.length ? `+${replay.mods.join("")}` : "NM"}</Badge>
              <strong>{replay.score.toLocaleString(lng)}</strong>
              <Text as="span">{replay.accuracy.toFixed(2)}%</Text>
              <Text as="span">{replay.maxCombo}x</Text>
            </Stack>
            <Text muted className="replay-row__meta">
              300: {replay.n300} · 100: {replay.n100} · 50: {replay.n50} · {t("dashboard:mappools.misses")}: {replay.miss}
              {" · "}{formatDateTime(replay.playedAt, { locale: lng })}
              {replay.uploader ? ` · ${t("dashboard:mappools.uploadedBy", { name: replay.uploader })}` : ""}
            </Text>
          </Stack>
          <IconAction
            label={t("dashboard:mappools.download")}
            nativeButton={false}
            render={<a href={replay.url} download={`${replay.playerName}.osr`} />}
          >
            <IconDownload size={16} />
          </IconAction>
          {canManage || String(replay.uploaded_by) === String(user?.id) ? (
            <IconAction label={t("dashboard:common.delete")} disabled={busy} onClick={() => void remove(replay)}>
              <IconTrash size={16} />
            </IconAction>
          ) : null}
        </div>
      ))}
    </Stack>
  )
}
