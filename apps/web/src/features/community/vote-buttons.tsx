"use client"

import type { VoteSummary } from '@osutourney/contracts/community';
import { Button, Stack, Text } from "@osutourney/ui"
import { IconThumbDown, IconThumbUp } from "@tabler/icons-react"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

/** Up / down with the total and the share in favour; pressing the active one takes the vote back. */
export function VoteButtons({
  votes,
  onVote,
  disabled,
  compact,
}: {
  /** Says nothing while there are no votes. */
  compact?: boolean
  votes: VoteSummary
  onVote: (value: -1 | 0 | 1) => void
  disabled?: boolean
}) {
  const { t } = useSiteI18n()
  return (
    <Stack row spacing="tight" style={{ alignItems: "center" }}>
      <Button
        size="sm"
        variant={votes.mine === 1 ? "default" : "outline"}
        aria-pressed={votes.mine === 1}
        aria-label={t("common:community.voteUp")}
        disabled={disabled}
        onClick={() => onVote(votes.mine === 1 ? 0 : 1)}
      >
        <IconThumbUp size={14} /> {votes.up}
      </Button>
      <Button
        size="sm"
        variant={votes.mine === -1 ? "default" : "outline"}
        aria-pressed={votes.mine === -1}
        aria-label={t("common:community.voteDown")}
        disabled={disabled}
        onClick={() => onVote(votes.mine === -1 ? 0 : -1)}
      >
        <IconThumbDown size={14} /> {votes.down}
      </Button>
      {compact && votes.approval == null ? null : (
        <Text as="span" muted>
          {votes.approval == null
            ? t("common:community.noVotes")
            : t("common:community.approval", { approval: votes.approval, total: votes.total })}
        </Text>
      )}
    </Stack>
  )
}
