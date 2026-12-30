"use client"

import { Button, FieldDescription, Panel, Stack, Text, Toolbar } from "@osutourney/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { EntitySelect } from "@/components/entity-select"
import { useNotify } from "@/components/notify/toast"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { patchTournament } from "@/lib/dashboard-api"
import { getBotInvite, listDiscordChannels, searchDiscordGuilds } from "@/lib/discord-api"
import { useTournamentGuildId } from "@/hooks/use-tournament-guild"
import { asRecord, asRecordArray } from "@/lib/format-record"

/** Links the tournament to the Discord server where its bot works. Free, and can be done later. */
export function TournamentDiscordCard({ lng, tournamentId }: { lng: string; tournamentId: string }) {
  const { t } = useSiteI18n(lng)
  const notify = useNotify()
  const qc = useQueryClient()
  const guildId = useTournamentGuildId(tournamentId)

  const guilds = useQuery({
    queryKey: ["discord-guilds-directory"],
    queryFn: async () => {
      const res = await searchDiscordGuilds({})
      return asRecordArray(Array.isArray(res) ? res : asRecord(res)?.items)
    },
    staleTime: 60_000,
  })
  const options = (guilds.data ?? []).map((guild) => ({
    value: String(guild.id ?? ""),
    label: String(guild.name ?? guild.id ?? ""),
  }))

  const link = useMutation({
    mutationFn: (main_guild_id: string | null) => patchTournament(tournamentId, { main_guild_id }),
    onSuccess: () => {
      notify.success(t("dashboard:tournamentDiscord.saved"))
      void qc.invalidateQueries({ queryKey: ["tournament-guild", tournamentId] })
    },
    onError: (error) => notify.error(error),
  })
  // Listing the channels only works when the bot is in the server and can see it.
  const test = useMutation({
    mutationFn: () => listDiscordChannels(guildId),
    onSuccess: () => notify.success(t("dashboard:tournamentDiscord.testOk")),
    onError: () => notify.error(t("dashboard:tournamentDiscord.testFailed")),
  })
  const invite = useMutation({
    mutationFn: () => getBotInvite(guildId, window.location.href),
    onSuccess: (result) => {
      const url = asRecord(result)?.url
      if (typeof url === "string") window.open(url, "_blank", "noopener,noreferrer")
    },
    onError: (error) => notify.error(error),
  })

  return (
    <Panel variant="muted" tight>
      <Panel.Header>
        <Text style={{ fontWeight: 600 }}>{t("dashboard:tournamentDiscord.title")}</Text>
      </Panel.Header>
      <Panel.Body>
        <Stack spacing="tight">
          <FieldDescription>{t("dashboard:tournamentDiscord.hint")}</FieldDescription>
          <EntitySelect
            aria-label={t("dashboard:tournamentDiscord.title")}
            placeholder={t("dashboard:tournamentDiscord.none")}
            value={guildId || null}
            options={options}
            disabled={guilds.isLoading || link.isPending}
            onValueChange={(value) => link.mutate(value)}
          />
          {guildId ? (
            <Toolbar>
              <Button size="sm" variant="outline" loading={test.isPending} onClick={() => test.mutate()}>
                {t("dashboard:tournamentDiscord.test")}
              </Button>
              <Button size="sm" variant="ghost" loading={invite.isPending} onClick={() => invite.mutate()}>
                {t("dashboard:index.inviteBot")}
              </Button>
              <Button size="sm" variant="ghost" loading={link.isPending} onClick={() => link.mutate(null)}>
                {t("dashboard:tournamentDiscord.unlink")}
              </Button>
            </Toolbar>
          ) : null}
        </Stack>
      </Panel.Body>
    </Panel>
  )
}
