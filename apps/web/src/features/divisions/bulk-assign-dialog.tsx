"use client"

import {
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Input,
  Stack,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { useMutation } from "@tanstack/react-query"
import { useState } from "react"
import { EntitySelect } from "@/components/entity-select"
import { FormField } from "@/components/form-field"
import { useNotify } from "@/components/notify/toast"
import { labelOf } from "@/components/resource-list"
import { assignDivisions, type DivisionPoolType } from "@/features/divisions/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { UNASSIGNED } from "@/lib/list-filters"
import { type Row, rowId } from "@/features/divisions/division-detail-model"

export function BulkAssignDialog({
  open,
  onOpenChange,
  editionId,
  type,
  keys,
  divisions,
  defaultTarget,
  onDone,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  editionId: string
  type: DivisionPoolType
  keys: string[]
  divisions: Row[]
  defaultTarget: string | null
  onDone: () => void
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const [chosen, setChosen] = useState<string | null>(null)
  const [reason, setReason] = useState("")
  const target = chosen ?? defaultTarget

  const assign = useMutation({
    mutationFn: () =>
      assignDivisions(
        editionId,
        keys.map((key) => ({
          type,
          id: key.split(":")[1] ?? "",
          division_id: target === UNASSIGNED ? null : target,
          reason: reason.trim(),
        })),
        "manual",
      ),
    onSuccess: () => {
      notify.success(t("dashboard:divisions.assigned"))
      setReason("")
      setChosen(null)
      onDone()
      onOpenChange(false)
    },
    onError: (error) => notify.error(error),
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("dashboard:divisions.assignSelected")}</DialogTitle>
        </DialogHeader>
        <Stack spacing="tight">
          <Text muted>{t("dashboard:divisions.selected", { count: String(keys.length) })}</Text>
          <FormField
            label={t("dashboard:assignDivision.division")}
            description={t("dashboard:assignDivision.divisionHint")}
          >
            <EntitySelect
              value={target}
              placeholder={t("dashboard:divisions.chooseDivision")}
              onValueChange={setChosen}
              options={[
                { value: UNASSIGNED, label: t("dashboard:rows.unassigned") },
                ...divisions.map((row) => ({ value: rowId(row), label: labelOf(row) })),
              ]}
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
              {t("dashboard:common.cancel")}
            </Button>
            <Button
              disabled={!target || !reason.trim() || keys.length === 0}
              loading={assign.isPending}
              onClick={() => assign.mutate()}
            >
              {t("dashboard:assignDivision.save")}
            </Button>
          </Toolbar>
        </Stack>
      </DialogContent>
    </Dialog>
  )
}
