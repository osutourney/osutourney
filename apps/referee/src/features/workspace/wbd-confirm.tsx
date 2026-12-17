import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Stack,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { useState } from "react"
import type { RefereeMessageKey } from "../../lib/i18n"

type WbdConfirmProps = {
  t: (key: RefereeMessageKey) => string
  redTeamName: string
  blueTeamName: string
  disabled?: boolean
  onConfirm: (winner: "home" | "away") => Promise<void>
}

export function WbdConfirm({
  t,
  redTeamName,
  blueTeamName,
  disabled = false,
  onConfirm,
}: WbdConfirmProps) {
  const [pending, setPending] = useState<"home" | "away" | null>(null)
  const [busy, setBusy] = useState(false)

  const winnerName = pending === "home" ? redTeamName : blueTeamName
  const loserName = pending === "home" ? blueTeamName : redTeamName

  async function handleConfirm() {
    if (!pending) return
    setBusy(true)
    try {
      await onConfirm(pending)
      setPending(null)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Stack spacing="tight">
        <Text style={{ fontWeight: 600 }}>{t("wbdTitle")}</Text>
        <Toolbar>
          <Button
            size="sm"
            variant="destructive"
            disabled={disabled}
            onClick={() => setPending("home")}
          >
            {t("wbdAction").replace("{team}", redTeamName)}
          </Button>
          <Button
            size="sm"
            variant="destructive"
            disabled={disabled}
            onClick={() => setPending("away")}
          >
            {t("wbdAction").replace("{team}", blueTeamName)}
          </Button>
        </Toolbar>
      </Stack>

      <Dialog open={pending != null} onOpenChange={(open) => !open && setPending(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("wbdConfirmTitle").replace("{team}", winnerName)}</DialogTitle>
            <DialogDescription>
              {t("wbdConfirm")
                .replace("{winner}", winnerName)
                .replace("{loser}", loserName)}
            </DialogDescription>
          </DialogHeader>
          <Toolbar>
            <Button variant="outline" disabled={busy} onClick={() => setPending(null)}>
              {t("cancel")}
            </Button>
            <Button variant="destructive" loading={busy} onClick={() => void handleConfirm()}>
              {t("wbdAction").replace("{team}", winnerName)}
            </Button>
          </Toolbar>
        </DialogContent>
      </Dialog>
    </>
  )
}
