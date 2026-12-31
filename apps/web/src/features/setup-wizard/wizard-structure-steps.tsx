"use client"

import { Badge, Button, EmptyState, FieldHint, Stack, Text, Toolbar } from "@osutourney/ui"
import { IconPlus } from "@tabler/icons-react"
import { IconCheck, IconAlertCircle } from "@tabler/icons-react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useMemo, useState } from "react"
import { DivisionFormDialog } from "@/features/divisions/division-form-dialog"
import { EntitySelect } from "@/components/entity-select"
import { useNotify } from "@/components/notify/toast"
import { labelOf } from "@/components/resource-list"
import { patchRound } from "@/features/competition/api"
import { BeatmapFormDialog } from "@/features/mappool/beatmap-form-dialog"
import { MappoolFormDialog } from "@/features/mappool/mappool-form-dialog"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { asRecord } from "@/lib/format-record"
import {
  boundPoolIdForRound,
  poolBeatmapCount,
  type EditionSetupReadiness,
} from "./setup-readiness"

type Row = Record<string, unknown>

/** Step 6: Divisions and auto-generated rounds. */
export function DivisionsRoundsStep({
  editionId,
  divisions,
  rounds,
  single,
}: {
  editionId: string
  divisions: readonly Row[]
  rounds: readonly Row[]
  /** One division: it is not named nor added to, only its settings are edited. */
  single: boolean
}) {
  const { t } = useSiteI18n()
  const [editing, setEditing] = useState<Row | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)

  const roundCountByDiv = useMemo(() => {
    const map = new Map<string, number>()
    for (const round of rounds) {
      const divId = round.division_id ?? round.divisionId
      if (divId == null) continue
      const key = String(divId)
      map.set(key, (map.get(key) ?? 0) + 1)
    }
    return map
  }, [rounds])

  return (
    <Stack spacing="loose">
      <Toolbar>
        {single ? null : (
          <Button
            onClick={() => {
              setEditing(null)
              setDialogOpen(true)
            }}
          >
            <IconPlus size={16} />
            {t("dashboard:tournament.createDivision")}
          </Button>
        )}
        <Text muted>
          {t(single ? "dashboard:setupWizard.roundsCount" : "dashboard:setupWizard.divisionsCount", {
            divisions: divisions.length,
            rounds: rounds.length,
          })}
        </Text>
      </Toolbar>

      {divisions.length === 0 ? (
        <EmptyState
          title={t("dashboard:setupWizard.noDivisionsTitle")}
          description={t("dashboard:setupWizard.noDivisionsHint")}
        />
      ) : (
        <div className="setup-wizard__list">
          {divisions.map((div) => {
            const count = roundCountByDiv.get(String(div.id)) ?? 0
            return (
              <div key={String(div.id)} className="setup-wizard__row">
                <div className="setup-wizard__row-main">
                  <span className="setup-wizard__row-title">{single ? t("dashboard:setupWizard.competition") : labelOf(div)}</span>
                  <span className="setup-wizard__row-sub">
                    {t("dashboard:setupWizard.divisionRoundsMeta", { count })}
                  </span>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setEditing(div)
                    setDialogOpen(true)
                  }}
                >
                  {t("dashboard:rowMenu.edit")}
                </Button>
              </div>
            )
          })}
        </div>
      )}

      <DivisionFormDialog
        single={single}
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        editionId={editionId}
        division={editing}
      />
    </Stack>
  )
}

