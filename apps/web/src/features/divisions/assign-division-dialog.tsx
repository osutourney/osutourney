"use client"

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Input,
  Stack,
  Toolbar,
} from "@osutourney/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect, useMemo, useState } from "react"
import { EntitySelect } from "@/components/entity-select"
import { FormField } from "@/components/form-field"
import { useNotify } from "@/components/notify/toast"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import {
  assignDivisions,
  getDivisionRecommendations,
  listEditionDivisions,
  type DivisionPoolType,
} from "@/lib/divisions-api"

type Row = Record<string, unknown>

/** "Assign division" action shared by the Teams and Players row menus. */
export function AssignDivisionDialog({
  editionId,
  type,
  entry,
  open,
  onOpenChange,
  onAssigned,
}: {
  editionId: string
  type: DivisionPoolType
  entry: { id: string; name: string; divisionId: string | null } | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onAssigned?: () => void
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const qc = useQueryClient()
  const [divisionId, setDivisionId] = useState<string | null>(null)
  const [reason, setReason] = useState("")

  useEffect(() => {
    if (!open) return
    setDivisionId(entry?.divisionId ?? null)
    setReason("")
  }, [open, entry?.divisionId, entry?.id])

  const divisions = useQuery({
    queryKey: ["division-assignment", "divisions", editionId],
    queryFn: () => listEditionDivisions(editionId),
    enabled: open,
  })
  const recommendations = useQuery({
    queryKey: ["division-assignment", "recommendations", editionId, type],
    queryFn: () => getDivisionRecommendations(editionId, type),
    enabled: open,
  })

  const recommendedId = useMemo(() => {
    const match = (recommendations.data ?? []).find((value) => {
      const entryRow = ((value as Row).entry ?? {}) as Row
      return String(entryRow.id ?? "") === entry?.id
    }) as Row | undefined
    const id = match?.recommended_division_id
    return id == null ? null : String(id)
  }, [recommendations.data, entry?.id])

  const options = useMemo(
    () =>
      (divisions.data ?? []).map((value) => {
        const division = value as Row
        const id = String(division.id ?? "")
        const name = String(division.name ?? division.slug ?? id)
        return {
          value: id,
          label: id === recommendedId ? `${name} · ${t("dashboard:assignDivision.recommended")}` : name,
        }
      }),
    [divisions.data, recommendedId, t],
  )

  const assign = useMutation({
    mutationFn: () =>
      assignDivisions(
        editionId,
        [{ type, id: String(entry?.id), division_id: divisionId, reason: reason.trim() }],
        "manual",
      ),
    onSuccess: () => {
      notify.success(t("dashboard:assignDivision.saved"))
      void qc.invalidateQueries({ queryKey: ["division-assignment"] })
      onAssigned?.()
      onOpenChange(false)
    },
    onError: (error) => notify.error(error),
  })

  const canSave =
    Boolean(entry) && Boolean(divisionId) && reason.trim().length > 0 && !assign.isPending

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("dashboard:assignDivision.title")}</DialogTitle>
          <DialogDescription>
            {t("dashboard:assignDivision.description", { name: entry?.name ?? "" })}
          </DialogDescription>
        </DialogHeader>
        {options.length === 0 && !divisions.isLoading ? (
          <EmptyState title={t("dashboard:assignDivision.none")} />
        ) : (
          <Stack spacing="tight">
            <FormField
              label={t("dashboard:assignDivision.division")}
              description={t("dashboard:assignDivision.divisionHint")}
              optionsHelp={
                recommendedId
                  ? [
                      {
                        label: t("dashboard:assignDivision.recommended"),
                        description: t("dashboard:assignDivision.recommendedHelp"),
                      },
                    ]
                  : undefined
              }
            >
              <EntitySelect
                value={divisionId}
                options={options}
                placeholder={t("dashboard:divisions.chooseDivision")}
                onValueChange={setDivisionId}
              />
            </FormField>
            <FormField
              label={t("dashboard:assignDivision.reason")}
              description={t("dashboard:assignDivision.reasonHint")}
            >
              <Input value={reason} onChange={(event) => setReason(event.target.value)} />
            </FormField>
            <Toolbar>
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                {t("common.cancel")}
              </Button>
              <Button disabled={!canSave} onClick={() => assign.mutate()}>
                {t("dashboard:assignDivision.save")}
              </Button>
            </Toolbar>
          </Stack>
        )}
      </DialogContent>
    </Dialog>
  )
}
