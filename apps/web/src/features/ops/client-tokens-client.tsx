"use client"

import type { ClientTokenDto } from '@osutourney/contracts/client-tokens';
import {
  Badge,
  Button,
  DateTimeField,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
  Panel,
  Stack,
  Switch,
  Text,
  Textarea,
  Toolbar,
} from "@osutourney/ui"
import { IconCopy } from "@tabler/icons-react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { CatalogSearch } from "@/features/catalogs/catalog-search"
import { DataTable } from "@/components/data-table"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { FormField } from "@/components/form-field"
import { useNotify } from "@/components/notify/toast"
import { OpsPageChrome } from "@/components/ops-page-chrome"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { createClientToken, listClientTokens, revokeClientToken } from "./api"
import { formatOpsDate } from "@/lib/ops-rows"

const QUERY_KEY = ["ops-client-tokens"]

type Draft = {
  name: string
  allTournaments: boolean
  tournaments: Array<{ id: string; label: string }>
  origins: string
  /** Wall-clock `YYYY-MM-DDTHH:mm` from the picker, or "". */
  expiresAt: string
}

const EMPTY: Draft = { name: "", allTournaments: true, tournaments: [], origins: "", expiresAt: "" }

function tokenStatus(row: ClientTokenDto): "active" | "revoked" | "expired" {
  if (row.revoked) return "revoked"
  if (row.expires_at && new Date(row.expires_at).getTime() <= Date.now()) return "expired"
  return "active"
}

