"use client"

import { Badge, Button, LoadingState, Panel, Text, Toolbar } from "@osutourney/ui"
import { EditionPageChrome } from "@/components/edition-page-chrome"
import { DiscordChannelsPanel } from "@/features/discord/discord-channels-panel"
import { DiscordRolesPanel } from "@/features/discord/discord-roles-panel"
import type { DiscordSetupPageModel } from "@/features/discord/use-discord-setup-page"
import { discordErrorCodes } from "@/lib/discord-setup-errors"
import "@/features/discord/discord-setup.css"

const named = (rows: unknown): Array<{ id: string; name: string }> =>
  (Array.isArray(rows) ? rows : []).map((row) => {
    const entry = row as Record<string, unknown>
    return { id: String(entry.id), name: String(entry.name ?? entry.id) }
  })

/** With whether each one is a forum, which only a forum entry can take. */
const channelRows = (rows: unknown) => {
  const forums = new Set((Array.isArray(rows) ? rows : [])
    .flatMap((row) => ((row as { type?: number }).type === 15 ? [String((row as { id: unknown }).id)] : [])))
  return named(rows).map((row) => ({ ...row, forum: forums.has(row.id) }))
}

export function DiscordSetupView({ model }: { model: DiscordSetupPageModel }) {
  const { t, guildMissing, describe, draft, setDraft, setup, categories, channels, roles, namesValid, save, apply } = model
  const status = draft?.status ?? "draft"

  return (
    <EditionPageChrome
      title={t("dashboard:discord.title")}
      crumb={t("dashboard:discord.title")}
      description={t("dashboard:discord.description")}
      actions={
        <Toolbar>
          <Button variant="outline" disabled={!draft || !namesValid} loading={save.isPending} onClick={() => save.mutate()}>
            {t("dashboard:common.save")}
          </Button>
          <Button disabled={!draft || !namesValid || guildMissing} loading={apply.isPending} onClick={() => apply.mutate()}>
            {t("dashboard:discordSetup.applyToDiscord")}
          </Button>
        </Toolbar>
      }
    >
      {setup.isLoading || !draft ? (
        <LoadingState />
      ) : (
        <div className="discord-setup">
          <Panel variant="glass" tight>
            <div className="discord-setup__group">
              <div className="discord-setup__group-head">
                <Text>{t("dashboard:discordSetup.automation")}</Text>
                <Badge variant={status === "needs_permissions" ? "destructive" : "secondary"}>
                  {t(`dashboard:discordSetup.status.${status}`)}
                </Badge>
              </div>
              {draft.lastError ? (
                <>
                  <Text>{t("dashboard:discordSetup.permissionsHelp")}</Text>
                  {discordErrorCodes(draft.lastError).map((code) => (
                    <Text key={code} muted>{describe(code)}</Text>
                  ))}
                </>
              ) : null}
              {guildMissing ? <Text>{t("dashboard:discordSetup.noServer")}</Text> : null}
              {namesValid ? null : <Text muted>{t("dashboard:discordSetup.fillNames")}</Text>}
            </div>
          </Panel>
          <DiscordRolesPanel value={draft} onChange={setDraft} liveRoles={named(roles.data)} />
          <DiscordChannelsPanel
            value={draft}
            onChange={setDraft}
            liveChannels={channelRows(channels.data)}
            liveCategories={named(categories.data)}
          />
        </div>
      )}
    </EditionPageChrome>
  )
}
