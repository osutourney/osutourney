"use client"

import type { MapRating, VoteSummary } from '@osutourney/contracts/community';
import type { SuggestionView } from '@osutourney/contracts/features';
import { Button, EntityAvatar, SlotChip, Stack, Text } from "@osutourney/ui"
import { IconCheck, IconStar, IconTrash } from "@tabler/icons-react"
import { useQuery } from "@tanstack/react-query"
import Link from "next/link"
import { IconAction } from "@/components/icon-action"
import { RatingSummary } from "@/features/community/stars"
import { VoteButtons } from "@/features/community/vote-buttons"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { lookupOsuBeatmap } from "@/features/mappool/api"
import { MapActions } from "@/features/mappool/map-actions"
import { Reviewers } from "@/features/mappool/reviewers"
import { formatDate } from "@/lib/format-date"
import { asRecord } from "@/lib/format-record"
import "./suggestion-card.css"

/** One proposed map over its cover; the card opens its sheet. */
export function SuggestionCard({
  suggestion,
  href,
  rating,
  votes,
  slotColors,
  busy,
  canModify,
  onVote,
  onSelect,
  onRemove,
}: {
  suggestion: SuggestionView
  href: string
  rating: MapRating
  votes: VoteSummary
  slotColors?: Record<string, string> | null
  busy: boolean
  canModify: boolean
  onVote: (value: -1 | 0 | 1) => void
  onSelect: () => void
  onRemove: () => void
}) {
  const { t, lng } = useSiteI18n()
  const meta = asRecord(suggestion.metadata) ?? {}
  // Proposals made before the cover was kept ask osu! for it.
  const lookup = useQuery({
    queryKey: ["osu-beatmap", suggestion.osuBeatmapId],
    queryFn: () => lookupOsuBeatmap(String(suggestion.osuBeatmapId)),
    enabled: !meta.coverUrl,
    staleTime: 60 * 60_000,
    retry: false,
  })
  const cover = String(meta.coverUrl ?? lookup.data?.coverUrl ?? "")
  const setId = String(meta.beatmapSetId ?? lookup.data?.beatmapSetId ?? "")
  const stars = suggestion.starRatingMods ?? suggestion.starRating

  return (
    <article className="suggestion-card">
      {cover ? <img src={cover} alt="" className="suggestion-card__cover" loading="lazy" /> : null}
      <Stack row wrap spacing="tight" style={{ alignItems: "center" }}>
        <SlotChip slot={suggestion.slot} colors={slotColors} />
        <Link href={href} className="suggestion-card__link">
          {suggestion.artist ? `${suggestion.artist} - ` : ""}
          {suggestion.title ?? suggestion.osuBeatmapId}
          {suggestion.difficulty ? ` [${suggestion.difficulty}]` : ""}
        </Link>
        {stars != null ? (
          <span className="suggestion-card__stars">
            <IconStar size={13} aria-hidden />
            {stars.toFixed(2)}
          </span>
        ) : null}
        {suggestion.mapper ? <Text muted>{suggestion.mapper}</Text> : null}
      </Stack>
      <Stack row wrap spacing="tight" style={{ alignItems: "center" }}>
        {suggestion.suggestedBy ? (
          <>
            <EntityAvatar
              size="sm"
              name={suggestion.suggestedBy.username ?? "?"}
              src={suggestion.suggestedBy.avatarUrl}
            />
            <Text muted>{suggestion.suggestedBy.username}</Text>
          </>
        ) : null}
        <Text muted>{formatDate(suggestion.createdAt, { locale: lng })}</Text>
        {meta.comment ? <Text>{String(meta.comment)}</Text> : null}
        {suggestion.note ? <Text muted>{suggestion.note}</Text> : null}
      </Stack>
      <div className="suggestion-card__actions">
        <VoteButtons votes={votes} disabled={busy} onVote={onVote} />
        <RatingSummary rating={rating} />
        <Reviewers reviewers={rating.reviewers} />
        <span className="suggestion-card__spacer" />
        <MapActions osuBeatmapId={suggestion.osuBeatmapId} slot={suggestion.slot} setId={setId} />
        {canModify ? (
          <>
            <Button size="sm" disabled={busy} onClick={onSelect}>
              <IconCheck size={14} aria-hidden />
              {t("dashboard:mappools.selectSuggestion")}
            </Button>
            <IconAction label={t("dashboard:common.delete")} disabled={busy} onClick={onRemove}>
              <IconTrash size={16} />
            </IconAction>
          </>
        ) : null}
      </div>
    </article>
  )
}
