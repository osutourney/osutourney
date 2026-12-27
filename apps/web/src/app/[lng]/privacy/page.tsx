import type { Metadata } from "next"
import { getLegalDoc } from "@/features/legal/content"
import { LegalDocument } from "@/features/legal/legal-document"

type Params = { lng: string }

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>
}): Promise<Metadata> {
  const { lng } = await params
  const doc = getLegalDoc("privacy", lng)
  return {
    title: doc.title,
    description: doc.summary,
    openGraph: { title: doc.title, description: doc.summary },
    alternates: { canonical: `/${lng}/privacy` },
  }
}

export default async function PrivacyPage({ params }: { params: Promise<Params> }) {
  const { lng } = await params
  return <LegalDocument doc={getLegalDoc("privacy", lng)} lng={lng} />
}
