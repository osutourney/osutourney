"use client"

import type { Reviewer } from '@osutourney/contracts/community';
import { Stack, Text } from "@osutourney/ui"

/** Who rated a map and with how many stars. */
export function Reviewers({ reviewers }: { reviewers: readonly Reviewer[] }) {
  if (!reviewers.length) return null
  return (
    <Stack row wrap spacing="tight">
      {reviewers.map((reviewer) => (
        <Text as="span" muted key={reviewer.userId}>
          {reviewer.username} {reviewer.stars}★
        </Text>
      ))}
    </Stack>
  )
}
