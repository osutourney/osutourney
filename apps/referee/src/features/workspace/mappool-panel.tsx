import { gamemodeIndex } from '@osutourney/rules/beatmap-stats';
import { type DraftSide, type NodeDraft } from '@osutourney/rules/node-draft';
import { modsForSlot, mpCommands, mpMapBlock } from '@osutourney/rules/referee-helpers';
import {
  Button,
  MapPoolGrid,
  Panel,
  Switch,
  TeamButton,
  Text,
  Toolbar,
  type DraftTeam,
  type DraftTeams,
  type MapPoolCard,
} from "@osutourney/ui"
import { IconCheck, IconCopy, IconHash, IconPlayerPlay } from "@tabler/icons-react"
import { useState } from "react"
import type { RefereeMessageKey } from "../../lib/i18n"
import { beatmapCoverUrl, beatmapOsuId, type RemoteBeatmap } from "../../lib/remote-api"

/** The draft step waiting for a map: who it is for and which maps it can take. */
export type MapChoice = {
  label: string
  side: DraftSide
  team: DraftTeam
  busy: boolean
  allows: (beatmap: RemoteBeatmap) => boolean
  choose: (beatmap: RemoteBeatmap) => Promise<void>
}

type MappoolPanelProps = {
  t: (key: RefereeMessageKey) => string
  beatmaps: RemoteBeatmap[]
  draft: NodeDraft | null
  teams: DraftTeams
  choice?: MapChoice
  ircChannel: string | null
  pickTimerSeconds?: number
  autoLoadOnPick: boolean
  onAutoLoadOnPickChange: (value: boolean) => void
  onSendCommand: (channel: string, command: string) => Promise<void>
}

const STATES = [
  ["picks", "pick", "statusPicked"],
  ["bans", "ban", "statusBanned"],
  ["protects", "protect", "statusProtected"],
] as const

async function copyText(text: string) {
  if (!text || typeof navigator === "undefined" || !navigator.clipboard) return
  await navigator.clipboard.writeText(text)
}

export function MappoolPanel({
  t,
  beatmaps,
  draft,
  teams,
  choice,
  ircChannel,
  pickTimerSeconds = 90,
  autoLoadOnPick,
  onAutoLoadOnPickChange,
  onSendCommand,
}: MappoolPanelProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null)

  async function copy(key: string, text: string) {
    await copyText(text)
    setCopiedKey(key)
    window.setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? null : prev))
    }, 1400)
  }

  async function sendMapCommands(bm: RemoteBeatmap) {
    if (!ircChannel) return
    const lines = mpMapBlock({
      beatmapId: beatmapOsuId(bm),
      slot: bm.slot,
      timerSeconds: pickTimerSeconds,
      mode: gamemodeIndex(bm.gamemode),
    }).split("\n")
    for (const line of lines) {
      await onSendCommand(ircChannel, line)
    }
  }

  function stateOf(osuId: string): MapPoolCard["state"] {
    for (const [list, kind, label] of STATES) {
      const entry = draft?.[list].find((row) => String(row.beatmap_id ?? "") === osuId)
      if (entry) return { kind, label: t(label), side: entry.side, team: teams[entry.side] }
    }
    return undefined
  }

  function copyButton(key: string, text: string, label: RefereeMessageKey, icon = <IconCopy size={14} />) {
    return (
      <Button size="sm" variant="ghost" disabled={!text} title={text || t(label)} onClick={() => copy(key, text)}>
        {copiedKey === key ? <IconCheck size={14} /> : icon}
        <span>{t(label)}</span>
      </Button>
    )
  }

  const cards: MapPoolCard[] = beatmaps.map((bm) => {
    const osuId = beatmapOsuId(bm)
    const mods = modsForSlot(bm.slot)
    const modsCmd = mods === "freemod" ? "!mp mods Freemod" : mpCommands.mods(mods)
    const mapCmd = osuId ? mpCommands.map(osuId, gamemodeIndex(bm.gamemode)) : ""
    const key = String(bm.id)
    const name = bm.title ?? `Beatmap #${osuId}`
    return {
      key,
      slot: bm.slot,
      mods: mods === "freemod" ? ["FM"] : [...mods],
      title: bm.artist ? `${bm.artist} - ${name}` : name,
      difficulty: bm.version ?? bm.diffName,
      cover: beatmapCoverUrl(bm),
      state: stateOf(osuId),
      actions: (
        <>
          {choice?.allows(bm) ? (
            <TeamButton
              side={choice.side}
              team={choice.team}
              label={choice.label}
              disabled={choice.busy}
              onClick={() => choice.choose(bm)}
            />
          ) : null}
          <Button size="sm" disabled={!ircChannel} onClick={() => sendMapCommands(bm)}>
            <IconPlayerPlay size={14} />
            <span>{t("actionLoadMp")}</span>
          </Button>
          {copyButton(`${key}:map`, mapCmd, "actionCopyMap")}
          {copyButton(`${key}:id`, osuId, "actionCopyId", <IconHash size={14} />)}
          {copyButton(`${key}:mods`, modsCmd, "actionCopyMods")}
        </>
      ),
    }
  })

  return (
    <Panel>
      <Panel.Header>
        <Toolbar>
          <Text style={{ fontWeight: 700 }}>{t("mappoolTitle")}</Text>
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
        {beatmaps.length === 0 ? <Text muted>{t("mappoolEmpty")}</Text> : <MapPoolGrid maps={cards} />}
      </Panel.Body>
    </Panel>
  )
}
