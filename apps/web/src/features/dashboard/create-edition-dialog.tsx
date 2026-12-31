"use client"

import { toEntityId } from "@/lib/public-id"
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
  NumberStepper,
  Segmented,
  Stack,
  Text,
  Toolbar,
  OptionCards,
} from "@osutourney/ui"
import {
  buildFormatPreset,
  FORMAT_PRESET_IDS,
  FORMAT_PRESET_SIZES,
  type FormatPresetId,
} from "@osutourney/rules/format-presets"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useRouter } from "next/navigation"
import { useEffect, useState } from "react"
import { CountryRegionPicker } from "@/components/country-region-picker"
import { DateTimeRangeField } from "@/components/datetime-range-field"
import { EntitySelect } from "@/components/entity-select"
import { FormField } from "@/components/form-field"
import { useNotify } from "@/components/notify/toast"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { applyFormatPreset } from "@/features/setup-wizard/apply-format-preset"
import { TournamentDiscordCard } from "@/features/tournament-discord/tournament-discord-card"
import { createEdition, getEdition, getTournament } from "@/lib/dashboard-api"
import { listEditionDivisions } from "@/lib/divisions-api"
import { asRecordArray } from "@/lib/format-record"
import { suggestedSchedule } from "@/lib/suggested-schedule"
import { fromTimezoneInputValue, resolveTournamentTimezone, toTimezoneInputValue } from "@/lib/tournament-timezone"
import {
  draftFromEdition,
  editionPayload,
  EMPTY_DRAFT,
  positive,
  withPreset,
  type AccessRule,
  type EditionDraft,
  type FormatPreset,
} from "./edition-draft"
import "./create-edition-dialog.css"

export const GAMEMODE_OPTIONS = [
  { value: "osu", label: "osu!" },
  { value: "taiko", label: "taiko" },
  { value: "fruits", label: "catch" },
  { value: "mania", label: "mania" },
]

