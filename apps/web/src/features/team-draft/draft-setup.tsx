"use client"

import type { PlayerListItemView } from '@osutourney/contracts/entity-views';
import {
  TEAM_DRAFT_MAX_CAPTAINS,
  TEAM_DRAFT_MIN_CAPTAINS,
  TEAM_DRAFT_ORDERS,
  TEAM_DRAFT_TIMEOUTS,
  saveTeamDraftSchema,
  type SaveTeamDraftDto,
  type TeamDraftView,
} from '@osutourney/contracts/team-draft';
import { Button, Combobox, IconButton, Input, NumberStepper, Segmented, Stack, Text, Toolbar } from "@osutourney/ui"
import { IconArrowDown, IconArrowUp, IconX } from "@tabler/icons-react"
import { useMutation, useQuery } from "@tanstack/react-query"
import { useMemo, useState } from "react"
import { EntitySelect } from "@/components/entity-select"
import { rowUserDisplayName } from "@/components/entity"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { FormField } from "@/components/form-field"
import { useNotify } from "@/components/notify/toast"
import { listPlayers } from "@/lib/dashboard-api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { asPagedList } from "@/lib/paged-list"
import { runTeamDraftAction, saveTeamDraft } from "./api"
import { playerFacts } from "./draft-format"
import { useDraftError } from "./use-team-draft"
import "./draft-room.css"

const NO_DIVISION = "none"

const num = (value: unknown): number | null => (typeof value === "number" ? value : null)

const candidateLabel = (row: { name: string; facts: string }) => `${row.name} · ${row.facts}`

