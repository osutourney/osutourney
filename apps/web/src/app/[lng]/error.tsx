"use client"

import { useEffect } from "react"
import { useParams } from "next/navigation"
import { SiteStatusPage } from "@/components/site-status-page"

export default function LocaleErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  const params = useParams<{ lng?: string }>()
  const lng = typeof params?.lng === "string" ? params.lng : undefined

  useEffect(() => {
    console.error(error)
  }, [error])

  return (
    <SiteStatusPage
      kind="error"
      lng={lng}
      onRetry={reset}
      digest={error.digest}
    />
  )
}
