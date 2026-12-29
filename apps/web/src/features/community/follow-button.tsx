"use client"

import type { FollowTarget } from '@osutourney/contracts/community';
import { Button } from "@osutourney/ui"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { IconBell, IconBellFilled } from "@tabler/icons-react"
import { useState } from "react"
import { useNotify } from "@/components/notify/toast"
import { useAuth } from "@/features/auth/auth-provider"
import { follow, listFollows, unfollow } from "@/features/community/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

/** Follow a team or a player, or be reminded of a match. News arrives by Discord DM. */
export function FollowButton({ type, id }: FollowTarget) {
  const { t } = useSiteI18n()
  const { user, login } = useAuth()
  const notify = useNotify()
  const qc = useQueryClient()
  const follows = useQuery({ queryKey: ["follows"], queryFn: listFollows, enabled: Boolean(user) })
  const [busy, setBusy] = useState(false)
  const active = (follows.data ?? []).some((row) => row.type === type && Number(row.id) === id)
  const idle = type === "match" ? "common:community.remindMe" : "common:community.follow"
  const done = type === "match" ? "common:community.reminding" : "common:community.following"

  async function toggle() {
    if (!user) return login()
    setBusy(true)
    try {
      await (active ? unfollow : follow)({ type, id })
      if (!active) notify.success(t("common:community.followHint"))
      await qc.invalidateQueries({ queryKey: ["follows"] })
    } catch (error) {
      notify.error(error)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Button
      size="sm"
      variant={active ? "default" : "outline"}
      aria-pressed={active}
      disabled={busy}
      onClick={() => void toggle()}
    >
      {active ? <IconBellFilled size={14} /> : <IconBell size={14} />}
      {t(active ? done : idle)}
    </Button>
  )
}
