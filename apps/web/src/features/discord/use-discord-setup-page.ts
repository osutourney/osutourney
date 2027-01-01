"use client"

import { useTournamentGuild } from "@/hooks/use-tournament-guild"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useParams } from "next/navigation"
import { useEffect, useState } from "react"
import {
  applyDiscordSetup,
  getDiscordSetup,
  patchDiscordSetup,
} from "@/lib/dashboard-api"
import { listDiscordCategories, listDiscordChannels, listDiscordRoles } from "@/lib/discord-api"
import { useNotify } from "@/components/notify/toast"
import {
  discordSetupNamesValid,
  discordSetupPayload,
  normalizeDiscordSetup,
  type EditionDiscordSetup,
} from "@/lib/discord-setup"
import { describeDiscordError, discordErrorCodes } from "@/lib/discord-setup-errors"

export function useDiscordSetupPage() {
  const { t } = useSiteI18n()
  const { edition_id, tournament_id } = useParams<{ edition_id: string; tournament_id: string }>()
  const { guildId: guild_id, missing: guildMissing } = useTournamentGuild(tournament_id)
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
    enabled: Boolean(guild_id),
  })
  const channels = useQuery({
    queryKey: ["discord-channels", guild_id, "forums"],
    queryFn: () => listDiscordChannels(guild_id, "", { forums: true }),
    enabled: Boolean(guild_id),
  })
  const roles = useQuery({
    queryKey: ["discord-roles", guild_id],
    queryFn: () => listDiscordRoles(guild_id),
    enabled: Boolean(guild_id),
  })
  useEffect(() => {
    if (setup.data) setDraft(normalizeDiscordSetup(setup.data))
  }, [setup.data])

  useEffect(() => {
    if (setup.isError) notify.error(setup.error)
  }, [setup.isError, setup.error, notify])

  const namesValid = Boolean(draft && discordSetupNamesValid(draft))

  const describe = (code: string) => describeDiscordError(code, draft, t)
  const notifyError = (error: unknown) => {
    const codes = discordErrorCodes(error)
    notify.error(codes.length ? codes.slice(0, 3).map(describe).join(" · ") : error)
  }

  const save = useMutation({
    mutationFn: () => patchDiscordSetup(edition_id, discordSetupPayload(draft ?? {})),
    onSuccess: () => {
      notify.success(t("dashboard:discord.setupSaved"))
      void qc.invalidateQueries({ queryKey: ["discord-setup", edition_id] })
    },
    onError: notifyError,
  })
  const apply = useMutation({
    mutationFn: async () => {
      await patchDiscordSetup(edition_id, discordSetupPayload(draft ?? {}))
      return applyDiscordSetup(edition_id)
    },
    onSuccess: () => {
      notify.success(t("dashboard:discord.setupApplied"))
      void qc.invalidateQueries({ queryKey: ["discord-setup", edition_id] })
    },
    onError: (e) => {
      notifyError(e)
      void qc.invalidateQueries({ queryKey: ["discord-setup", edition_id] })
    },
  })

  return { t, guild_id, guildMissing, describe, draft, setDraft, setup, categories, channels, roles, namesValid, save, apply }
}

export type DiscordSetupPageModel = ReturnType<typeof useDiscordSetupPage>