/** `/ops/client-tokens`: list, mint (secret shown once) and revoke `otc_` tokens. */
export function ClientTokensClient() {
  const { t, lng } = useSiteI18n()
  const notify = useNotify()
  const feedback = useFeedback()
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<Draft>(EMPTY)
  const [secret, setSecret] = useState<string | null>(null)

  const tokens = useQuery({ queryKey: QUERY_KEY, queryFn: listClientTokens })

  const create = useMutation({
    mutationFn: () => {
      const origins = draft.origins.split(/\s+/).map((line) => line.trim()).filter(Boolean)
      return createClientToken({
        name: draft.name.trim(),
        tournament_ids: draft.allTournaments ? "all" : draft.tournaments.map((item) => Number(item.id)),
        allowed_origins: origins.length > 0 ? origins : null,
        expires_at: draft.expiresAt ? new Date(draft.expiresAt).toISOString() : null,
      })
    },
    onSuccess: (created) => {
      notify.success(t("dashboard:ops.clientTokens.created"))
      setSecret(created.token)
      setOpen(false)
      setDraft(EMPTY)
      void qc.invalidateQueries({ queryKey: QUERY_KEY })
    },
    onError: (error) => notify.error(error),
  })

  const revoke = useMutation({
    mutationFn: (id: string) => revokeClientToken(id),
    onSuccess: () => {
      notify.success(t("dashboard:ops.clientTokens.revoked"))
      void qc.invalidateQueries({ queryKey: QUERY_KEY })
    },
    onError: (error) => notify.error(error),
  })

  async function confirmRevoke(id: string) {
    const ok = await feedback.confirm({
      title: t("dashboard:ops.clientTokens.revokeTitle"),
      description: t("dashboard:ops.clientTokens.revokeBody"),
      confirmLabel: t("dashboard:ops.clientTokens.revoke"),
      destructive: true,
    })
    if (ok) revoke.mutate(id)
  }

  async function copySecret() {
    if (!secret) return
    try {
      await navigator.clipboard.writeText(secret)
      notify.success(t("dashboard:ops.clientTokens.copied"))
    } catch (error) {
      notify.error(error)
    }
  }

  const canCreate =
    draft.name.trim().length > 0 && (draft.allTournaments || draft.tournaments.length > 0)

  return (
    <OpsPageChrome
      title={t("dashboard:ops.clientTokens.title")}
      crumb={t("dashboard:ops.clientTokens.title")}
      description={t("dashboard:ops.clientTokens.description")}
      actions={<Button onClick={() => setOpen(true)}>{t("dashboard:ops.clientTokens.create")}</Button>}
    >
      {secret ? (
        <Panel variant="muted" tight>
          <Stack spacing="tight">
            <Text style={{ fontWeight: 600 }}>{t("dashboard:ops.clientTokens.secretTitle")}</Text>
            <Text muted>{t("dashboard:ops.clientTokens.secretBody")}</Text>
            <Toolbar>
              <Input readOnly value={secret} onFocus={(e) => e.currentTarget.select()} />
              <Button size="sm" variant="outline" onClick={() => void copySecret()}>
                <IconCopy size={16} />
                {t("dashboard:common.copy")}
              </Button>
              <Button size="sm" onClick={() => setSecret(null)}>
                {t("dashboard:ops.clientTokens.dismiss")}
              </Button>
            </Toolbar>
          </Stack>
        </Panel>
      ) : null}

      <DataTable
        loading={tokens.isLoading}
        error={tokens.error ? t("dashboard:ops.listLoadFailed") : null}
        rows={tokens.data ?? []}
        emptyTitle={t("dashboard:ops.clientTokens.empty")}
        emptyDescription={t("dashboard:ops.clientTokens.emptyHint")}
        columns={[
          { key: "name", header: t("dashboard:common.colName"), cell: (row) => row.name },
          { key: "prefix", header: t("dashboard:ops.clientTokens.colPrefix"), cell: (row) => <code>{row.prefix_hint}…</code> },
          {
            key: "scope",
            header: t("dashboard:ops.clientTokens.colScope"),
            cell: (row) =>
              row.tournament_ids == null
                ? t("dashboard:ops.clientTokens.scopeAll")
                : t("dashboard:ops.clientTokens.scopeCount", { count: row.tournament_ids.length }),
          },
          {
            key: "last_used",
            header: t("dashboard:ops.clientTokens.colLastUsed"),
            cell: (row) => (row.last_used_at ? formatOpsDate(row.last_used_at) : t("dashboard:ops.clientTokens.never")),
          },
          {
            key: "expires",
            header: t("dashboard:ops.clientTokens.colExpires"),
            cell: (row) => (row.expires_at ? formatOpsDate(row.expires_at) : t("dashboard:ops.clientTokens.never")),
          },
          {
            key: "status",
            header: t("dashboard:ops.clientTokens.colStatus"),
            cell: (row) => {
              const status = tokenStatus(row)
              const label = {
                active: t("dashboard:ops.clientTokens.statusActive"),
                revoked: t("dashboard:ops.clientTokens.statusRevoked"),
                expired: t("dashboard:ops.clientTokens.statusExpired"),
              }[status]
              return <Badge variant={status === "active" ? "default" : "outline"}>{label}</Badge>
            },
          },
        ]}
        actions={(row) =>
          row.revoked ? null : (
            <Button
              size="sm"
              variant="destructive"
              loading={revoke.isPending && revoke.variables === row.id}
              onClick={() => void confirmRevoke(row.id)}
            >
              {t("dashboard:ops.clientTokens.revoke")}
            </Button>
          )
        }
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("dashboard:ops.clientTokens.createTitle")}</DialogTitle>
            <DialogDescription>{t("dashboard:ops.clientTokens.description")}</DialogDescription>
          </DialogHeader>
          <Stack spacing="tight">
            <FormField label={t("dashboard:ops.clientTokens.name")} description={t("dashboard:ops.clientTokens.nameHint")}>
              <Input
                value={draft.name}
                maxLength={128}
                onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
              />
            </FormField>
            <FormField label={t("dashboard:ops.clientTokens.allTournaments")}>
              <Switch
                checked={draft.allTournaments}
                onCheckedChange={(allTournaments) => setDraft((d) => ({ ...d, allTournaments }))}
              />
            </FormField>
            {draft.allTournaments ? null : (
              <FormField label={t("dashboard:ops.clientTokens.tournaments")}>
                <Stack spacing="tight">
                  <CatalogSearch
                    resource="tournaments"
                    placeholder={t("dashboard:ops.clientTokens.tournamentPlaceholder")}
                    onSelect={(item) =>
                      setDraft((d) =>
                        d.tournaments.some((x) => x.id === item.id)
                          ? d
                          : {
                              ...d,
                              tournaments: [...d.tournaments, { id: item.id, label: String(item.label ?? item.name ?? item.id) }],
                            },
                      )
                    }
                  />
                  <Toolbar>
                    {draft.tournaments.map((item) => (
                      <Button
                        key={item.id}
                        size="sm"
                        variant="outline"
                        aria-label={`${t("dashboard:ops.clientTokens.removeTournament")} ${item.label}`}
                        onClick={() =>
                          setDraft((d) => ({ ...d, tournaments: d.tournaments.filter((x) => x.id !== item.id) }))
                        }
                      >
                        {item.label} ×
                      </Button>
                    ))}
                  </Toolbar>
                </Stack>
              </FormField>
            )}
            <FormField label={t("dashboard:ops.clientTokens.origins")} description={t("dashboard:ops.clientTokens.originsHint")}>
              <Textarea
                rows={3}
                spellCheck={false}
                value={draft.origins}
                onChange={(e) => setDraft((d) => ({ ...d, origins: e.target.value }))}
              />
            </FormField>
            <FormField label={t("dashboard:ops.clientTokens.expiresAt")} description={t("dashboard:ops.clientTokens.expiresHint")}>
              <DateTimeField
                value={draft.expiresAt}
                locale={lng}
                onChange={(expiresAt) => setDraft((d) => ({ ...d, expiresAt }))}
              />
            </FormField>
            <Toolbar>
              <Button variant="outline" onClick={() => setOpen(false)}>
                {t("dashboard:common.cancel")}
              </Button>
              <Button disabled={!canCreate} loading={create.isPending} onClick={() => create.mutate()}>
                {t("dashboard:common.create")}
              </Button>
            </Toolbar>
          </Stack>
        </DialogContent>
      </Dialog>
    </OpsPageChrome>
  )
}
