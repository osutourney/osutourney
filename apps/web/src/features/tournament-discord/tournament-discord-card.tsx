"use client"

import { Badge, Button, EntityCard, FieldDescription } from "@osutourney/ui"
import { IconBrandDiscord, IconUsers } from "@tabler/icons-react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useNotify } from "@/components/notify/toast"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { patchTournament } from "@/lib/dashboard-api"
import { getBotInvite, getDiscordGuild, listDiscordChannels, searchDiscordGuilds } from "@/lib/discord-api"
import { useTournamentGuildId } from "@/hooks/use-tournament-guild"
import { asRecord, asRecordArray } from "@/lib/format-record"
import { DiscordGuildPicker, type DiscordGuildOption } from "./discord-guild-picker"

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
      return asRecordArray(Array.isArray(res) ? res : asRecord(res)?.items) as DiscordGuildOption[]
    },
    staleTime: 60_000,
  })
  const listed = guilds.data?.find((row) => row.id === guildId)
  // Linked by another admin: the server is not among the user's own, so ask for it.
  const linked = useQuery({
    queryKey: ["discord-guild", guildId],
    queryFn: () => getDiscordGuild(guildId),
    enabled: Boolean(guildId) && guilds.isFetched && !listed?.icon_url,
    staleTime: 60_000,
    retry: false,
  })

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

  const name = listed?.name ?? linked.data?.name ?? guildId
  const hash = linked.data?.icon
  const icon = listed?.icon_url
    ?? (hash ? `https://cdn.discordapp.com/icons/${guildId}/${hash}.${hash.startsWith("a_") ? "gif" : "png"}` : null)
  const members = linked.data?.approximate_member_count

  return (
    <EntityCard
      accent="violet"
      className="discord-server-card"
      media={guildId && icon ? <img src={icon} alt="" /> : <IconBrandDiscord aria-hidden />}
      kicker={t("dashboard:tournamentDiscord.title")}
      title={guildId ? name : t("dashboard:tournamentDiscord.none")}
      status={
        <Badge variant="outline" className={guildId ? "status-chip__success" : "status-chip__neutral"}>
          {t(guildId ? "dashboard:tournamentDiscord.linked" : "dashboard:tournamentDiscord.notLinked")}
        </Badge>
      }
      stats={
        guildId && members != null
          ? [{ label: t("dashboard:teams.members"), icon: <IconUsers aria-hidden />, value: String(members) }]
          : []
      }
      actions={
        guildId ? (
          <>
            <Button size="sm" variant="outline" loading={test.isPending} onClick={() => test.mutate()}>
              {t("dashboard:tournamentDiscord.test")}
            </Button>
            <Button size="sm" variant="ghost" loading={invite.isPending} onClick={() => invite.mutate()}>
              {t("dashboard:index.inviteBot")}
            </Button>
            <Button size="sm" variant="ghost" loading={link.isPending} onClick={() => link.mutate(null)}>
              {t("dashboard:tournamentDiscord.unlink")}
            </Button>
          </>
        ) : null
      }
    >
      <div className="discord-server-card__pick">
        <FieldDescription>{t("dashboard:tournamentDiscord.hint")}</FieldDescription>
        <DiscordGuildPicker
          lng={lng}
          guilds={guilds.data ?? []}
          value={guildId}
          loading={guilds.isLoading || link.isPending}
          onSelect={(value) => link.mutate(value)}
        />
      </div>
    </EntityCard>
  )
}
