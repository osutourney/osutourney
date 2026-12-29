"use client"

import type { CommunityOverview } from '@osutourney/contracts/community';
import { Panel, Stack, Tabs, TabsContent, TabsList, TabsTrigger, Text } from "@osutourney/ui"
import { IconMessages, IconStar, IconStarFilled } from "@tabler/icons-react"
import { useQuery } from "@tanstack/react-query"
import { useEffect, useRef, useState, type ReactNode } from "react"
import { getCommunityOverview } from "@/features/community/api"
import { RatingSummary } from "@/features/community/stars"
import { Thread } from "@/features/community/thread"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import "./thread.css"

/** Editions that are being played or are over take reviews. */
const PLAYED = new Set(["active", "completed", "archived"])

/** `null` while loading and where the public gives no feedback. */
function useOverview(tournamentId: string): CommunityOverview | null {
  const overview = useQuery({
    queryKey: ["community-overview", tournamentId],
    queryFn: () => getCommunityOverview(tournamentId),
    retry: false,
  })
  return overview.data ?? null
}

function FeedbackPanel({ id, icon, title, aside, children }: {
  id?: string
  icon: ReactNode
  title: string
  aside?: ReactNode
  children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  // The panel appears after its data: a link to it (the survey DM) scrolls once it does.
  useEffect(() => {
    if (id && window.location.hash === `#${id}`) ref.current?.scrollIntoView()
  }, [id])
  return (
    <div id={id} ref={ref} className="feedback-section">
      <Panel>
        <Panel.Header>
          <Stack row wrap spacing="tight" style={{ alignItems: "center" }}>
            {icon}
            <Text style={{ fontWeight: 600 }}>{title}</Text>
            {aside}
          </Stack>
        </Panel.Header>
        <Panel.Body>{children}</Panel.Body>
      </Panel>
    </div>
  )
}

/** Home of an edition: what people say about it. */
export function EditionReviews({ tournamentId, editionId }: { tournamentId: string; editionId: string }) {
  const { t } = useSiteI18n()
  const edition = useOverview(tournamentId)?.editions.find((row) => String(row.id) === editionId)
  if (!edition || !PLAYED.has(edition.status)) return null
  return (
    <FeedbackPanel id="reviews" icon={<IconStar size={18} aria-hidden />} title={t("common:community.reviews")}>
      <Thread subject={{ type: "edition_review", key: editionId }} />
    </FeedbackPanel>
  )
}

/** Home of a tournament: the rating of its editions, the reviews of each and the wall. */
export function TournamentFeedback({ tournamentId }: { tournamentId: string }) {
  const { t } = useSiteI18n()
  const overview = useOverview(tournamentId)
  const [chosen, setChosen] = useState("")
  if (!overview) return null
  const played = overview.editions.filter((row) => PLAYED.has(row.status))
  const current = played.some((row) => String(row.id) === chosen) ? chosen : String(played[0]?.id ?? "")

  return (
    <>
      {played.length ? (
        <FeedbackPanel id="reviews" icon={<IconStar size={18} aria-hidden />} title={t("common:community.reviews")}>
          <Stack spacing="loose">
            <RatingSummary rating={overview.rating} empty={t("common:community.noReviews")} large />
            <Tabs value={current} onValueChange={(value) => setChosen(String(value))}>
              <TabsList className="edition-chips">
                {played.map((row) => (
                  <TabsTrigger key={row.id} value={String(row.id)} className="edition-chips__chip">
                    {row.name}
                    {row.rating.average != null ? (
                      <span className="stars">
                        <IconStarFilled size={12} aria-hidden />
                        {row.rating.average.toFixed(1)}
                      </span>
                    ) : null}
                  </TabsTrigger>
                ))}
              </TabsList>
              {played.map((row) => (
                <TabsContent key={row.id} value={String(row.id)}>
                  <Thread subject={{ type: "edition_review", key: String(row.id) }} />
                </TabsContent>
              ))}
            </Tabs>
          </Stack>
        </FeedbackPanel>
      ) : null}
      <FeedbackPanel icon={<IconMessages size={18} aria-hidden />} title={t("common:community.wall")}>
        <Thread subject={{ type: "tournament_wall", key: tournamentId }} />
      </FeedbackPanel>
    </>
  )
}

/** Public page of a pool: its reviews. */
export function MappoolReviews({ tournamentId, mappoolId }: { tournamentId: string; mappoolId: string }) {
  const { t } = useSiteI18n()
  const pool = useOverview(tournamentId)?.mappools.find((row) => String(row.id) === mappoolId)
  if (!pool) return null
  return (
    <FeedbackPanel id="reviews" icon={<IconStar size={18} aria-hidden />} title={t("common:community.mappoolReviews")}>
      <Thread subject={{ type: "mappool_review", key: mappoolId }} />
    </FeedbackPanel>
  )
}
