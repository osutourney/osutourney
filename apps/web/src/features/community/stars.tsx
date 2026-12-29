"use client"

import type { Rating } from '@osutourney/contracts/community';
import { IconButton, Stack, Text } from "@osutourney/ui"
import { IconStar, IconStarFilled } from "@tabler/icons-react"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import "./thread.css"

const STEPS = [1, 2, 3, 4, 5]

/** The stars someone gave. */
export function Stars({ value, size = 14 }: { value: number; size?: number }) {
  const { t } = useSiteI18n()
  return (
    <span className="stars" role="img" aria-label={t("common:community.stars", { count: value })}>
      {STEPS.map((step) =>
        step <= Math.round(value)
          ? <IconStarFilled key={step} size={size} aria-hidden />
          : <IconStar key={step} size={size} aria-hidden />)}
    </span>
  )
}

/** Average and number of reviews; `empty` says what to show while there are none. */
export function RatingSummary({ rating, empty, large }: { rating: Rating; empty?: string; large?: boolean }) {
  const { t } = useSiteI18n()
  if (rating.average == null) return empty ? <Text muted>{empty}</Text> : null
  return (
    <Stack row spacing="tight" className={large ? "rating rating--large" : "rating"}>
      <Stars value={rating.average} size={large ? 20 : 14} />
      <strong>{rating.average.toFixed(1)}</strong>
      <Text as="span" muted>{t("common:community.reviewCount", { count: rating.count })}</Text>
    </Stack>
  )
}

/** Picks the stars of a review; pressing the chosen one takes them back. */
export function StarPicker({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  const { t } = useSiteI18n()
  return (
    <Stack row spacing="tight" className="stars">
      {STEPS.map((step) => (
        <IconButton
          key={step}
          size="icon-sm"
          variant="ghost"
          aria-pressed={value === step}
          aria-label={t("common:community.stars", { count: step })}
          onClick={() => onChange(value === step ? 0 : step)}
        >
          {step <= value ? <IconStarFilled size={18} aria-hidden /> : <IconStar size={18} aria-hidden />}
        </IconButton>
      ))}
    </Stack>
  )
}
