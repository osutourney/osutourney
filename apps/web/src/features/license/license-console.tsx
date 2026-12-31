"use client"

import { LICENSE_PACKS, type LicensePackId, type TournamentLicenseView } from "@osutourney/contracts/licensing"
import {
  Badge, Button, EmptyState, LoadingState, Panel, Stack, Stat, Text,
} from "@osutourney/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { StatusChip } from "@/components/status-chip"
import { DataTable } from "@/components/data-table"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { useNotify } from "@/components/notify/toast"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { listEditions } from "@/lib/dashboard-api"
import { formatDate } from "@/lib/format-date"
import { asPagedList } from "@/lib/paged-list"
import { buyEditionCredits, getTournamentLicense, licenseEdition, licenseQueryKey } from "./api"
import { formatUsd } from "./format-usd"
import { openPaddleCheckout } from "./paddle-checkout"
import "./license-console.css"
import "@/components/perk-list.css"

/** A tournament's licenses: free editions left, credits, buying more and licensing an edition. */
export function LicenseConsole({ tournamentId, lng }: { tournamentId: string; lng: string }) {
  const { t } = useSiteI18n(lng)
  const notify = useNotify()
  const feedback = useFeedback()
  const queryClient = useQueryClient()
  const purchased = useSearchParams().get("purchased")

  const license = useQuery({
    queryKey: licenseQueryKey(tournamentId),
    queryFn: () => getTournamentLicense(tournamentId),
    // Paddle confirms the payment to the API a few seconds after sending the buyer back.
    refetchInterval: (query) => (
      purchased != null && query.state.data && query.state.data.credits <= Number(purchased) ? 4_000 : false
    ),
  })
  const editions = useQuery({
    queryKey: ["dash-editions", tournamentId],
    queryFn: async () => asPagedList(await listEditions(tournamentId), 100).items,
  })

  const buy = useMutation({
    mutationFn: async (pack: LicensePackId) => {
      const { paddle } = await buyEditionCredits(tournamentId, {
        pack,
        successPath: `/${lng}/dashboard/${tournamentId}/license?purchased=${license.data?.credits ?? 0}`,
      })
      await openPaddleCheckout(paddle, lng)
    },
    onError: () => notify.error(t("license.payError")),
  })

  const upgrade = useMutation({
    mutationFn: licenseEdition,
    onSuccess: () => {
      notify.success(t("license.applied"))
      void queryClient.invalidateQueries({ queryKey: licenseQueryKey(tournamentId) })
    },
    onError: (error) => notify.error(error),
  })

  if (license.isLoading) return <LoadingState />
  if (!license.data) return <EmptyState title={t("license.loadError")} />
  const data = license.data
  const tierOf = new Map(data.editions.map((row) => [row.edition_id, row.tier]))

  async function apply(editionId: number, name: string) {
    const confirmed = await feedback.confirm({
      title: t("license.applyTitle"),
      description: t("license.applyBody", { name }),
    })
    if (confirmed) upgrade.mutate(editionId)
  }

  return (
    <Stack spacing="loose">
      <div className="license-console__stats">
        <Panel tight>
          <Stat label={t("license.freeUsed", { year: String(data.year) })} value={`${data.freeUsed} / ${data.freeLimit}`} />
        </Panel>
        <Panel tight>
          <Stat label={t("license.credits")} value={data.credits} />
        </Panel>
      </div>
      <Text muted>{t("license.freeNote", { count: String(data.freeLimit) })}</Text>

      {data.perks.length || data.discountPercent ? (
        <Panel>
          <Panel.Header><Text style={{ fontWeight: 600 }}>{t("license.perks")}</Text></Panel.Header>
          <Panel.Body>
            <Stack spacing="tight">
              {data.discountPercent ? (
                <Text>{t("license.discount", { percent: String(data.discountPercent) })}</Text>
              ) : null}
              <ul className="license-console__perks">
                {data.perks.map((perk) => (
                  <li key={perk.name}>
                    <Text style={{ fontWeight: 600 }}>{perk.name}</Text>
                    {perk.description ? <Text muted>{perk.description}</Text> : null}
                  </li>
                ))}
              </ul>
            </Stack>
          </Panel.Body>
        </Panel>
      ) : null}

      <Panel>
        <Panel.Header><Text style={{ fontWeight: 600 }}>{t("license.editions")}</Text></Panel.Header>
        <Panel.Body>
          {!editions.data?.length ? (
            <Text muted>{t("license.noEditions")}</Text>
          ) : (
            <ul className="license-console__editions">
              {editions.data.map((edition) => {
                const tier = tierOf.get(Number(edition.id))
                const name = String(edition.name ?? edition.id)
                return (
                  <li key={String(edition.id)} className="license-console__edition">
                    <Stack row spacing="tight">
                      <Text>{name}</Text>
                      <Badge variant={tier === "full" ? "default" : "secondary"}>
                        {t(`license.tier.${tier ?? "none"}`)}
                      </Badge>
                    </Stack>
                    {tier !== "full" && data.credits > 0 ? (
                      <Button size="sm" variant="outline" onClick={() => void apply(Number(edition.id), name)}>
                        {t("license.apply")}
                      </Button>
                    ) : null}
                  </li>
                )
              })}
            </ul>
          )}
        </Panel.Body>
      </Panel>

      <Panel>
        <Panel.Header><Text style={{ fontWeight: 600 }}>{t("license.buyTitle")}</Text></Panel.Header>
        <Panel.Body>
          <Stack spacing="loose">
            <Text muted>{t("license.buyBody")}</Text>
            <div className="license-console__packs">
              {LICENSE_PACKS.map((pack) => (
                <article key={pack.id} className="license-console__pack">
                  <Text>{t(`license.pack.${pack.id}`)}</Text>
                  <span className="license-console__price">{formatUsd(pack.cents, lng)}</span>
                  <Button
                    loading={buy.isPending && buy.variables === pack.id}
                    disabled={buy.isPending}
                    onClick={() => buy.mutate(pack.id)}
                  >
                    {t("license.buy")}
                  </Button>
                </article>
              ))}
            </div>
            <Text muted>
              <Link href={`/${lng}/pricing`}>{t("license.compare")}</Link>
            </Text>
          </Stack>
        </Panel.Body>
      </Panel>

      <Purchases rows={data.purchases} lng={lng} />
    </Stack>
  )
}

function Purchases({ rows, lng }: { rows: TournamentLicenseView["purchases"]; lng: string }) {
  const { t } = useSiteI18n(lng)
  if (!rows.length) return null
  return (
    <Panel>
      <Panel.Header><Text style={{ fontWeight: 600 }}>{t("license.purchases")}</Text></Panel.Header>
      <Panel.Body>
        <DataTable
          rows={rows}
          rowKey={(row) => String(row.id)}
          emptyTitle={t("license.purchases")}
          columns={[
            { key: "date", header: t("license.colDate"), cell: (row) => formatDate(row.createdAt, { locale: lng, style: "long" }) },
            { key: "editions", header: t("license.colEditions"), cell: (row) => row.editions ?? "—" },
            { key: "amount", header: t("license.colAmount"), cell: (row) => (row.amountCents == null ? "—" : formatUsd(row.amountCents, lng)) },
            { key: "status", header: t("license.colStatus"), cell: (row) => <StatusChip status={row.status} label={t(`license.status.${row.status}`)} /> },
          ]}
        />
      </Panel.Body>
    </Panel>
  )
}
