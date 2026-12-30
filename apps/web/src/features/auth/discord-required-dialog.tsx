"use client"

import { Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, Toolbar } from "@osutourney/ui"
import { IconBrandDiscord } from "@tabler/icons-react"
import { useParams } from "next/navigation"
import { useEffect, useState } from "react"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { DISCORD_REQUIRED_EVENT } from "@/lib/api"
import { useAuth } from "./auth-provider"

/** Asks to link Discord only at the moment an action needs it, and says why. */
export function DiscordRequiredDialog() {
  const { lng } = useParams<{ lng: string }>()
  const { t } = useSiteI18n(lng)
  const { linkProvider } = useAuth()
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const ask = () => setOpen(true)
    window.addEventListener(DISCORD_REQUIRED_EVENT, ask)
    return () => window.removeEventListener(DISCORD_REQUIRED_EVENT, ask)
  }, [])

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>{t("auth.linkDiscordTitle")}</DialogTitle>
          <DialogDescription>{t("auth.linkDiscordActionHint")}</DialogDescription>
        </DialogHeader>
        <Toolbar>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            {t("common.cancel")}
          </Button>
          <Button onClick={() => void linkProvider("discord")}>
            <IconBrandDiscord size={16} aria-hidden />
            {t("auth.linkDiscord")}
          </Button>
        </Toolbar>
      </DialogContent>
    </Dialog>
  )
}
