"use client"

import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import {
  Button,
  LoadingState,
  Panel,
  Stat,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { EditionPageChrome } from "@/features/dashboard/edition-page-chrome"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useParams } from "next/navigation"
import { useEffect, useState, type ReactNode } from "react"
import { getGuildBilling } from "@/features/billing/api"
import {
  DonorFeatureGateProvider,
  PremiumBadge,
  useRequireDonor,
} from "@/features/billing/donor-feature-gate"
import {
  applyDiscordSetup,
  getDiscordSetup,
  listStaff,
  patchDiscordSetup,
} from "@/features/dashboard/api"
import {
  listDiscordCategories,
  listDiscordChannels,
  listDiscordRoles,
} from "@/features/discord/api"
import { useNotify } from "@/components/notify/toast"
import { DataTable } from "@/components/data-table"
import { DiscordSetupEditor } from "@/components/discord-setup-editor"
import { DiscordSetupStatus } from "@/components/discord-setup-status"
import { labelOf } from "@/components/resource-list"
import {
  discordSetupRolesValid,
  normalizeDiscordSetup,
  payloadFromDraft,
  type EditionDiscordSetup,
} from "@/lib/discord-setup"

export default function DiscordSetupPage() {
  const { t } = useSiteI18n()
  const { edition_id, guild_id } = useParams<{ edition_id: string; guild_id: string }>()
  const notify = useNotify()
  const qc = useQueryClient()
  const [draft, setDraft] = useState<EditionDiscordSetup | null>(null)

  const setup = useQuery({
    queryKey: ["discord-setup", edition_id],
    queryFn: () => getDiscordSetup(edition_id),
  })
  const categories = useQuery({
    queryKey: ["discord-categories", guild_id],
    queryFn: () => listDiscordCategories(guild_id),
  })
  const channels = useQuery({
    queryKey: ["discord-channels", guild_id],
    queryFn: () => listDiscordChannels(guild_id),
  })
  const roles = useQuery({
    queryKey: ["discord-roles", guild_id],
    queryFn: () => listDiscordRoles(guild_id),
  })
  const staff = useQuery({
    queryKey: ["dash-staff", edition_id],
    queryFn: () => listStaff({ edition_id }),
  })
  const billing = useQuery({
    queryKey: ["guild-billing", guild_id],
    queryFn: () => getGuildBilling(guild_id),
  })
  const donorActive = Boolean(billing.data?.donorActive ?? billing.data?.pro)

  useEffect(() => {
    if (setup.data) setDraft(normalizeDiscordSetup(setup.data))
  }, [setup.data])

  useEffect(() => {
    if (setup.isError) notify.error(setup.error)
  }, [setup.isError, setup.error, notify])

  const rolesValid = Boolean(draft && discordSetupRolesValid(draft.roles ?? []))

  const save = useMutation({
    mutationFn: () => patchDiscordSetup(edition_id, payloadFromDraft(draft ?? {})),
    onSuccess: () => {
      notify.success(t("dashboard:discord.setupSaved"))
      void qc.invalidateQueries({ queryKey: ["discord-setup", edition_id] })
    },
    onError: (e) => notify.error(e),
  })
  const apply = useMutation({
    mutationFn: async () => {
      await patchDiscordSetup(edition_id, payloadFromDraft(draft ?? {}))
      return applyDiscordSetup(edition_id)
    },
    onSuccess: () => {
      notify.success(t("dashboard:discord.setupApplied"))
      void qc.invalidateQueries({ queryKey: ["discord-setup", edition_id] })
    },
    onError: (e) => {
      const body =
        e && typeof e === "object" && "body" in e
          ? ((e as { body?: unknown }).body as { errors?: unknown; message?: unknown } | undefined)
          : undefined
      const errors = Array.isArray(body?.errors) ? body.errors.map((item) => String(item)) : []
      notify.error(errors.length ? errors.slice(0, 3).join(" · ") : e)
      void qc.invalidateQueries({ queryKey: ["discord-setup", edition_id] })
    },
  })

  const channelRows = (Array.isArray(channels.data) ? channels.data : []) as Record<
    string,
    unknown
  >[]
  const roleRows = (Array.isArray(roles.data) ? roles.data : []) as Record<string, unknown>[]

  return (
    <DonorFeatureGateProvider donorActive={donorActive} guildId={guild_id}>
    <DiscordSetupBody
      draftReady={Boolean(draft)}
      rolesValid={rolesValid}
      savePending={save.isPending}
      applyPending={apply.isPending}
      onSave={() => save.mutate()}
      onApply={() => apply.mutate()}
    >
      <DiscordSetupStatus setup={draft} />

      <div className="page-grid page-grid--cards">
        <Panel variant="glass" tight>
          <Stat
            label={t("dashboard:discord.categories")}
            value={Array.isArray(categories.data) ? categories.data.length : "—"}
            size="sm"
          />
        </Panel>
        <Panel variant="glass" tight>
          <Stat label={t("dashboard:discord.liveChannels")} value={channelRows.length || "—"} size="sm" />
        </Panel>
        <Panel variant="glass" tight>
          <Stat label={t("dashboard:discord.liveRoles")} value={roleRows.length || "—"} size="sm" />
        </Panel>
      </div>

      <Tabs defaultValue="editor">
        <TabsList full>
          <TabsTrigger value="editor">{t("dashboard:discord.tabSetup")}</TabsTrigger>
          <TabsTrigger value="channels">{t("dashboard:discord.liveChannels")}</TabsTrigger>
          <TabsTrigger value="roles">{t("dashboard:discord.liveRoles")}</TabsTrigger>
        </TabsList>

        <TabsContent value="editor">
          {setup.isLoading || !draft ? (
            <LoadingState />
          ) : (
            <DiscordSetupEditor
              value={draft}
              onChange={setDraft}
              liveRoles={roleRows.map((row) => ({
                id: String(row.id),
                name: String(row.name ?? row.id),
                color: row.color == null ? undefined : String(row.color),
              }))}
              liveChannels={channelRows.map((row) => ({
                id: String(row.id),
                name: String(row.name ?? row.id),
                parent_id: row.parent_id == null ? null : String(row.parent_id),
              }))}
              liveCategories={(Array.isArray(categories.data) ? categories.data : []).map((row) => {
                const category = row as Record<string, unknown>
                return { id: String(category.id), name: String(category.name ?? category.id) }
              })}
              assignedMembers={(Array.isArray(staff.data) ? staff.data : []).map((row) => {
                const member = row as Record<string, unknown>
                return {
                  id: String(member.id),
                  name: String(member.user_name ?? member.name ?? member.user_id ?? member.id),
                  avatar: member.user_avatar == null ? null : String(member.user_avatar),
                  roles: Array.isArray(member.roles)
                    ? member.roles.map((role) => String(role))
                    : [],
                }
              })}
            />
          )}
        </TabsContent>

        <TabsContent value="channels">
          <DataTable
            loading={channels.isLoading}
            rows={channelRows.slice(0, 50)}
            emptyTitle={t("dashboard:discord.emptyChannels")}
            columns={[
              { key: "name", header: t("dashboard:common.colChannel"), cell: (row) => labelOf(row) },
              { key: "id", header: t("dashboard:common.colId"), cell: (row) => String(row.id ?? "—") },
            ]}
          />
        </TabsContent>

        <TabsContent value="roles">
          <DataTable
            loading={roles.isLoading}
            rows={roleRows.slice(0, 50)}
            emptyTitle={t("dashboard:discord.emptyRoles")}
            columns={[
              { key: "name", header: t("dashboard:common.colRole"), cell: (row) => labelOf(row) },
              { key: "id", header: t("dashboard:common.colId"), cell: (row) => String(row.id ?? "—") },
            ]}
          />
        </TabsContent>
      </Tabs>
    </DiscordSetupBody>
    </DonorFeatureGateProvider>
  )
}

function DiscordSetupBody({
  draftReady,
  rolesValid,
  savePending,
  applyPending,
  onSave,
  onApply,
  children,
}: {
  draftReady: boolean
  rolesValid: boolean
  savePending: boolean
  applyPending: boolean
  onSave: () => void
  onApply: () => void
  children: ReactNode
}) {
  const { t } = useSiteI18n()
  const requireDonor = useRequireDonor()
  return (
    <EditionPageChrome
      title={t("dashboard:discord.title")}
      crumb={t("dashboard:discord.title")}
      description={t("dashboard:discord.description")}
      actions={
        <Toolbar>
          <Button onClick={onSave} disabled={!draftReady || !rolesValid} loading={savePending}>
            {t("dashboard:common.save")}
          </Button>
          <Button
            variant="default"
            disabled={!rolesValid}
            loading={applyPending}
            onClick={() => requireDonor(onApply)}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: "0.35rem" }}>
              {t("dashboard:common.apply")}
              <PremiumBadge />
            </span>
          </Button>
          {!rolesValid ? <Text muted>{t("dashboard:discordSetup.fillRoles")}</Text> : null}
        </Toolbar>
      }
    >
      {children}
    </EditionPageChrome>
  )
}