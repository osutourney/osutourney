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
  const doc = getLegalDoc("license", lng)
  return {
    title: doc.title,
    description: doc.summary,
    openGraph: { title: doc.title, description: doc.summary },
    alternates: { canonical: `/${lng}/license` },
  }
}

export default async function LicensePage({ params }: { params: Promise<Params> }) {
  const { lng } = await params
  return <LegalDocument doc={getLegalDoc("license", lng)} lng={lng} />
}
