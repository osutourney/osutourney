import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Toolbar,
} from "@osutourney/ui"

type ConfirmActionDialogProps = {
  open: boolean
  title: string
  body: string
  cancelLabel: string
  confirmLabel: string
  confirmVariant?: "destructive" | "secondary"
  busy?: boolean
  onOpenChange: (open: boolean) => void
  onConfirm: () => void | Promise<void>
}

/** Shared confirm dialog for destructive referee actions (end match, close lobby, …). */
export function ConfirmActionDialog({
  open,
  title,
  body,
  cancelLabel,
  confirmLabel,
  confirmVariant = "destructive",
  busy = false,
  onOpenChange,
  onConfirm,
}: ConfirmActionDialogProps) {
  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{body}</DialogDescription>
        </DialogHeader>
        <Toolbar>
          <Button variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>
            {cancelLabel}
          </Button>
          <Button
            variant={confirmVariant}
            loading={busy}
            onClick={() => void onConfirm()}
          >
            {confirmLabel}
          </Button>
        </Toolbar>
      </DialogContent>
    </Dialog>
  )
}
