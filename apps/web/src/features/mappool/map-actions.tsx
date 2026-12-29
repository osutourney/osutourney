"use client"

import { Stack } from "@osutourney/ui"
import { IconBolt, IconDownload, IconExternalLink, IconHash, IconTerminal2 } from "@tabler/icons-react"
import { IconAction } from "@/components/icon-action"
import { useNotify } from "@/components/notify/toast"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { mpCommandsForBeatmap } from "@/lib/osu-beatmap"

/** What can be done with a map from anywhere it shows: osu!, download, osu!direct, `!mp` and its id. */
export function MapActions({ osuBeatmapId, slot, setId }: { osuBeatmapId: number; slot: string; setId?: string }) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const command = mpCommandsForBeatmap(osuBeatmapId, slot)
  const copy = (value: string, done: string) => {
    void navigator.clipboard.writeText(value)
    notify.success(done)
  }
  return (
    <Stack row wrap spacing="tight">
      <IconAction
        variant="secondary"
        label={t("dashboard:mappools.openOsu")}
        nativeButton={false}
        render={<a href={`https://osu.ppy.sh/b/${osuBeatmapId}`} target="_blank" rel="noreferrer" />}
      >
        <IconExternalLink size={18} />
      </IconAction>
      {setId ? (
        <IconAction
          variant="secondary"
          label={t("dashboard:mappools.downloadSet")}
          nativeButton={false}
          render={<a href={`https://osu.ppy.sh/beatmapsets/${setId}/download`} target="_blank" rel="noreferrer" />}
        >
          <IconDownload size={18} />
        </IconAction>
      ) : null}
      <IconAction
        variant="secondary"
        label="osu!direct"
        nativeButton={false}
        render={<a href={setId ? `osu://dl/${setId}` : `osu://b/${osuBeatmapId}`} />}
      >
        <IconBolt size={18} />
      </IconAction>
      {command ? (
        <IconAction
          variant="secondary"
          label={t("dashboard:mappools.copyMp")}
          onClick={() => copy(command, t("dashboard:mappools.mpCopied"))}
        >
          <IconTerminal2 size={18} />
        </IconAction>
      ) : null}
      <IconAction
        variant="secondary"
        label={t("dashboard:mappools.copyId")}
        onClick={() => copy(String(osuBeatmapId), t("dashboard:mappools.idCopied"))}
      >
        <IconHash size={18} />
      </IconAction>
    </Stack>
  )
}