export function CreateEditionDialog({
  tournamentRef,
  tournamentId,
  previousEditions = [],
  open,
  onOpenChange,
}: {
  /** Public reference sent to the API. */
  tournamentRef: string
  /** Route id, used for the list query key. */
  tournamentId: string
  /** Editions the new one may copy its setup from. */
  previousEditions?: { id: string; name: string }[]
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t, lng } = useSiteI18n()
  const notify = useNotify()
  const qc = useQueryClient()
  const [draft, setDraft] = useState<EditionDraft>(EMPTY_DRAFT)
  const [copiedFrom, setCopiedFrom] = useState<string | null>(null)
  const tournament = useQuery({
    queryKey: ["dash-tournament", tournamentId],
    queryFn: () => getTournament(tournamentId),
    enabled: open,
  })
  const timezone = resolveTournamentTimezone(tournament.data?.settings, undefined)

  function patch(next: Partial<EditionDraft>) {
    setDraft((current) => ({ ...current, ...next }))
  }

  // A new form arrives filled in: a name and signup dates the host may keep or change.
  const defaultName = t("dashboard:level.defaultEditionName", { n: previousEditions.length + 1 })
  const ready = open && !tournament.isLoading
  useEffect(() => {
    if (!ready) return
    const { opens, closes } = suggestedSchedule()
    setDraft((current) => ({
      ...current,
      name: current.name || defaultName,
      registration: current.registration.start || current.registration.end
        ? current.registration
        : { start: toTimezoneInputValue(opens, timezone), end: toTimezoneInputValue(closes, timezone) },
    }))
  }, [ready, defaultName, timezone])

  const copy = useMutation({
    mutationFn: (editionId: string) => getEdition(editionId),
    onSuccess: (edition) => patch(draftFromEdition(edition as unknown as Record<string, unknown>)),
    onError: (error) => notify.error(error),
  })

  const router = useRouter()
  // A copied setup keeps its own format unless staff pick another one.
  const [format, setFormat] = useState<FormatPresetId>("traditional")
  const [teams, setTeams] = useState<number | null>(null)
  const [pools, setPools] = useState<"now" | "later">("later")
  const preset = format === "custom" ? null : buildFormatPreset(format, teams ?? undefined)

  async function applyFormat(editionId: string) {
    if (!preset) return
    const edition = (await getEdition(editionId)) as unknown as Record<string, unknown>
    // The team size chosen here wins over the preset's, except where the format depends on it.
    const size = positive(draft.teamSize)
    const sized =
      format === "suiji" || !size
        ? preset.edition
        : { ...preset.edition, teamSize: size, teamRoster: positive(draft.teamRoster) ?? size }
    // A new edition already has its main division: the format goes into it.
    const divisions = asRecordArray(await listEditionDivisions(editionId))
    await applyFormatPreset({ editionId, edition, divisions, preset: { ...preset, edition: sized } })
  }

  const create = useMutation({
    mutationFn: async () => {
      const created = await createEdition({
        tournament_id: toEntityId(tournamentRef),
        ...(copiedFrom ? { copy_from_edition_id: toEntityId(copiedFrom) } : {}),
        ...editionPayload(draft, (wallClock) => fromTimezoneInputValue(wallClock, timezone)),
      })
      const editionId = String(created.edition.id)
      // The edition exists already: a format that fails is applied later from its setup.
      await applyFormat(editionId).catch(() => notify.error(t("dashboard:editionCreate.applyFailed")))
      return editionId
    },
    onSuccess: (editionId) => {
      notify.success(t("dashboard:tournament.editionCreated"))
      if (pools === "now") router.push(`/${lng}/dashboard/${tournamentId}/${editionId}/mappools`)
      setDraft(EMPTY_DRAFT)
      setCopiedFrom(null)
      onOpenChange(false)
      void qc.invalidateQueries({ queryKey: ["dash-editions", tournamentId] })
    },
    onError: (e) => notify.error(e),
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="edition-create">
        <DialogHeader>
          <DialogTitle>{t("dashboard:tournament.createEdition")}</DialogTitle>
          <DialogDescription>{t("dashboard:editionCreate.hint")}</DialogDescription>
        </DialogHeader>
        <Stack spacing="loose">
          {previousEditions.length ? (
            <FormField
              label={t("dashboard:editionCreate.copyFrom")}
              description={t("dashboard:editionCreate.copyFromHint")}
            >
              <EntitySelect
                value={copiedFrom}
                placeholder={t("dashboard:editionCreate.copyNone")}
                options={previousEditions.map((edition) => ({ value: edition.id, label: edition.name }))}
                onValueChange={(next) => {
                  setCopiedFrom(next)
                  setFormat(next ? "custom" : "traditional")
                  if (next) copy.mutate(next)
                }}
              />
            </FormField>
          ) : null}

          <section className="edition-create__block">
            <Text className="edition-create__kicker">{t("dashboard:editionCreate.what")}</Text>
            <FormField label={t("dashboard:tournament.editionNamePlaceholder")}>
              <Input value={draft.name} onChange={(e) => patch({ name: e.target.value })} autoFocus />
            </FormField>
            <FormField
              label={t("dashboard:tournament.editionShortName")}
              description={t("dashboard:edition.shortNameHint")}
            >
              <Input value={draft.shortName} maxLength={32} onChange={(e) => patch({ shortName: e.target.value })} />
            </FormField>
            <FormField label={t("dashboard:tournament.editionGamemode")}>
              <Segmented
                aria-label={t("dashboard:tournament.editionGamemode")}
                value={draft.gamemode}
                onValueChange={(gamemode) => patch({ gamemode })}
                options={GAMEMODE_OPTIONS}
              />
            </FormField>
            <FormField label={t("dashboard:editionCreate.teamSize")}>
              <Segmented<FormatPreset>
                aria-label={t("dashboard:editionCreate.teamSize")}
                value={draft.preset}
                onValueChange={(preset) => patch(withPreset(preset))}
                options={[
                  { value: "1v1", label: "1v1" },
                  { value: "2v2", label: "2v2" },
                  { value: "3v3", label: "3v3" },
                  { value: "4v4", label: "4v4" },
                  { value: "custom", label: t("dashboard:editionCreate.custom") },
                ]}
              />
            </FormField>
            {draft.preset === "custom" ? (
              <div className="edition-create__pair">
                <FormField label={t("dashboard:tournament.editionTeamSize")}>
                  <NumberStepper min={1} value={draft.teamSize} onChange={(teamSize) => patch({ teamSize })} />
                </FormField>
                <FormField label={t("dashboard:tournament.editionTeamRoster")}>
                  <NumberStepper min={1} value={draft.teamRoster} onChange={(teamRoster) => patch({ teamRoster })} />
                </FormField>
              </div>
            ) : null}
            <FormField label={t("dashboard:editionCreate.type")}>
              <OptionCards
                aria-label={t("dashboard:editionCreate.type")}
                value={format}
                onValueChange={(next) => {
                  setFormat(next)
                  setTeams(null)
                  if (next === "draft") patch({ teamFormation: "staff" })
                }}
                options={FORMAT_PRESET_IDS.map((value) => ({
                  value,
                  title: t(`dashboard:formatPreset.options.${value}`),
                  description: t(`dashboard:formatPreset.help.${value}`),
                }))}
              />
            </FormField>
            {preset && format !== "custom" ? (
              <FormField label={t("dashboard:editionCreate.teams")} description={t("dashboard:formatPreset.teamsHint")}>
                <Segmented
                  aria-label={t("dashboard:editionCreate.teams")}
                  value={String(preset.teams)}
                  onValueChange={(next) => setTeams(Number(next))}
                  options={[...FORMAT_PRESET_SIZES[format]]
                    .sort((a, b) => a - b)
                    .map((size) => ({ value: String(size), label: String(size) }))}
                />
              </FormField>
            ) : null}
          </section>

          <section className="edition-create__block">
            <Text className="edition-create__kicker">{t("dashboard:editionCreate.whenWho")}</Text>
            <DateTimeRangeField
              label={t("dashboard:editionCreate.registration")}
              start={draft.registration.start}
              end={draft.registration.end}
              onChange={(registration) => patch({ registration })}
              labels={{
                start: t("dashboard:editionCreate.opens"),
                end: t("dashboard:editionCreate.closes"),
                empty: t("dashboard:editionCreate.later"),
              }}
            />
            <Text muted>{t("dashboard:editionCreate.timezone", { timezone })}</Text>
            <FormField label={t("dashboard:editionCreate.access")}>
              <Segmented<AccessRule>
                aria-label={t("dashboard:editionCreate.access")}
                value={draft.access}
                onValueChange={(access) => patch({ access })}
                options={[
                  { value: "open", label: t("dashboard:editionCreate.accessOpen") },
                  { value: "rank", label: t("dashboard:editionCreate.accessRank") },
                  { value: "country", label: t("dashboard:editionCreate.accessCountry") },
                ]}
              />
            </FormField>
            {draft.access === "rank" ? (
              <div className="edition-create__pair">
                <FormField label={t("dashboard:editionCreate.bestRank")}>
                  <Input inputMode="numeric" value={draft.minRank} onChange={(e) => patch({ minRank: e.target.value })} />
                </FormField>
                <FormField label={t("dashboard:editionCreate.worstRank")}>
                  <Input inputMode="numeric" value={draft.maxRank} onChange={(e) => patch({ maxRank: e.target.value })} />
                </FormField>
              </div>
            ) : null}
            {draft.access === "country" ? (
              <CountryRegionPicker value={draft.countries} onChange={(countries) => patch({ countries })} />
            ) : null}
          </section>

          <section className="edition-create__block">
            <Text className="edition-create__kicker">{t("dashboard:editionCreate.mapsDiscord")}</Text>
            <FormField label={t("dashboard:tournament.editionWinCondition")}>
              <Segmented
                aria-label={t("dashboard:tournament.editionWinCondition")}
                value={draft.winCondition}
                onValueChange={(winCondition) => patch({ winCondition })}
                options={[
                  { value: "score", label: "Score" },
                  { value: "accuracy", label: "Accuracy" },
                  { value: "combo", label: "Combo" },
                  { value: "score_v2", label: "ScoreV2" },
                ]}
              />
            </FormField>
            <FormField label={t("dashboard:tournament.editionTeamFormation")}>
              <Segmented<EditionDraft["teamFormation"]>
                aria-label={t("dashboard:tournament.editionTeamFormation")}
                value={draft.teamFormation}
                onValueChange={(teamFormation) => patch({ teamFormation })}
                options={[
                  { value: "players", label: t("dashboard:edition.teamFormationPlayers") },
                  { value: "staff", label: t("dashboard:edition.teamFormationStaff") },
                ]}
              />
            </FormField>
            <FormField label={t("dashboard:editionCreate.pools")} description={t("dashboard:editionCreate.poolsHint")}>
              <Segmented<"now" | "later">
                aria-label={t("dashboard:editionCreate.pools")}
                value={pools}
                onValueChange={setPools}
                options={[
                  { value: "later", label: t("dashboard:editionCreate.poolsLater") },
                  { value: "now", label: t("dashboard:editionCreate.poolsNow") },
                ]}
              />
            </FormField>
            <TournamentDiscordCard lng={lng} tournamentId={tournamentId} />
          </section>

          <Toolbar>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              {t("common.cancel")}
            </Button>
            <Button
              disabled={!draft.name.trim() || copy.isPending}
              loading={create.isPending}
              onClick={() => create.mutate()}
            >
              {t("dashboard:common.create")}
            </Button>
          </Toolbar>
        </Stack>
      </DialogContent>
    </Dialog>
  )
}
