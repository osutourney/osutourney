"use client"

import {
  Button,
  EmptyState,
  Input,
  Panel,
  Stack,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { IconSparkles, IconTrash } from "@tabler/icons-react"
import { useEffect, useMemo, useState } from "react"
import { FormField } from "@/components/form-field"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import {
  emptyLineupEntry,
  lineupStorageShape,
  parseLineupEntries,
  serializeLineup,
  type LineupEntryDraft,
  type LineupStorageShape,
} from "./lineup-utils"

function PlayerIdList({
  label,
  ids,
  onChange,
  playerIdLabel,
  removeLabel,
  addLabel,
}: {
  label: string
  ids: string[]
  onChange: (ids: string[]) => void
  playerIdLabel: string
  removeLabel: string
  addLabel: string
}) {
  const [nextId, setNextId] = useState("")

  function addId() {
    const id = nextId.trim()
    if (!id || ids.includes(id)) return
    onChange([...ids, id])
    setNextId("")
  }

  return (
    <Stack spacing="tight">
      <Text style={{ fontWeight: 600 }}>{label}</Text>
      <Stack row wrap spacing="tight">
        {ids.map((id) => (
          <Toolbar key={id}>
            <Text>{id}</Text>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label={removeLabel}
              onClick={() => onChange(ids.filter((x) => x !== id))}
            >
              ×
            </Button>
          </Toolbar>
        ))}
        {!ids.length ? <Text muted>—</Text> : null}
      </Stack>
      <Toolbar>
        <Input
          value={nextId}
          onChange={(e) => setNextId(e.target.value)}
          placeholder={playerIdLabel}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault()
              addId()
            }
          }}
        />
        <Button type="button" size="sm" variant="outline" disabled={!nextId.trim()} onClick={addId}>
          {addLabel}
        </Button>
      </Toolbar>
    </Stack>
  )
}

function LineupSlotCard({
  entry,
  onChange,
  onRemove,
}: {
  entry: LineupEntryDraft
  onChange: (next: LineupEntryDraft) => void
  onRemove: () => void
}) {
  const { t } = useSiteI18n()

  return (
    <Panel variant="glass" tight>
      <Panel.Body>
        <Stack spacing="tight">
          <Toolbar>
            <Text style={{ fontWeight: 600 }}>
              {t("dashboard:sheets.slot")}: {entry.beatmapSlot || "—"}
            </Text>
            <Button type="button" variant="destructive" size="sm" onClick={onRemove}>
              <IconTrash className="icon icon--sm" />
              {t("dashboard:sheets.removeSlot")}
            </Button>
          </Toolbar>
          <Stack row wrap>
            <FormField
              label={t("dashboard:sheets.slot")}
              description={t("dashboard:sheets.slotFieldHint")}
            >
              <Input
                value={entry.beatmapSlot}
                onChange={(e) => onChange({ ...entry, beatmapSlot: e.target.value })}
              />
            </FormField>
            <FormField
              label={t("dashboard:sheets.beatmapId")}
              description={t("dashboard:sheets.beatmapIdHint")}
            >
              <Input
                value={entry.beatmap_id}
                onChange={(e) => onChange({ ...entry, beatmap_id: e.target.value })}
              />
            </FormField>
            <FormField label={t("dashboard:sheets.mapTitle")}>
              <Input
                value={entry.beatmapTitle}
                onChange={(e) => onChange({ ...entry, beatmapTitle: e.target.value })}
              />
            </FormField>
            <FormField label={t("dashboard:sheets.mapArtist")}>
              <Input
                value={entry.beatmapArtistName}
                onChange={(e) => onChange({ ...entry, beatmapArtistName: e.target.value })}
              />
            </FormField>
            <FormField
              label={t("dashboard:sheets.beatmapIndex")}
              description={t("dashboard:sheets.beatmapIndexHint")}
            >
              <Input
                value={entry.beatmapIndex}
                onChange={(e) => onChange({ ...entry, beatmapIndex: e.target.value })}
              />
            </FormField>
          </Stack>
          <PlayerIdList
            label={t("dashboard:sheets.starters")}
            ids={entry.starter_player_ids}
            onChange={(starter_player_ids) => onChange({ ...entry, starter_player_ids })}
            playerIdLabel={t("dashboard:sheets.playerId")}
            removeLabel={t("dashboard:common.remove")}
            addLabel={t("dashboard:common.add")}
          />
          <PlayerIdList
            label={t("dashboard:sheets.substitutes")}
            ids={entry.substitute_player_ids}
            onChange={(substitute_player_ids) => onChange({ ...entry, substitute_player_ids })}
            playerIdLabel={t("dashboard:sheets.playerId")}
            removeLabel={t("dashboard:common.remove")}
            addLabel={t("dashboard:common.add")}
          />
        </Stack>
      </Panel.Body>
    </Panel>
  )
}

export function SheetLineupEditor({
  lineup,
  saving,
  generating,
  onSave,
  onGenerate,
}: {
  lineup: unknown
  saving?: boolean
  generating?: boolean
  onSave: (payload: unknown, shape: LineupStorageShape) => void
  onGenerate: () => void
}) {
  const { t } = useSiteI18n()
  const shape = useMemo(() => lineupStorageShape(lineup), [lineup])
  const seed = useMemo(() => parseLineupEntries(lineup), [lineup])
  const [entries, setEntries] = useState(seed)

  useEffect(() => {
    setEntries(seed)
  }, [seed])

  function updateEntry(index: number, next: LineupEntryDraft) {
    setEntries((rows) => rows.map((row, i) => (i === index ? next : row)))
  }

  function removeEntry(index: number) {
    setEntries((rows) => rows.filter((_, i) => i !== index))
  }

  function addSlot() {
    setEntries((rows) => [...rows, emptyLineupEntry(rows.length)])
  }

  return (
    <Stack spacing="loose">
      <Toolbar>
        <Button type="button" variant="outline" onClick={addSlot}>
          {t("dashboard:sheets.addSlot")}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={generating}
          onClick={onGenerate}
        >
          <IconSparkles className="icon icon--sm" />
          {generating ? t("dashboard:common.loading") : t("dashboard:sheets.generateLineup")}
        </Button>
        <Button
          type="button"
          disabled={saving}
          onClick={() => onSave(serializeLineup(entries, shape), shape)}
        >
          {t("dashboard:sheets.saveLineup")}
        </Button>
      </Toolbar>

      {!entries.length ? (
        <EmptyState title={t("dashboard:sheets.noLineup")} />
      ) : (
        <Stack spacing="tight">
          {entries.map((entry, index) => (
            <LineupSlotCard
              key={`${entry.beatmap_id}-${entry.beatmapSlot}-${index}`}
              entry={entry}
              onChange={(next) => updateEntry(index, next)}
              onRemove={() => removeEntry(index)}
            />
          ))}
        </Stack>
      )}
    </Stack>
  )
}