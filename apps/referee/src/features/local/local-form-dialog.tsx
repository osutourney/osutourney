import { Button, Dialog, DialogContent, DialogHeader, DialogTitle, Toolbar } from '@osutourney/ui';
import { type ReactNode } from 'react';

/** Local editor dialog as a form: Enter saves, Cancel / primary action on the right. */
export function LocalFormDialog({
  open,
  title,
  className,
  onClose,
  onSubmit,
  canSubmit,
  cancelLabel,
  submitLabel,
  children,
}: {
  open: boolean
  title: string
  className?: string
  onClose: () => void
  onSubmit: () => void
  canSubmit: boolean
  cancelLabel: string
  submitLabel: string
  children: ReactNode
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className={className}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <form noValidate
          className="ref-local-form"
          onSubmit={(event) => {
            event.preventDefault()
            if (canSubmit) onSubmit()
          }}
        >
          {children}
          <Toolbar className="ref-local-form__actions">
            <Button type="button" variant="outline" onClick={onClose}>
              {cancelLabel}
            </Button>
            <Button type="submit" disabled={!canSubmit}>
              {submitLabel}
            </Button>
          </Toolbar>
        </form>
      </DialogContent>
    </Dialog>
  )
}
