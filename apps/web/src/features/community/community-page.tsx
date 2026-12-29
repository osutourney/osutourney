"use client"

import type { CommunitySubject, Rating } from "@osutourney/contracts"
import { Button, EmptyState, LoadingState, Panel, Segmented, Stack, Text } from "@osutourney/ui"
import { useQuery } from "@tanstack/react-query"
import { useSearchParams } from "next/navigation"
import { useState } from "react"
import { useAuth } from "@/features/auth/auth-provider"
import { getCommunityOverview } from "@/features/community/api"
import { Thread } from "@/features/community/thread-dialog"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

type Tab = "wall" | "editions" | "mappools"

const stars = (rating: Rating) => (rating.average == null ? "" : ` ★ ${rating.average.toFixed(1)}`)

/** Public feedback of a tournament: its wall, edition reviews and mappool reviews. */
export function CommunityPage({ tournamentId }: { tournamentId: string }) {
  const { t } = useSiteI18n()
  const { user, login } = useAuth()
  const linkedEdition = useSearchParams().get("edition")
  const overview = useQuery({
    queryKey: ["community-overview", tournamentId],
    queryFn: () => getCommunityOverview(tournamentId),
  })
  const [tab, setTab] = useState<Tab>(linkedEdition ? "editions" : "wall")
  const [edition, setEdition] = useState(linkedEdition ?? "")
  const [pool, setPool] = useState("")

  if (overview.isLoading) return <LoadingState />
  if (!overview.data) return <EmptyState title={t("common:community.unavailable")} />

  const { rating, editions, mappools } = overview.data
  const editionId = editions.some((row) => String(row.id) === edition) ? edition : String(editions[0]?.id ?? "")
  const poolId = pool || String(mappools[0]?.id ?? "")
  const subject: CommunitySubject | null = tab === "wall"
    ? { type: "tournament_wall", key: tournamentId }
    : tab === "editions"
      ? editionId ? { type: "edition_review", key: editionId } : null
      : poolId ? { type: "mappool_review", key: poolId } : null

  return (
    <Panel>
      <Panel.Header>
        <Stack row wrap style={{ alignItems: "center" }}>
          <Text style={{ fontWeight: 600 }}>{t("common:community.title")}</Text>
          {rating.average != null ? (
            <Text muted>
              {t("common:community.tournamentRating", { rating: rating.average.toFixed(2), count: rating.count })}
            </Text>
          ) : null}
        </Stack>
      </Panel.Header>
      <Panel.Body>
        <Stack spacing="loose">
          <Segmented
            aria-label={t("common:community.title")}
            value={tab}
            onValueChange={setTab}
            options={[
              { value: "wall", label: t("common:community.wall") },
              { value: "editions", label: t("common:community.editionReviews") },
              { value: "mappools", label: t("common:community.mappoolReviews") },
            ]}
          />
          {tab === "editions" && editions.length ? (
            <Segmented
              aria-label={t("common:community.editionReviews")}
              value={editionId}
              onValueChange={setEdition}
              options={editions.map((row) => ({ value: String(row.id), label: `${row.name}${stars(row.rating)}` }))}
            />
          ) : null}
          {tab === "mappools" && mappools.length ? (
            <Segmented
              aria-label={t("common:community.mappoolReviews")}
              value={poolId}
              onValueChange={setPool}
              options={mappools.map((row) => ({ value: String(row.id), label: `${row.name}${stars(row.rating)}` }))}
            />
          ) : null}
          {!user ? (
            <div>
              <Button variant="outline" onClick={() => login()}>
                {t("common:community.signIn")}
              </Button>
            </div>
          ) : null}
          {subject ? (
            <Thread key={`${subject.type}:${subject.key}`} subject={subject} />
          ) : (
            <EmptyState title={t("common:community.nothingYet")} />
          )}
        </Stack>
      </Panel.Body>
    </Panel>
  )
}
