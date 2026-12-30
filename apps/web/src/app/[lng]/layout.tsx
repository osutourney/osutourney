import { Suspense } from "react"
import { locales, resolveLocale } from "@osutourney/i18n"
import { SiteShell } from "@/components/shells/site-shell"
import { KitLabels } from "@/components/providers/kit-labels"
import { LocaleHtmlLang } from "@/components/locale-html-lang"
import { DiscordRequiredDialog } from "@/features/auth/discord-required-dialog"
import { AuthErrorToast } from "@/features/auth/auth-error-toast"
import { StagingGate } from "@/features/staging/staging-gate"
import { TournamentLocaleProvider } from "@/features/i18n/tournament-locale"

export function generateStaticParams() {
  return locales.map((lng) => ({ lng }))
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode
  params: Promise<{ lng: string }>
}) {
  const { lng: raw } = await params
  const lng = resolveLocale(raw)
  return (
    <TournamentLocaleProvider>
      <KitLabels lng={lng}>
      <SiteShell lng={lng}>
        <LocaleHtmlLang lng={lng} />
        <Suspense fallback={null}>
          <AuthErrorToast />
          <DiscordRequiredDialog />
        </Suspense>
        <StagingGate>{children}</StagingGate>
      </SiteShell>
      </KitLabels>
    </TournamentLocaleProvider>
  )
}