/** Step 7: Create mappools and add at least 1 beatmap to each pool you will bind. */
export function MappoolsBeatmapsStep({
  editionId,
  mappools,
}: {
  editionId: string
  mappools: readonly Row[]
}) {
  const { t } = useSiteI18n()
  const qc = useQueryClient()
  const [poolOpen, setPoolOpen] = useState(false)
  const [beatmapPool, setBeatmapPool] = useState<Row | null>(null)

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["mappools", editionId] })
    void qc.invalidateQueries({ queryKey: ["star-summaries", editionId] })
  }

  return (
    <Stack spacing="loose">
      <Toolbar>
        <Button onClick={() => setPoolOpen(true)}>
          <IconPlus size={16} />
          {t("dashboard:mappools.createMappool")}
        </Button>
        <FieldHint label={t("dashboard:mappools.createMappool")}>{t("dashboard:setupWizard.mappoolsHint")}</FieldHint>
      </Toolbar>

      {mappools.length === 0 ? (
        <EmptyState
          title={t("dashboard:setupWizard.noMappoolsTitle")}
          description={t("dashboard:setupWizard.noMappoolsHint")}
        />
      ) : (
        <div className="setup-wizard__list">
          {mappools.map((pool) => {
            const maps = poolBeatmapCount(pool)
            return (
              <div key={String(pool.id)} className="setup-wizard__row">
                <div className="setup-wizard__row-main">
                  <span className="setup-wizard__row-title">{labelOf(pool)}</span>
                  <span className="setup-wizard__row-sub">
                    {maps} {t("dashboard:mappools.mapsSuffix")}
                  </span>
                </div>
                <Toolbar>
                  <Badge variant={maps >= 1 ? "default" : "outline"}>
                    {maps >= 1
                      ? t("dashboard:setupWizard.poolReady")
                      : t("dashboard:setupWizard.poolNeedsMap")}
                  </Badge>
                  <Button size="sm" variant="outline" onClick={() => setBeatmapPool(pool)}>
                    {t("dashboard:mappools.addBeatmap")}
                  </Button>
                </Toolbar>
              </div>
            )
          })}
        </div>
      )}

      <MappoolFormDialog
        mode="create"
        open={poolOpen}
        onOpenChange={setPoolOpen}
        editionId={editionId}
        mappool={null}
        defaultName={`Pool ${mappools.length + 1}`}
        onSaved={refresh}
      />

      {beatmapPool ? (
        <BeatmapFormDialog
          mode="create"
          open={Boolean(beatmapPool)}
          onOpenChange={(next) => {
            if (!next) setBeatmapPool(null)
          }}
          mappoolId={String(beatmapPool.id)}
          gamemode={beatmapPool.gamemode}
          nextIndex={poolBeatmapCount(beatmapPool)}
          onSaved={() => {
            setBeatmapPool(null)
            refresh()
          }}
        />
      ) : null}
    </Stack>
  )
}

