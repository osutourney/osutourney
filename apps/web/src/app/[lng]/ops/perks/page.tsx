"use client"

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  EmptyState,
  IconButton,
  Input,
  LoadingState,
  NumberStepper,
  Panel,
  Segmented,
  Stack,
  Switch,
  Text,
  Textarea,
  Toolbar,
} from "@osutourney/ui"
import {
  PERK_KINDS,
  PERK_KINDS_WITH_AMOUNT,
  perkInputSchema,
  type PerkAudience,
  type PerkKind,
  type PerkView,
} from "@osutourney/contracts/licensing"
import { IconPlus, IconTrash } from "@tabler/icons-react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { StatusChip } from "@/components/status-chip"
import { EntitySelect } from "@/components/entity-select"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { FormField } from "@/components/form-field"
import { useNotify } from "@/components/notify/toast"
import { OpsPageChrome } from "@/components/ops-page-chrome"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import {
  addSupporter,
  createPerk,
  deletePerk,
  getOpsPerks,
  listOpsLicenses,
  removeSupporter,
  setPerkActive,
} from "@/features/ops/api"
import { asPagedList, withPageParams } from "@/lib/paged-list"
import type { OpsLicenseView } from "@osutourney/contracts/read-views"
import "@/components/perk-list.css"

const EMPTY = {
  kind: "free_editions" as PerkKind,
  name: "",
  description: "",
  amount: 1,
  reference: "",
  audience: "supporters" as PerkAudience,
}

