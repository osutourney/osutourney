"use client"

import {
  Button,
  EmptyState,
  Input,
  LoadingState,
  PageHeader,
  Panel,
  Stack,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { useQuery } from "@tanstack/react-query"
import Link from "next/link"
import { useParams, useSearchParams } from "next/navigation"
import { Suspense, useEffect, useState } from "react"
import { FormField } from "@/components/form-field"
import { RequireAuth } from "@/features/auth/require-auth"
import { billingDateField, billingField, getGuildBilling } from "@/features/billing/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

function BillingInner() {
  const { lng } = useParams<{ lng: string }>()
  const { t } = useSiteI18n(lng)
  const searchParams = useSearchParams()
  const donated = searchParams.get("donated") === "1"
  const [guildId, setGuildId] = useState(searchParams.get("guild") ?? "")

  useEffect(() => {
    const fromQuery = searchParams.get("guild")
    if (fromQuery) setGuildId(fromQuery)
  }, [searchParams])

  const guild = useQuery({
    queryKey: ["guild-billing", guildId.trim()],
    queryFn: () => getGuildBilling(guildId.trim()),
    enabled: Boolean(guildId.trim()),
    // Paddle confirms the payment to the API a few seconds after sending the donor back.
    refetchInterval: (query) => (donated && !query.state.data?.donorActive ? 4_000 : false),
  })

  const trimmed = guildId.trim()

  return (
    <Stack spacing="loose">
      <PageHeader
        title={t("billing.title")}
        description={t("billing.description")}
        actions={
          <Toolbar>
            <Text muted>{t("billing.donationNote")}</Text>
          </Toolbar>
        }
      />

      <Panel>
        <Panel.Body>
          <Stack spacing="loose">
            <FormField label={t("billing.guildId")} description={t("billing.guildHint")}>
              <Input
                value={guildId}
                onChange={(e) => setGuildId(e.target.value)}
                placeholder={t("billing.guildPlaceholder")}
              />
            </FormField>
            <Toolbar>
              <Button size="sm" variant="outline" render={<Link href={`/${lng}/pricing`} />}>
                {t("billing.pricing")}
              </Button>
              <Button size="sm" variant="ghost" render={<Link href={`/${lng}/license`} />}>
                {t("billing.license")}
              </Button>
            </Toolbar>
          </Stack>
        </Panel.Body>
      </Panel>

      {!trimmed ? (
        <EmptyState title={t("billing.enterGuild")} description={t("billing.enterGuildHint")} />
      ) : guild.isLoading ? (
        <LoadingState>{t("billing.loading")}</LoadingState>
      ) : guild.isError ? (
        <EmptyState title={t("billing.loadError")} description={String(guild.error)} />
      ) : (
        <Panel variant="elevated">
          <Panel.Header>
            <Text style={{ fontWeight: 600 }}>{t("billing.entitlement")}</Text>
          </Panel.Header>
          <Panel.Body>
            <Stack spacing="loose">
              {donated ? (
                <Text>{t(guild.data?.donorActive ? "billing.donationReady" : "billing.donationPending")}</Text>
              ) : null}
              <dl className="billing-kv">
                <dt>{t("billing.plan")}</dt>
                <dd>{billingField(guild.data, ["planCode", "plan", "tier"])}</dd>
                <dt>{t("billing.status")}</dt>
                <dd>
                  {billingField(guild.data, ["status", "entitlementStatus", "subscriptionStatus"])}
                </dd>
                <dt>{t("billing.expires")}</dt>
                <dd>
                  {billingDateField(
                    guild.data,
                    ["expiresAt", "currentPeriodEnd", "proUntil", "entitledUntil"],
                    lng,
                  )}
                </dd>
                <dt>{t("billing.provider")}</dt>
                <dd>{billingField(guild.data, ["provider", "processor"]) || "—"}</dd>
              </dl>
              <Text muted>{t("billing.readOnlyNote")}</Text>
            </Stack>
          </Panel.Body>
        </Panel>
      )}
    </Stack>
  )
}

export default function BillingPage() {
  return (
    <RequireAuth>
      <Suspense fallback={<BillingSuspenseFallback />}>
        <BillingInner />
      </Suspense>
    </RequireAuth>
  )
}

function BillingSuspenseFallback() {
  const { t } = useSiteI18n()
  return <LoadingState>{t("billing.loadingPage")}</LoadingState>
}
