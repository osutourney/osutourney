"use client"

import { Button } from "@osutourney/ui"
import { useState } from "react"
import { useNotify } from "@/components/notify/toast"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { apiSend } from "@/lib/api"

export function VerifyToggle({ id, verified, onDone }: { id: string; verified: boolean; onDone: () => void }) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const [busy, setBusy] = useState(false)

  async function toggle() {
    setBusy(true)
    try {
      await apiSend(`/ops/tournaments/${id}/verified`, "PUT", { verified: !verified })
      onDone()
    } catch (error) {
      notify.error(error)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Button size="sm" variant="outline" disabled={busy} onClick={() => void toggle()}>
      {t(verified ? "dashboard:ops.unverify" : "dashboard:ops.verify")}
    </Button>
  )
}
