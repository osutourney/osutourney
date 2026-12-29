import { gamemodeIndex } from '@osutourney/contracts/beatmap-stats';
import { type NodeDraft } from '@osutourney/contracts/node-draft';
import { modsForSlot, mpCommands, mpMapBlock } from '@osutourney/contracts/referee-helpers';
import {
  Badge,
  Button,
  Panel,
  SlotChip,
  Stack,
  Switch,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { IconCheck, IconCopy, IconHash, IconPlayerPlay } from "@tabler/icons-react"
import { useState } from "react"
import type { RefereeMessageKey } from "../../lib/i18n"
import { beatmapCoverUrl, beatmapOsuId, type RemoteBeatmap } from "../../lib/remote-api"

type MappoolPanelProps = {
  t: (key: RefereeMessageKey) => string
  beatmaps: RemoteBeatmap[]
  draft: NodeDraft | null
  redTeamName: string
  blueTeamName: string
  ircChannel: string | null
  pickTimerSeconds?: number
  autoLoadOnPick: boolean
  onAutoLoadOnPickChange: (value: boolean) => void
  onSendCommand: (channel: string, command: string) => Promise<void>
}

async function copyText(text: string) {
  if (!text || typeof navigator === "undefined" || !navigator.clipboard) return
  await navigator.clipboard.writeText(text)
}

export function MappoolPanel({
  t,
  beatmaps,
  draft,
  ircChannel,
  pickTimerSeconds = 90,
  autoLoadOnPick,
  onAutoLoadOnPickChange,
  onSendCommand,
}: MappoolPanelProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const protectedIds = new Set((draft?.protects ?? []).map((e) => String(e.beatmap_id ?? "")))
  const bannedIds = new Set((draft?.bans ?? []).map((e) => String(e.beatmap_id ?? "")))
  const pickedIds = new Set((draft?.picks ?? []).map((e) => String(e.beatmap_id ?? "")))

  async function markCopied(key: string) {
    setCopiedKey(key)
    window.setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? null : prev))
    }, 1400)
  }

  async function sendMapCommands(bm: RemoteBeatmap) {
    if (!ircChannel) return
    const osuMapId = beatmapOsuId(bm)
    const lines = mpMapBlock({
      beatmapId: osuMapId,
      slot: bm.slot,
      timerSeconds: pickTimerSeconds,
      mode: gamemodeIndex(bm.gamemode),
    }).split("\n")
    for (const line of lines) {
      await onSendCommand(ircChannel, line)
    }
  }

  return (
    <Panel>
      <Panel.Header>
        <Toolbar>
          <Text style={{ fontWeight: 700 }}>{t("mappoolTitle")}</Text>
          <Text muted style={{ fontSize: "0.75rem" }}>
            {t("mappoolStatusHint")}
          </Text>
          <label className="ref-checkbox-row">
            <Switch
              checked={autoLoadOnPick}
              onCheckedChange={(checked) => onAutoLoadOnPickChange(Boolean(checked))}
            />
            <span style={{ fontSize: "0.8125rem" }}>{t("autoLoadOnPick")}</span>
          </label>
        </Toolbar>
      </Panel.Header>
      <Panel.Body>
        {beatmaps.length === 0 ? (
          <Text muted>{t("mappoolEmpty")}</Text>
        ) : (
          <div className="ref-mappool-grid">
            {beatmaps.map((bm) => {
              const osuId = beatmapOsuId(bm)
              const cover = beatmapCoverUrl(bm)
              const isProtected = protectedIds.has(osuId)
              const isBanned = bannedIds.has(osuId)
              const isPicked = pickedIds.has(osuId)
              const mods = modsForSlot(bm.slot)
              const modsCmd = mods === "freemod" ? "!mp mods Freemod" : mpCommands.mods(mods)
              const mapCmd = osuId ? mpCommands.map(osuId, gamemodeIndex(bm.gamemode)) : ""
              const cardKey = String(bm.id)

              return (
                <div
                  key={cardKey}
                  className={`ref-mappool-card${isBanned ? " ref-mappool-card--banned" : ""}${isPicked ? " ref-mappool-card--picked" : ""}${isProtected ? " ref-mappool-card--protected" : ""}`}
                >
                  {cover ? (
                    <div
                      className="ref-mappool-card__cover"
                      style={{ backgroundImage: `url(${cover})` }}
                      aria-hidden
                    />
                  ) : null}
                  <div className="ref-mappool-card__body">
                    <div className="ref-mappool-card__head">
                      {bm.slot ? <SlotChip slot={bm.slot} /> : <Badge>MAP</Badge>}
                      {(mods === "freemod" ? ["FM"] : mods).map((mod) => (
                        <SlotChip key={mod} slot={mod} size="xs" />
                      ))}
                      {isProtected ? (
                        <Badge variant="secondary">{t("statusProtected")}</Badge>
                      ) : null}
                      {isBanned ? (
                        <Badge variant="destructive">{t("statusBanned")}</Badge>
                      ) : null}
                      {isPicked ? <Badge>{t("statusPicked")}</Badge> : null}
                    </div>

                    <Stack spacing="tight">
                      <Text style={{ fontWeight: 600, fontSize: "0.875rem" }}>
                        {bm.artist ? `${bm.artist} - ` : ""}
                        {bm.title ?? `Beatmap #${osuId}`}
                      </Text>
                      {bm.version || bm.diffName ? (
                        <Text muted style={{ fontSize: "0.75rem" }}>
                          [{bm.version ?? bm.diffName}]
                        </Text>
                      ) : null}
                    </Stack>

                    <div className="ref-mappool-card__actions">
                      <Button
                        size="sm"
                        disabled={!ircChannel}
                        title={t("actionLoadMp")}
                        onClick={() => void sendMapCommands(bm)}
                      >
                        <IconPlayerPlay size={14} />
                        <span>{t("actionLoadMp")}</span>
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={!mapCmd}
                        title={mapCmd || t("actionCopyMap")}
                        onClick={() =>
                          void copyText(mapCmd).then(() => markCopied(`${cardKey}:map`))
                        }
                      >
                        {copiedKey === `${cardKey}:map` ? (
                          <IconCheck size={14} />
                        ) : (
                          <IconCopy size={14} />
                        )}
                        <span>{t("actionCopyMap")}</span>
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={!osuId}
                        title={osuId || t("actionCopyId")}
                        onClick={() =>
                          void copyText(osuId).then(() => markCopied(`${cardKey}:id`))
                        }
                      >
                        {copiedKey === `${cardKey}:id` ? (
                          <IconCheck size={14} />
                        ) : (
                          <IconHash size={14} />
                        )}
                        <span>{t("actionCopyId")}</span>
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={!modsCmd}
                        title={modsCmd || t("actionCopyMods")}
                        onClick={() =>
                          void copyText(modsCmd).then(() => markCopied(`${cardKey}:mods`))
                        }
                      >
                        {copiedKey === `${cardKey}:mods` ? (
                          <IconCheck size={14} />
                        ) : (
                          <IconCopy size={14} />
                        )}
                        <span>{t("actionCopyMods")}</span>
                      </Button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </Panel.Body>
    </Panel>
  )
}
