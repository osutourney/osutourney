import type { Metadata } from "next"
import { t } from "@osutourney/i18n"
import { LeaderboardPage } from "@/features/ratings/leaderboard-page"

type Params = { lng: string }

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { lng } = await params
  return {
    title: t(lng, "userProfile.leaderboard"),
    description: t(lng, "userProfile.leaderboardHint"),
    alternates: { canonical: `/${lng}/leaderboard` },
  }
}

export default async function Page({ params }: { params: Promise<Params> }) {
  const { lng } = await params
  return <LeaderboardPage lng={lng} />
}
