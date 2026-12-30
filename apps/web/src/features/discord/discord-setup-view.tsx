"use client"

import {
  LoadingState,
  Panel,
  Stat,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@osutourney/ui"
import { DonorFeatureGateProvider } from "@/features/billing/donor-feature-gate"
import { DataTable } from "@/components/data-table"
import { DiscordSetupEditor } from "@/components/discord-setup-editor"
import { DiscordSetupStatus } from "@/components/discord-setup-status"
import { labelOf } from "@/components/resource-list"
import { DiscordSetupBody } from "@/features/discord/discord-setup-body"
import type { DiscordSetupPageModel } from "@/features/discord/use-discord-setup-page"

export function DiscordSetupView({ model }: { model: DiscordSetupPageModel }) {
  const {
    t,
    guild_id,
    draft,
    setDraft,
    setup,
    categories,
    channels,
    roles,
    staff,
    donorActive,
    rolesValid,
    save,
    apply,
    channelRows,
    roleRows,
  } = model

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
