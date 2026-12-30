import type { RefereeMessageKey } from "../../lib/i18n"
import { ConfirmActionDialog } from "./confirm-action-dialog"

type MatchWorkspaceDialogsProps = {
  t: (key: RefereeMessageKey) => string
  endMatchOpen: boolean
  endMatchBusy: boolean
  setEndMatchOpen: (open: boolean) => void
  onEndMatch: () => Promise<void>
  ircNeededOpen: boolean
  setIrcNeededOpen: (open: boolean) => void
  onOpenIrcConfig: () => void
}

export function MatchWorkspaceDialogs({
  t,
  endMatchOpen,
  endMatchBusy,
  setEndMatchOpen,
  onEndMatch,
  ircNeededOpen,
  setIrcNeededOpen,
  onOpenIrcConfig,
}: MatchWorkspaceDialogsProps) {
  return (
    <>
      <ConfirmActionDialog
        open={endMatchOpen}
        title={t("endMatchConfirmTitle")}
        body={t("endMatchConfirmBody")}
        cancelLabel={t("cancel")}
        confirmLabel={t("endMatch")}
        busy={endMatchBusy}
        onOpenChange={setEndMatchOpen}
        onConfirm={onEndMatch}
      />

      <ConfirmActionDialog
        open={ircNeededOpen}
        title={t("ircNeededTitle")}
        body={t("ircNeededBody")}
        cancelLabel={t("cancel")}
        confirmLabel={t("ircNeededOpen")}
        confirmVariant="secondary"
        onOpenChange={setIrcNeededOpen}
        onConfirm={() => {
          setIrcNeededOpen(false)
          onOpenIrcConfig()
        }}
      />
    </>
  )
}