/** Everything decided before the draft starts: rules, captains and their order. */
export function DraftSetup({
  editionId,
  draft,
  rosterCap,
  divisions,
  suggestedDivision,
  onSaved,
  onDelete,
}: {
  editionId: string
  /** `null` for a new one. */
  draft: TeamDraftView | null
  rosterCap: number
  divisions: Array<{ id: number; name: string }>
  suggestedDivision: number | null
  onSaved: (draft: TeamDraftView) => void
  onDelete?: () => void
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const feedback = useFeedback()
  const errorText = useDraftError()
  const [name, setName] = useState(draft?.name ?? t("dashboard:teamDraft.defaultName"))
  const [division, setDivision] = useState<number | null>(draft ? draft.division?.id ?? null : suggestedDivision)
  const [order, setOrder] = useState(draft?.order ?? "snake")
  const [timeout, setTimeoutRule] = useState(draft?.timeout ?? "best")
  const [pickSeconds, setPickSeconds] = useState(String(draft?.pickSeconds ?? 120))
  const [picksPerTeam, setPicksPerTeam] = useState(String(draft?.picksPerTeam ?? Math.max(1, rosterCap - 1)))
  const [captains, setCaptains] = useState<SaveTeamDraftDto["captains"]>(() =>
    draft?.seats.flatMap((seat) => seat.captain
      ? [{ player_id: seat.captain.id, teamName: seat.teamName === seat.captain.username ? "" : seat.teamName }]
      : []) ?? [])

  const free = useQuery({
    queryKey: ["players", editionId, "without-team"],
    queryFn: () => listPlayers({ edition_id: editionId, withoutTeam: "true" }),
  })
  const candidates = useMemo(
    () => asPagedList<PlayerListItemView>(free.data).items
      .filter((row) => row.status === "accepted"
        && (division == null || row.division_id == null || Number(row.division_id) === division))
      .map((row) => ({
        id: Number(row.id),
        name: rowUserDisplayName(row),
        facts: playerFacts({
          tier: typeof row.tier === "string" ? row.tier : null,
          rank: num(row.rank), bws: num(row.bws), rating: num(row.rating),
        }),
        value: num(row.bws) ?? num(row.rank) ?? Infinity,
      }))
      .sort((a, b) => (a.value === b.value ? a.id - b.id : a.value - b.value)),
    [division, free.data],
  )
  const byId = useMemo(() => new Map(candidates.map((row) => [row.id, row])), [candidates])
  const chosen = new Set(captains.map((captain) => captain.player_id))
  const picks = Number(picksPerTeam) || 0
  const needed = captains.length * picks
  const available = candidates.filter((row) => !chosen.has(row.id)).length
  const minutes = Math.ceil((needed * (Number(pickSeconds) || 0)) / 60)

  const save = async () => {
    const parsed = saveTeamDraftSchema.safeParse({
      name, division_id: division, order, timeout,
      pickSeconds: Number(pickSeconds), picksPerTeam: picks, captains,
    })
    if (!parsed.success) throw new Error(t("dashboard:teamDraft.invalid"))
    return saveTeamDraft(editionId, draft?.id ?? null, parsed.data)
  }
  const onError = (error: unknown) => notify.error(errorText(error))
  const saving = useMutation({
    mutationFn: save,
    onSuccess: (saved) => {
      notify.success(t("dashboard:teamDraft.saved"))
      onSaved(saved)
    },
    onError,
  })
  // Both keep what is on the form: the draw and the start work on the saved draft.
  const saveAnd = useMutation({
    mutationFn: async (action: "shuffle" | "start") => {
      const saved = await save()
      try {
        return (await runTeamDraftAction(editionId, saved.id, action)).draft
      } catch (error) {
        onSaved(saved)
        throw error
      }
    },
    onSuccess: (saved) => {
      setCaptains((current) => saved.seats.flatMap((seat) => current.find((row) => row.player_id === seat.captain?.id) ?? []))
      onSaved(saved)
    },
    onError,
  })
  const busy = saving.isPending || saveAnd.isPending
  const ready = captains.length >= TEAM_DRAFT_MIN_CAPTAINS && available > 0

  function move(index: number, by: -1 | 1) {
    setCaptains((current) => {
      const next = [...current]
      const other = index + by
      if (!next[other]) return current
      ;[next[index], next[other]] = [next[other]!, next[index]!]
      return next
    })
  }

  async function start() {
    const ok = await feedback.confirm({
      title: t("dashboard:teamDraft.startTitle"),
      description: t("dashboard:teamDraft.startBody"),
      confirmLabel: t("dashboard:teamDraft.start"),
    })
    if (ok) saveAnd.mutate("start")
  }

  const missingFacts = free.isSuccess ? t("dashboard:teamDraft.captainLost") : ""

  return (
    <Stack spacing="loose">
      <div className="draft-teams">
        <FormField label={t("dashboard:teamDraft.name")}>
          <Input value={name} maxLength={80} aria-label={t("dashboard:teamDraft.name")} onChange={(event) => setName(event.target.value)} />
        </FormField>
        {divisions.length > 1 ? (
          <FormField label={t("dashboard:teamDraft.division")} description={t("dashboard:teamDraft.divisionHint")}>
            <EntitySelect
              aria-label={t("dashboard:teamDraft.division")}
              value={division == null ? NO_DIVISION : String(division)}
              onValueChange={(value) => setDivision(!value || value === NO_DIVISION ? null : Number(value))}
              options={[
                { value: NO_DIVISION, label: t("dashboard:teamDraft.noDivision") },
                ...divisions.map((row) => ({ value: String(row.id), label: row.name })),
              ]}
            />
          </FormField>
        ) : null}
        <FormField
          label={t("dashboard:teamDraft.picksPerTeam")}
          description={t("dashboard:teamDraft.picksPerTeamHint", { max: rosterCap })}
        >
          <NumberStepper
            aria-label={t("dashboard:teamDraft.picksPerTeam")}
            value={picksPerTeam} min={1} max={Math.max(1, Math.min(31, rosterCap - 1))} onChange={setPicksPerTeam}
          />
        </FormField>
        <FormField label={t("dashboard:teamDraft.pickSeconds")}>
          <NumberStepper
            aria-label={t("dashboard:teamDraft.pickSeconds")}
            value={pickSeconds} min={15} max={900} step={15} unit="s" onChange={setPickSeconds}
          />
        </FormField>
        <FormField
          label={t("dashboard:teamDraft.order")}
          optionsHelp={TEAM_DRAFT_ORDERS.map((value) => ({
            label: t(`dashboard:teamDraft.orders.${value}`), description: t(`dashboard:teamDraft.orderHelp.${value}`),
          }))}
        >
          <Segmented
            aria-label={t("dashboard:teamDraft.order")}
            value={order}
            onValueChange={setOrder}
            options={TEAM_DRAFT_ORDERS.map((value) => ({ value, label: t(`dashboard:teamDraft.orders.${value}`) }))}
          />
        </FormField>
        <FormField
          label={t("dashboard:teamDraft.timeout")}
          optionsHelp={TEAM_DRAFT_TIMEOUTS.map((value) => ({
            label: t(`dashboard:teamDraft.timeouts.${value}`), description: t(`dashboard:teamDraft.timeoutHelp.${value}`),
          }))}
        >
          <Segmented
            aria-label={t("dashboard:teamDraft.timeout")}
            value={timeout}
            onValueChange={setTimeoutRule}
            options={TEAM_DRAFT_TIMEOUTS.map((value) => ({ value, label: t(`dashboard:teamDraft.timeouts.${value}`) }))}
          />
        </FormField>
      </div>

      <FormField label={t("dashboard:teamDraft.captains")} description={t("dashboard:teamDraft.captainsHint")}>
        <Combobox
          key={captains.length}
          strict
          value=""
          aria-label={t("dashboard:teamDraft.addCaptain")}
          placeholder={t("dashboard:teamDraft.addCaptain")}
          emptyText={t("teamDraft.poolEmpty")}
          disabled={free.isLoading || captains.length >= TEAM_DRAFT_MAX_CAPTAINS}
          options={candidates.filter((row) => !chosen.has(row.id)).map(candidateLabel)}
          onValueChange={(label) => {
            const row = candidates.find((other) => candidateLabel(other) === label)
            if (row) setCaptains((current) => [...current, { player_id: row.id, teamName: "" }])
          }}
        />
        <ol className="draft-captains">
          {captains.map((captain, index) => {
            const row = byId.get(captain.player_id)
            const label = row?.name ?? draft?.seats.find((seat) => seat.captain?.id === captain.player_id)?.captain?.username
              ?? `#${captain.player_id}`
            return (
              <li key={captain.player_id} className="draft-captains__row">
                <span className="draft-team__order">{index + 1}</span>
                <span className="draft-player__text">
                  <span className="draft-player__name">{label}</span>
                  <span className="draft-player__facts">
                    {row ? row.facts : missingFacts}
                  </span>
                </span>
                <Input
                  className="draft-captains__team"
                  value={captain.teamName}
                  maxLength={96}
                  placeholder={t("dashboard:teamDraft.teamName")}
                  aria-label={`${t("dashboard:teamDraft.teamName")} · ${label}`}
                  onChange={(event) => setCaptains((current) => current.map((other, position) =>
                    position === index ? { ...other, teamName: event.target.value } : other))}
                />
                <Toolbar>
                  <IconButton variant="ghost" aria-label={`${t("dashboard:teamDraft.moveUp")} · ${label}`} disabled={index === 0} onClick={() => move(index, -1)}>
                    <IconArrowUp />
                  </IconButton>
                  <IconButton variant="ghost" aria-label={`${t("dashboard:teamDraft.moveDown")} · ${label}`} disabled={index === captains.length - 1} onClick={() => move(index, 1)}>
                    <IconArrowDown />
                  </IconButton>
                  <IconButton
                    variant="ghost"
                    aria-label={`${t("dashboard:teamDraft.removeCaptain")} · ${label}`}
                    onClick={() => setCaptains((current) => current.filter((_, position) => position !== index))}
                  >
                    <IconX />
                  </IconButton>
                </Toolbar>
              </li>
            )
          })}
        </ol>
      </FormField>

      <Text muted>
        {t("dashboard:teamDraft.summary", { teams: captains.length, picks: needed, free: available, minutes })}
      </Text>
      {captains.length >= TEAM_DRAFT_MIN_CAPTAINS && needed > available ? (
        <Text className="toast--error">{t("dashboard:teamDraft.shortPool", { missing: needed - available })}</Text>
      ) : null}
      {captains.length < TEAM_DRAFT_MIN_CAPTAINS ? <Text muted>{t("dashboard:teamDraft.needCaptains")}</Text> : null}

      <Toolbar>
        <Button disabled={!ready || busy} onClick={() => void start()}>{t("dashboard:teamDraft.start")}</Button>
        <Button variant="outline" loading={saving.isPending} disabled={busy} onClick={() => saving.mutate()}>
          {t("dashboard:common.save")}
        </Button>
        <Button variant="outline" disabled={busy || captains.length < 2} onClick={() => saveAnd.mutate("shuffle")}>
          {t("dashboard:teamDraft.shuffle")}
        </Button>
        {onDelete ? <Button variant="ghost" disabled={busy} onClick={onDelete}>{t("dashboard:teamDraft.delete")}</Button> : null}
      </Toolbar>
    </Stack>
  )
}