/** Step 8: Bind a mappool to every round + final readiness checklist. */
export function BindPoolsReviewStep({
  editionId,
  divisions,
  rounds,
  mappools,
  readiness,
  onJumpStep,
}: {
  editionId: string
  divisions: readonly Row[]
  rounds: readonly Row[]
  mappools: readonly Row[]
  readiness: EditionSetupReadiness
  onJumpStep: (stepIndex: number) => void
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const qc = useQueryClient()
  const [bulkPoolId, setBulkPoolId] = useState<string | null>(null)

  const divisionName = useMemo(
    () => new Map(divisions.map((d) => [String(d.id), labelOf(d)])),
    [divisions],
  )
  const poolsByRoundId = useMemo(() => {
    const map = new Map<string, string>()
    for (const pool of mappools) {
      const rid = pool.round_id ?? pool.roundId
      if (rid != null && !map.has(String(rid))) map.set(String(rid), String(pool.id))
    }
    return map
  }, [mappools])

  const poolOptions = useMemo(
    () =>
      mappools.map((pool) => ({
        value: String(pool.id),
        label: `${labelOf(pool)} (${poolBeatmapCount(pool)} ${t("dashboard:mappools.mapsSuffix")})`,
      })),
    [mappools, t],
  )

  const bindOne = useMutation({
    mutationFn: async ({ round, poolId }: { round: Row; poolId: string | null }) => {
      const settings: Row = { ...(asRecord(round.settings) ?? {}) }
      delete settings.mappool_id
      delete settings.mappoolId
      if (poolId) settings.mappool_id = Number(poolId)
      await patchRound(String(round.id), { settings })
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["rounds", editionId] })
      void qc.invalidateQueries({ queryKey: ["star-summaries", editionId] })
    },
    onError: (error) => notify.error(error),
  })

  const bindAllUnbound = useMutation({
    mutationFn: async (poolId: string) => {
      const targets = rounds.filter((round) => !boundPoolIdForRound(round, poolsByRoundId))
      await Promise.all(
        targets.map((round) => {
          const settings: Row = { ...(asRecord(round.settings) ?? {}), mappool_id: Number(poolId) }
          return patchRound(String(round.id), { settings })
        }),
      )
    },
    onSuccess: () => {
      notify.success(t("dashboard:setupWizard.bulkBound"))
      void qc.invalidateQueries({ queryKey: ["rounds", editionId] })
      void qc.invalidateQueries({ queryKey: ["star-summaries", editionId] })
    },
    onError: (error) => notify.error(error),
  })

  return (
    <Stack spacing="loose">
      {rounds.length > 0 && poolOptions.length > 0 && readiness.unboundRoundIds.length > 0 ? (
        <Toolbar>
          <EntitySelect
            value={bulkPoolId}
            onValueChange={setBulkPoolId}
            placeholder={t("dashboard:setupWizard.pickPoolForAll")}
            options={poolOptions}
          />
          <Button
            variant="outline"
            disabled={!bulkPoolId}
            loading={bindAllUnbound.isPending}
            onClick={() => bulkPoolId && bindAllUnbound.mutate(bulkPoolId)}
          >
            {t("dashboard:setupWizard.applyToUnbound")}
          </Button>
        </Toolbar>
      ) : null}

      {rounds.length === 0 ? (
        <EmptyState
          title={t("dashboard:structure.emptyRounds")}
          description={t("dashboard:setupWizard.noDivisionsHint")}
        />
      ) : (
        <div className="setup-wizard__list">
          {rounds.map((round) => {
            const boundId = boundPoolIdForRound(round, poolsByRoundId)
            const divId = round.division_id ?? round.divisionId
            const divLabel = divId != null ? divisionName.get(String(divId)) : undefined
            return (
              <div key={String(round.id)} className="setup-wizard__row">
                <div className="setup-wizard__row-main">
                  <span className="setup-wizard__row-title">{labelOf(round)}</span>
                  {divLabel ? <span className="setup-wizard__row-sub">{divLabel}</span> : null}
                </div>
                <div className="setup-wizard__row-control">
                  <EntitySelect
                    value={boundId}
                    onValueChange={(next) => bindOne.mutate({ round, poolId: next })}
                    placeholder={t("dashboard:structure.bindMappool")}
                    options={poolOptions}
                  />
                </div>
              </div>
            )
          })}
        </div>
      )}

      <div className="setup-wizard__checklist">
        <Text style={{ fontWeight: 600 }}>{t("dashboard:setupWizard.checklistTitle")}</Text>
        {readiness.steps.map((step, index) => (
          <div key={step.id} className="setup-wizard__check-item">
            <Toolbar>
              {step.complete ? <IconCheck size={16} aria-hidden /> : <IconAlertCircle size={16} aria-hidden />}
              <span>{t(`dashboard:setupWizard.steps.${step.id}`)}</span>
            </Toolbar>
            {step.complete ? (
              <Badge variant="default">{t("dashboard:setupWizard.ready")}</Badge>
            ) : (
              <Button size="sm" variant="ghost" onClick={() => onJumpStep(index)}>
                {t(`dashboard:setupWizard.missing.${step.missing[0]}`)}
              </Button>
            )}
          </div>
        ))}
      </div>
    </Stack>
  )
}
