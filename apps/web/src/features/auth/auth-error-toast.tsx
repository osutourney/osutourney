"use client"

import { useEffect } from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useNotify } from "@/components/notify/toast"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

const AUTH_ERROR_KEYS: Record<string, string> = {
  osu_denied: "auth.errorOsuDenied",
  osu_rejected: "auth.errorOsuRejected",
  osu_invalid: "auth.errorOsuRejected",
  osu_state: "auth.errorOAuthState",
  osu_misconfigured: "auth.errorOsuMisconfigured",
  osu_in_use: "auth.errorOsuInUse",
  account_disabled: "auth.errorAccountDisabled",
  discord_denied: "auth.errorDiscordDenied",
  discord_rejected: "auth.errorDiscordRejected",
  discord_invalid: "auth.errorDiscordInvalid",
  discord_state: "auth.errorOAuthState",
  discord_misconfigured: "auth.errorDiscordMisconfigured",
  discord_in_use: "auth.errorDiscordInUse",
}

export function AuthErrorToast() {
  const searchParams = useSearchParams()
  const pathname = usePathname()
  const router = useRouter()
  const notify = useNotify()
  const { t } = useSiteI18n()

  useEffect(() => {
    const code = searchParams.get("authError")
    if (!code) return
    const key = AUTH_ERROR_KEYS[code] ?? "auth.errorOsuRejected"
    notify.error(t(key))
    const next = new URLSearchParams(searchParams.toString())
    next.delete("authError")
    const query = next.toString()
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false })
  }, [notify, pathname, router, searchParams, t])

  return null
}
