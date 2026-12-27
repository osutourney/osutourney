"use client"

import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Toolbar,
} from "@osutourney/ui"
import { IconHeartFilled } from "@tabler/icons-react"
import Link from "next/link"
import { useParams } from "next/navigation"
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

type DonorGateContextValue = {
  donorActive: boolean
  guildId: string | null
  requireDonor: (onAllowed: () => void) => void
}

const DonorGateContext = createContext<DonorGateContextValue | null>(null)

/** Badge shown next to donation-gated controls. */
export function PremiumBadge({ className }: { className?: string }) {
  const { t } = useSiteI18n()
  return (
    <Badge variant="secondary" className={className}>
      <IconHeartFilled size={12} aria-hidden />
      {t("dashboard:billing.premiumBadge")}
    </Badge>
  )
}

/**
 * Provides donation gating for a guild scope. When `donorActive` is false,
 * `requireDonor(fn)` opens the donation modal instead of running `fn`.
 */
export function DonorFeatureGateProvider({
  donorActive,
  guildId,
  children,
}: {
  donorActive: boolean
  guildId?: string | null
  children: ReactNode
}) {
  const { t, lng } = useSiteI18n()
  const params = useParams<{ guild_id?: string; lng?: string }>()
  const resolvedGuild = guildId ?? params.guild_id ?? null
  const locale = params.lng ?? lng
  const [open, setOpen] = useState(false)

  const requireDonor = useCallback(
    (onAllowed: () => void) => {
      if (donorActive) {
        onAllowed()
        return
      }
      setOpen(true)
    },
    [donorActive],
  )

  const value = useMemo(
    () => ({ donorActive, guildId: resolvedGuild, requireDonor }),
    [donorActive, resolvedGuild, requireDonor],
  )

  const checkoutHref = resolvedGuild
    ? `/${locale}/checkout?guild=${encodeURIComponent(resolvedGuild)}`
    : `/${locale}/pricing`

  return (
    <DonorGateContext.Provider value={value}>
      {children}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("dashboard:billing.donorModalTitle")}</DialogTitle>
            <DialogDescription>{t("dashboard:billing.donorModalBody")}</DialogDescription>
          </DialogHeader>
          <Toolbar>
            <Button variant="outline" onClick={() => setOpen(false)}>
              {t("dashboard:common.cancel")}
            </Button>
            <Button render={<Link href={checkoutHref} />}>
              {t("dashboard:billing.donorModalCta")}
            </Button>
          </Toolbar>
        </DialogContent>
      </Dialog>
    </DonorGateContext.Provider>
  )
}

export function useDonorFeatureGate(): DonorGateContextValue {
  const ctx = useContext(DonorGateContext)
  if (!ctx) {
    return {
      donorActive: true,
      guildId: null,
      requireDonor: (onAllowed) => onAllowed(),
    }
  }
  return ctx
}

/** Run `action` only when the guild has an active donation; otherwise open the modal. */
export function useRequireDonor() {
  return useDonorFeatureGate().requireDonor
}
