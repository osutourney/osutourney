"use client"

import {
  Button,
  EmptyState,
  LoadingState,
  Panel,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Stack,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { useAuth } from "@/features/auth/auth-provider"
import { useMutation, useQuery } from "@tanstack/react-query"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { useEffect, useMemo, useState } from "react"
import { FormField } from "@/components/form-field"
import { useNotify } from "@/components/notify/toast"
import { checkoutUrlFrom, subscribeBilling } from "@/features/billing/api"
import { searchDiscordGuilds } from "@/features/discord/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { DONATION_MONTHLY_USD, formatUsd } from "@/lib/plan-pricing"
import "@/components/shells/site-billing-pricing.css"

type GuildRow = { id?: string | number; name?: string; [key: string]: unknown }

function guildLabel(row: GuildRow): string {
  return String(row.name ?? row.id ?? "Server")
}

export function CheckoutClient({ lng }: { lng: string }) {
  const { t } = useSiteI18n(lng)
  const notify = useNotify()
  const { user, loading: authLoading, login } = useAuth()
  const search = useSearchParams()
  const [guildId, setGuildId] = useState<string>("")

  const guildsQuery = useQuery({
    queryKey: ["discord-guilds-checkout"],
    queryFn: async () => {
      const res = await searchDiscordGuilds({})
      const items = Array.isArray(res)
        ? res
        : ((res as { items?: unknown[] }).items ?? [])
      return items as GuildRow[]
    },
    staleTime: 60_000,
    enabled: Boolean(user),
  })

  const options = useMemo(
    () =>
      (guildsQuery.data ?? [])
        .map((row) => ({
          value: String(row.id ?? ""),
          label: guildLabel(row),
        }))
        .filter((row) => row.value),
    [guildsQuery.data],
  )

  useEffect(() => {
    const fromQuery = search.get("guild")?.trim()
    if (!fromQuery || guildId) return
    if (options.some((option) => option.value === fromQuery)) setGuildId(fromQuery)
    else if (options.length === 0) setGuildId(fromQuery)
  }, [search, options, guildId])

  const donate = useMutation({
    mutationFn: async () => {
      if (!guildId) throw new Error(t("checkout.pickGuild"))
      return subscribeBilling({
        guild_id: guildId,
        months: 1,
        planCode: "donor",
        successPath: `/${lng}/billing?guild=${encodeURIComponent(guildId)}&donated=1`,
        cancelPath: `/${lng}/pricing?canceled=1`,
      })
    },
    onSuccess: (res) => {
      const url = checkoutUrlFrom(res)
      if (!url) {
        notify.error(t("checkout.error"))
        return
      }
      window.location.assign(url)
    },
    onError: (error) => notify.error(error instanceof Error && error.message ? error.message : t("checkout.error")),
  })

  if (authLoading || guildsQuery.isLoading) return <LoadingState>{t("billing.loading")}</LoadingState>

  return (
    <Panel variant="elevated" className="site-billing-pricing__checkout-panel">
      <Panel.Header>
        <Text style={{ fontWeight: 600 }}>{t("checkout.title")}</Text>
      </Panel.Header>
      <Panel.Body>
        <Stack spacing="loose">
          <Text muted>{t("checkout.description")}</Text>
          <Text className="site-billing-pricing__p-strong">
            {formatUsd(DONATION_MONTHLY_USD, lng)}
          </Text>
          <Text muted>{t("pricing.duration")}</Text>

          {!user ? (
            <EmptyState title={t("checkout.loginRequired")}>
              <Button onClick={() => login(window.location.href)}>{t("auth.login")}</Button>
            </EmptyState>
          ) : !options.length ? (
            <EmptyState title={t("checkout.noGuilds")} />
          ) : (
            <FormField label={t("checkout.pickGuild")} description={t("checkout.pickGuildHint")}>
              <Select value={guildId || undefined} onValueChange={(value) => setGuildId(value ?? "")}>
                <SelectTrigger>
                  <SelectValue placeholder={t("checkout.pickGuild")} />
                </SelectTrigger>
                <SelectContent>
                  {options.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
          )}

          <Toolbar>
            <Button
              disabled={!guildId || !options.length}
              loading={donate.isPending}
              onClick={() => donate.mutate()}
            >
              {donate.isPending ? t("checkout.donating") : t("checkout.donateCta")}
            </Button>
            <Button variant="outline" render={<Link href={`/${lng}/pricing`} />}>
              {t("checkout.backToPricing")}
            </Button>
          </Toolbar>
        </Stack>
      </Panel.Body>
    </Panel>
  )
}