export default function OpsPerksPage() {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const feedback = useFeedback()
  const queryClient = useQueryClient()
  const [draft, setDraft] = useState<typeof EMPTY | null>(null)
  const [adding, setAdding] = useState("")

  const overview = useQuery({ queryKey: ["ops-perks"], queryFn: getOpsPerks })
  const tournaments = useQuery({
    queryKey: ["ops-perks-tournaments"],
    queryFn: () => listOpsLicenses(withPageParams({ q: "" }, 1, 100)),
  })
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ["ops-perks"] })
  const onError = (error: unknown) => notify.error(error)

  const create = useMutation({
    mutationFn: createPerk,
    onSuccess: () => {
      setDraft(null)
      refresh()
    },
    onError,
  })
  const toggle = useMutation({
    mutationFn: ({ id, active }: { id: number; active: boolean }) => setPerkActive(id, active),
    onSuccess: refresh,
    onError,
  })
  const remove = useMutation({ mutationFn: deletePerk, onSuccess: refresh, onError })
  const add = useMutation({
    mutationFn: addSupporter,
    onSuccess: () => {
      setAdding("")
      refresh()
    },
    onError,
  })
  const drop = useMutation({ mutationFn: removeSupporter, onSuccess: refresh, onError })

  const parsed = draft
    ? perkInputSchema.safeParse({
        ...draft,
        amount: PERK_KINDS_WITH_AMOUNT.includes(draft.kind) ? draft.amount : 0,
        reference: draft.kind === "pack_discount" ? draft.reference : "",
      })
    : null

  const perks = overview.data?.perks ?? []
  const supporters = overview.data?.supporters ?? []
  const listed = new Set(supporters.map((row) => row.tournament_id))
  const options = asPagedList<OpsLicenseView>(tournaments.data, 100)
    .items.filter((row) => !listed.has(row.tournament_id))
    .map((row) => ({ value: String(row.tournament_id), label: row.name }))

  async function confirmRemove(perk: PerkView) {
    const ok = await feedback.confirm({
      title: t("dashboard:ops.perks.removeTitle", { name: perk.name }),
      description: t("dashboard:ops.perks.removeBody"),
      destructive: true,
    })
    if (ok) remove.mutate(perk.id)
  }

  const summary = (perk: PerkView) =>
    [
      t(`dashboard:ops.perks.effect.${perk.kind}`, { amount: perk.amount }),
      t(`dashboard:ops.perks.audience.${perk.audience}`),
    ].join(" · ")

  return (
    <OpsPageChrome
      title={t("dashboard:ops.perks.title")}
      crumb={t("dashboard:ops.perks.title")}
      description={t("dashboard:ops.perks.description")}
      actions={
        <Button size="sm" onClick={() => setDraft(EMPTY)}>
          <IconPlus aria-hidden />
          {t("dashboard:ops.perks.new")}
        </Button>
      }
    >
      {overview.isLoading ? (
        <LoadingState />
      ) : (
        <Stack spacing="loose">
          {perks.length === 0 ? (
            <EmptyState
              title={t("dashboard:ops.perks.empty")}
              description={t("dashboard:ops.perks.emptyHint")}
            />
          ) : (
            <ul className="perk-list">
              {perks.map((perk) => (
                <li key={perk.id} className="perk-list__item" data-active={perk.active || undefined}>
                  <Switch
                    checked={perk.active}
                    disabled={toggle.isPending}
                    aria-label={t("dashboard:ops.perks.toggle", { name: perk.name })}
                    onCheckedChange={(active) => toggle.mutate({ id: perk.id, active })}
                  />
                  <span className="perk-list__text">
                    <Text style={{ fontWeight: 600 }}>{perk.name}</Text>
                    <Text muted>{summary(perk)}</Text>
                    {perk.description ? <Text muted>{perk.description}</Text> : null}
                  </span>
                  <StatusChip status={perk.active ? "active" : "inactive"} label={t(perk.active ? "dashboard:ops.perks.on" : "dashboard:ops.perks.off")} />
                  <IconButton
                    variant="ghost"
                    aria-label={t("dashboard:ops.perks.remove", { name: perk.name })}
                    onClick={() => void confirmRemove(perk)}
                  >
                    <IconTrash aria-hidden />
                  </IconButton>
                </li>
              ))}
            </ul>
          )}

          <Panel>
            <Panel.Header>
              <Text style={{ fontWeight: 600 }}>{t("dashboard:ops.perks.supporters")}</Text>
              <Text muted>{t("dashboard:ops.perks.supportersHint")}</Text>
            </Panel.Header>
            <Panel.Body>
              <Stack spacing="tight">
                <Toolbar>
                  <EntitySelect
                    size="sm"
                    value={adding || null}
                    onValueChange={(next) => setAdding(next ?? "")}
                    options={options}
                    placeholder={t("dashboard:ops.perks.pickTournament")}
                    aria-label={t("dashboard:ops.perks.pickTournament")}
                  />
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={!adding}
                    loading={add.isPending}
                    onClick={() => add.mutate({ tournament_id: Number(adding), note: "" })}
                  >
                    {t("dashboard:ops.perks.addSupporter")}
                  </Button>
                </Toolbar>
                {supporters.length === 0 ? (
                  <Text muted>{t("dashboard:ops.perks.noSupporters")}</Text>
                ) : (
                  <ul className="perk-list">
                    {supporters.map((row) => (
                      <li key={row.tournament_id} className="perk-list__item">
                        <span className="perk-list__text">
                          <Text>{row.name}</Text>
                        </span>
                        <IconButton
                          variant="ghost"
                          aria-label={t("dashboard:ops.perks.removeSupporter", { name: row.name })}
                          onClick={() => drop.mutate(row.tournament_id)}
                        >
                          <IconTrash aria-hidden />
                        </IconButton>
                      </li>
                    ))}
                  </ul>
                )}
              </Stack>
            </Panel.Body>
          </Panel>
        </Stack>
      )}

      <Dialog open={draft !== null} onOpenChange={(open) => { if (!open) setDraft(null) }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("dashboard:ops.perks.new")}</DialogTitle>
            <DialogDescription>{t("dashboard:ops.perks.newHint")}</DialogDescription>
          </DialogHeader>
          {draft ? (
            <Stack spacing="tight">
              <FormField
                label={t("dashboard:ops.perks.kind")}
                optionsHelp={PERK_KINDS.map((kind) => ({
                  label: t(`dashboard:ops.perks.kindName.${kind}`),
                  description: t(`dashboard:ops.perks.kindHelp.${kind}`),
                }))}
              >
                <EntitySelect
                  value={draft.kind}
                  onValueChange={(kind) => setDraft({ ...draft, kind: (kind ?? "custom") as PerkKind })}
                  options={PERK_KINDS.map((kind) => ({
                    value: kind,
                    label: t(`dashboard:ops.perks.kindName.${kind}`),
                  }))}
                />
              </FormField>
              <FormField label={t("dashboard:ops.perks.name")}>
                <Input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
              </FormField>
              <FormField
                label={t("dashboard:ops.perks.publicText")}
                description={t("dashboard:ops.perks.publicTextHint")}
              >
                <Textarea
                  value={draft.description}
                  onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                />
              </FormField>
              {PERK_KINDS_WITH_AMOUNT.includes(draft.kind) ? (
                <FormField
                  label={t(
                    draft.kind === "pack_discount" ? "dashboard:ops.perks.percent" : "dashboard:ops.perks.amount",
                  )}
                >
                  <NumberStepper
                    value={draft.amount}
                    min={1}
                    max={draft.kind === "pack_discount" ? 90 : 100}
                    onChange={(value) => setDraft({ ...draft, amount: Number(value) || 1 })}
                    aria-label={t("dashboard:ops.perks.amount")}
                  />
                </FormField>
              ) : null}
              {draft.kind === "pack_discount" ? (
                <FormField
                  label={t("dashboard:ops.perks.paddleId")}
                  description={t("dashboard:ops.perks.paddleIdHint")}
                >
                  <Input
                    value={draft.reference}
                    placeholder="dsc_…"
                    onChange={(e) => setDraft({ ...draft, reference: e.target.value })}
                  />
                </FormField>
              ) : null}
              <FormField label={t("dashboard:ops.perks.for")}>
                <Segmented
                  aria-label={t("dashboard:ops.perks.for")}
                  value={draft.audience}
                  onValueChange={(audience: PerkAudience) => setDraft({ ...draft, audience })}
                  options={(["supporters", "everyone"] as const).map((value) => ({
                    value,
                    label: t(`dashboard:ops.perks.audience.${value}`),
                  }))}
                />
              </FormField>
              <Toolbar>
                <Button variant="outline" onClick={() => setDraft(null)}>
                  {t("dashboard:common.cancel")}
                </Button>
                <Button
                  disabled={!parsed?.success}
                  loading={create.isPending}
                  onClick={() => parsed?.success && create.mutate(parsed.data)}
                >
                  {t("dashboard:ops.perks.create")}
                </Button>
              </Toolbar>
            </Stack>
          ) : null}
        </DialogContent>
      </Dialog>
    </OpsPageChrome>
  )
}
