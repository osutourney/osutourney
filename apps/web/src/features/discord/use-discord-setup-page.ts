"use client"

import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useParams } from "next/navigation"
import { useEffect, useState } from "react"
import { getGuildBilling } from "@/features/billing/api"
import {
  applyDiscordSetup,
  getDiscordSetup,
  listStaff,
  patchDiscordSetup,
} from "@/lib/dashboard-api"
import { listDiscordCategories, listDiscordChannels, listDiscordRoles } from "@/features/discord/api"
import { useNotify } from "@/components/notify/toast"
import {
  discordSetupRolesValid,
  normalizeDiscordSetup,
  payloadFromDraft,
  type EditionDiscordSetup,
} from "@/lib/discord-setup"

export function useDiscordSetupPage() {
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

  return {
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
  }
}

export type DiscordSetupPageModel = ReturnType<typeof useDiscordSetupPage>
