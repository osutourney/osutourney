import type { Metadata } from "next"
import { t } from "@osutourney/i18n"
import { UserProfileClient } from "./user-profile-client"

type Params = { lng: string; osuId: string }

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>
}): Promise<Metadata> {
  const { lng, osuId } = await params
  return {
    title: `${t(lng, "userProfile.title")} · ${osuId}`,
    description: t(lng, "userProfile.description"),
    alternates: { canonical: `/${lng}/users/${osuId}` },
  }
}

export default async function UserProfilePage({ params }: { params: Promise<Params> }) {
  const { lng, osuId } = await params
  return <UserProfileClient lng={lng} osuId={osuId} />
}