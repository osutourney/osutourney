"use client"

import { Button, ChipToggles, FieldError, Input, Stack, Text, Textarea, slotPrefixOf } from "@osutourney/ui"
import { IconPlus } from "@tabler/icons-react"
import { useState, type FormEvent } from "react"
import { FormField } from "@/components/form-field"
import { EntitySelect } from "@/components/entity-select"
import { useNotify } from "@/components/notify/toast"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { CUSTOM_MOD_SLOTS, KNOWN_MODS, beatmapSlotOptions } from "@/features/mappool/beatmap-form-values"
import { parseOsuBeatmapId } from "@/lib/osu-beatmap"

/** What osu! players call what a map tests; the same words in every language. */
const SKILLS = [
  "Aim", "Jumps", "Flow aim", "Streams", "Stamina", "Speed", "Finger control",
  "Tech", "Reading", "Precision", "Alt", "Consistency", "Gimmick",
]
const MAX_SKILLS = 2

export type NewSuggestion = {
  osuBeatmapId: number
  slot: string
  mods: string[]
  note?: string
  comment?: string
}

export function SuggestForm({
  slotColors,
  gamemode,
  onSubmit,
}: {
  slotColors?: Record<string, string> | null
  gamemode?: unknown
  onSubmit: (suggestion: NewSuggestion) => Promise<unknown>
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const [link, setLink] = useState("")
  const [slot, setSlot] = useState("NM1")
  const [mods, setMods] = useState<string[]>([])
  const [primary, setPrimary] = useState<string[]>([])
  const [secondary, setSecondary] = useState<string[]>([])
  const [note, setNote] = useState("")
  const [error, setError] = useState("")
  const [saving, setSaving] = useState(false)
  const needsMods = CUSTOM_MOD_SLOTS.has(slotPrefixOf(slot))
  const osu = !gamemode || gamemode === "osu"

  async function submit(event: FormEvent) {
    event.preventDefault()
    const osuBeatmapId = Number(parseOsuBeatmapId(link))
    if (!osuBeatmapId) return setError(t("dashboard:mappools.osuIdInvalid"))
    if (needsMods && !mods.length) return setError(t("dashboard:mappools.modsRequired"))
    setError("")
    setSaving(true)
    try {
      await onSubmit({
        osuBeatmapId,
        slot,
        mods: needsMods ? mods : [],
        note: note.trim() || undefined,
        comment: [primary.join(" / "), secondary.join(" / ")].filter(Boolean).join(" · ") || undefined,
      })
      // The slot stays: several candidates for one slot are proposed in a row.
      setLink("")
      setPrimary([])
      setSecondary([])
      setNote("")
    } catch (e) {
      notify.error(e)
    } finally {
      setSaving(false)
    }
  }

  const skillPicker = (
    label: string, value: string[], onChange: (next: string[]) => void, taken: string[],
  ) => (
    <FormField label={label} description={t("dashboard:mappools.skillHint", { max: MAX_SKILLS })}>
      <ChipToggles
        aria-label={label}
        value={value}
        onValueChange={(next) => onChange(next.slice(-MAX_SKILLS))}
        options={SKILLS.filter((skill) => !taken.includes(skill)).map((skill) => ({ value: skill, label: skill }))}
      />
    </FormField>
  )

  return (
    <form noValidate onSubmit={(e) => void submit(e)}>
      <Stack>
        <Text style={{ fontWeight: 600 }}>{t("dashboard:mappools.suggestMap")}</Text>
        <Stack row wrap full>
          <div style={{ flex: "1 1 18rem" }}>
            <FormField label={t("dashboard:mappools.lookup")}>
              <Input
                aria-label={t("dashboard:mappools.lookup")}
                value={link}
                placeholder="https://osu.ppy.sh/beatmapsets/…#osu/1234567"
                onChange={(e) => setLink(e.target.value)}
              />
            </FormField>
          </div>
          <div style={{ flex: "0 0 9rem" }}>
            <FormField label={t("dashboard:mappools.fieldSlot")}>
              <EntitySelect
                value={slot}
                options={beatmapSlotOptions(slot, slotColors)}
                aria-label={t("dashboard:mappools.fieldSlot")}
                onValueChange={(next) => setSlot(next ?? "NM1")}
              />
            </FormField>
          </div>
        </Stack>
        {needsMods ? (
          <ChipToggles
            aria-label={t("dashboard:mappools.fieldMods")}
            value={mods}
            onValueChange={setMods}
            options={KNOWN_MODS.map((mod) => ({ value: mod, label: mod }))}
          />
        ) : null}
        {osu ? (
          <>
            {skillPicker(t("dashboard:mappools.skillPrimary"), primary, setPrimary, secondary)}
            {skillPicker(t("dashboard:mappools.skillSecondary"), secondary, setSecondary, primary)}
          </>
        ) : null}
        <FormField label={t("dashboard:mappools.suggestNote")}>
          <Textarea
            aria-label={t("dashboard:mappools.suggestNote")}
            value={note}
            maxLength={500}
            rows={2}
            placeholder={t("dashboard:mappools.suggestNotePlaceholder")}
            onChange={(e) => setNote(e.target.value)}
          />
        </FormField>
        {error ? <FieldError>{error}</FieldError> : null}
        <div>
          <Button type="submit" loading={saving}>
            <IconPlus size={14} aria-hidden />
            {t("dashboard:mappools.addToPool")}
          </Button>
        </div>
      </Stack>
    </form>
  )
}
