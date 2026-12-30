import type { Metadata } from "next"
import { headers } from "next/headers"
import { defaultLocale, isLocale } from "@osutourney/i18n"
import { InterfaceFeedback } from "@/components/providers/interface-feedback"
import { ThemeProvider, themeInitScript } from "@/components/theme-provider"
import { NotifyProvider } from "@/components/notify/toast"
import { FeedbackDialogProvider } from "@/components/feedback/confirm-dialog"
import { QueryProvider } from "@/components/providers/query-provider"
import { earlySessionScript } from "@/features/auth/early-session"
import { AuthProvider } from "@/features/auth/auth-provider"
import { PreferencesSync } from "@/features/auth/preferences-sync"
import { RealtimeProvider } from "@/features/realtime/realtime-provider"
import { env } from "@/lib/env"
import "./globals.css"

export const metadata: Metadata = {
  metadataBase: new URL(env.NEXT_PUBLIC_APP_URL),
  title: {
    default: "OsuTourney",
    template: "%s · OsuTourney",
  },
  description: "Tournament platform for osu! — portals, brackets, lobbies, and staff tools.",
  applicationName: "OsuTourney",
  icons: {
    icon: [
      { url: "/brand/favicon.svg", type: "image/svg+xml" },
      { url: "/brand/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/brand/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/brand/apple-touch-icon.png", sizes: "180x180" }],
  },
  openGraph: {
    type: "website",
    siteName: "OsuTourney",
    title: "OsuTourney",
    description: "Tournament platform for osu!",
    images: [{ url: "/marketing/og.png" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "OsuTourney",
    description: "Tournament platform for osu!",
    images: ["/marketing/og.png"],
  },
  robots: {
    index: true,
    follow: true,
  },
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const headerList = await headers()
  const fromHeader = headerList.get("x-osutourney-locale")
  const lang = fromHeader && isLocale(fromHeader) ? fromHeader : defaultLocale
  return (
    <html lang={lang} suppressHydrationWarning>
      <head>
        {/* The first read of every page goes there: open the connection while the page loads. */}
        <link rel="preconnect" href={new URL(env.NEXT_PUBLIC_API_URL).origin} crossOrigin="use-credentials" />
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
        <script dangerouslySetInnerHTML={{ __html: earlySessionScript }} />
      </head>
      <body>
        <QueryProvider>
          <ThemeProvider>
            <InterfaceFeedback />
            <NotifyProvider>
              <FeedbackDialogProvider>
                <AuthProvider>
                  <PreferencesSync />
                  <RealtimeProvider>{children}</RealtimeProvider>
                </AuthProvider>
              </FeedbackDialogProvider>
            </NotifyProvider>
          </ThemeProvider>
        </QueryProvider>
      </body>
    </html>
  )
}
