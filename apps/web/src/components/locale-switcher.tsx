"use client"

import { LocaleMenu } from "@osutourney/ui"
import { replaceLocaleInPath, resolveLocale, type Locale } from "@osutourney/i18n"
import { usePathname, useRouter } from "next/navigation"
import { APP_LOCALE_OPTIONS } from "@/lib/app-locales"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

export function LocaleSwitcher({ lng }: { lng: string }) {
  const pathname = usePathname()
  const router = useRouter()
  const { t } = useSiteI18n(lng)
  const activeLocale = resolveLocale(lng)

  const switchLocale = (code: Locale) => {
    if (code === activeLocale) return
    router.push(replaceLocaleInPath(pathname, code))
  }

  return (
    <LocaleMenu
      value={activeLocale}
      options={APP_LOCALE_OPTIONS}
      label={t("nav.language")}
      onChange={switchLocale}
      triggerClassName="site-navbar__tool-btn"
    />
  )
}
