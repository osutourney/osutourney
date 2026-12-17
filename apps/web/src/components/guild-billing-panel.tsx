"use client"

import {
  Button,
  EmptyState,
  LoadingState,
  Panel,
  Stack,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { useQuery } from "@tanstack/react-query"
import Link from "next/link"
import { DataTable, type DataColumn } from "@/components/data-table"
import { StatusChip } from "@/components/status-chip"
import {
  billingDateField,
  billingField,
  getGuildBilling,
  getGuildDonationHistory,
  type DonationHistoryRow,
} from "@/features/billing/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { formatDate } from "@/lib/format-date"
import { formatUsd } from "@/lib/plan-pricing"

/** Guild donation status with renew CTA. */
export function GuildBillingPanel({ guildId, lng }: { guildId: string; lng: string }) {
  const { t } = useSiteI18n(lng)

  const guild = useQuery({
    queryKey: ["guild-billing", guildId],
    queryFn: () => getGuildBilling(guildId),
    enabled: Boolean(guildId),
  })

  if (!guildId) {
    return <EmptyState title={t("billing.enterGuild")} description={t("billing.enterGuildHint")} />
  }
  if (guild.isLoading) return <LoadingState>{t("billing.loading")}</LoadingState>
  if (guild.isError) {
    return <EmptyState title={t("billing.loadError")} description={String(guild.error)} />
  }

  const donorActive = Boolean(guild.data?.donorActive ?? guild.data?.pro)
  const checkoutHref = `/${lng}/checkout`

  return (
    <Stack spacing="loose">
    <Panel variant="elevated">
      <Panel.Header>
        <Text style={{ fontWeight: 600 }}>{t("billing.entitlement")}</Text>
      </Panel.Header>
      <Panel.Body>
        <Stack spacing="loose">
          <Text muted>{t("billing.readOnlyNote")}</Text>
          <Text style={{ fontWeight: 600 }}>
            {donorActive ? t("billing.donorActive") : t("billing.donorInactive")}
          </Text>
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
            <dt>{t("billing.banchoCap")}</dt>
            <dd>{billingField(guild.data, ["banchoConcurrentLimit"])}</dd>
            <dt>{t("billing.provider")}</dt>
            <dd>{billingField(guild.data, ["provider", "processor"]) || "paddle"}</dd>
          </dl>
          <Toolbar>
            <Button size="sm" render={<Link href={checkoutHref} />}>
              {t("billing.renewCta")}
            </Button>
            <Button size="sm" variant="outline" render={<Link href={`/${lng}/pricing`} />}>
              {t("billing.pricing")}
            </Button>
            <Button size="sm" variant="outline" render={<Link href={`/${lng}/license`} />}>
              {t("billing.license")}
            </Button>
          </Toolbar>
          <Text muted>{t("billing.donationNote")}</Text>
        </Stack>
      </Panel.Body>
    </Panel>
    <DonationHistory guildId={guildId} lng={lng} />
    </Stack>
  )
}

function DonationHistory({ guildId, lng }: { guildId: string; lng: string }) {
  const { t } = useSiteI18n(lng)
  const history = useQuery({
    queryKey: ["guild-billing-history", guildId],
    queryFn: () => getGuildDonationHistory(guildId),
  })

  const columns: DataColumn<DonationHistoryRow>[] = [
    {
      key: "date",
      header: t("billing.history.colDate"),
      cell: (row) => formatDate(row.createdAt, { locale: lng, style: "long" }),
    },
    {
      key: "months",
      header: t("billing.history.colMonths"),
      cell: (row) => (row.months ? t("billing.history.months", { months: row.months }) : "—"),
    },
    {
      key: "amount",
      header: t("billing.history.colAmount"),
      cell: (row) => (row.amountCents == null ? "—" : formatUsd(row.amountCents / 100, lng)),
    },
    {
      key: "status",
      header: t("billing.history.colStatus"),
      cell: (row) => (
        <StatusChip
          kind="generic"
          status={row.status}
          label={t(`billing.history.status.${row.status}`)}
        />
      ),
    },
  ]

  return (
    <Panel variant="elevated">
      <Panel.Header>
        <Text style={{ fontWeight: 600 }}>{t("billing.history.title")}</Text>
      </Panel.Header>
      <Panel.Body>
        <DataTable
          columns={columns}
          rows={history.data ?? []}
          loading={history.isLoading}
          error={history.isError ? t("billing.loadError") : null}
          emptyTitle={t("billing.history.empty")}
          emptyDescription={t("billing.history.emptyHint")}
        />
      </Panel.Body>
    </Panel>
  )
}
