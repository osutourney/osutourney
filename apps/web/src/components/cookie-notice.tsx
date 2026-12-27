"use client"

import { Button, Stack, Text } from "@osutourney/ui"
import Link from "next/link"
import { useEffect, useState } from "react"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

const STORAGE_KEY = "ot_cookie_notice_v1"

export function CookieNotice({ lng }: { lng: string }) {
  const { t } = useSiteI18n(lng)
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    try {
      if (window.localStorage.getItem(STORAGE_KEY) === "1") return
      setVisible(true)
    } catch {
      setVisible(true)
    }
  }, [])

  if (!visible) return null

  return (
    <div className="cookie-notice" role="dialog" aria-live="polite">
      <Stack spacing="tight">
        <Text>{t("cookie.body")}</Text>
        <Stack row wrap spacing="tight">
          <Button
            size="sm"
            onClick={() => {
              try {
                window.localStorage.setItem(STORAGE_KEY, "1")
              } catch {
                /* ignore */
              }
              setVisible(false)
            }}
          >
            {t("cookie.accept")}
          </Button>
          <Button size="sm" variant="outline" render={<Link prefetch={false} href={`/${lng}/cookies`} />}>
            {t("cookie.link")}
          </Button>
        </Stack>
      </Stack>
    </div>
  )
}
