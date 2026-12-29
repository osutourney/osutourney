"use client"

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
  Stack,
  Toolbar,
} from "@osutourney/ui"
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

export type ConfirmOptions = {
  title: string
  description?: string
  confirmLabel?: string
  cancelLabel?: string
  destructive?: boolean
}

type PromptOptions = {
  title: string
  description?: string
  defaultValue?: string
  placeholder?: string
  confirmLabel?: string
  cancelLabel?: string
}

type FeedbackApi = {
  confirm: (options: ConfirmOptions) => Promise<boolean>
  prompt: (options: PromptOptions) => Promise<string | null>
}

const FeedbackContext = createContext<FeedbackApi | null>(null)

type Mode =
  | { kind: "confirm"; options: ConfirmOptions; resolve: (value: boolean) => void }
  | { kind: "prompt"; options: PromptOptions; resolve: (value: string | null) => void }
  | null

/**
 * Replaces window.confirm / window.prompt with kit Dialogs.
 * Mount once next to NotifyProvider.
 */
export function FeedbackDialogProvider({ children }: { children: ReactNode }) {
  const { t } = useSiteI18n()
  const [mode, setMode] = useState<Mode>(null)
  const [promptValue, setPromptValue] = useState("")

  const close = useCallback(() => setMode(null), [])

  const api = useMemo<FeedbackApi>(
    () => ({
      confirm: (options) =>
        new Promise<boolean>((resolve) => {
          setMode({ kind: "confirm", options, resolve })
        }),
      prompt: (options) =>
        new Promise<string | null>((resolve) => {
          setPromptValue(options.defaultValue ?? "")
          setMode({ kind: "prompt", options, resolve })
        }),
    }),
    [],
  )

  return (
    <FeedbackContext.Provider value={api}>
      {children}
      <Dialog
        open={mode != null}
        onOpenChange={(open) => {
          if (open || !mode) return
          if (mode.kind === "confirm") mode.resolve(false)
          else mode.resolve(null)
          close()
        }}
      >
        {mode?.kind === "confirm" ? (
          <DialogContent size="sm" showCloseButton={false}>
            <DialogHeader>
              <DialogTitle>{mode.options.title}</DialogTitle>
              {mode.options.description ? (
                <DialogDescription>{mode.options.description}</DialogDescription>
              ) : null}
            </DialogHeader>
            <Toolbar>
              <Button
                variant="outline"
                onClick={() => {
                  mode.resolve(false)
                  close()
                }}
              >
                {mode.options.cancelLabel ?? t("common.cancel")}
              </Button>
              <Button
                variant={mode.options.destructive ? "destructive" : "default"}
                onClick={() => {
                  mode.resolve(true)
                  close()
                }}
              >
                {mode.options.confirmLabel ?? (mode.options.destructive ? t("common.delete") : t("common.confirm"))}
              </Button>
            </Toolbar>
          </DialogContent>
        ) : null}
        {mode?.kind === "prompt" ? (
          <DialogContent size="sm" showCloseButton={false}>
            <DialogHeader>
              <DialogTitle>{mode.options.title}</DialogTitle>
              {mode.options.description ? (
                <DialogDescription>{mode.options.description}</DialogDescription>
              ) : null}
            </DialogHeader>
            <Stack spacing="loose">
              <Input
                autoFocus
                value={promptValue}
                placeholder={mode.options.placeholder}
                onChange={(e) => setPromptValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== "Enter") return
                  const next = promptValue.trim()
                  mode.resolve(next ? next : null)
                  close()
                }}
              />
              <Toolbar>
                <Button
                  variant="outline"
                  onClick={() => {
                    mode.resolve(null)
                    close()
                  }}
                >
                  {mode.options.cancelLabel ?? t("common.cancel")}
                </Button>
                <Button
                  disabled={!promptValue.trim()}
                  onClick={() => {
                    const next = promptValue.trim()
                    mode.resolve(next ? next : null)
                    close()
                  }}
                >
                  {mode.options.confirmLabel ?? t("common.save")}
                </Button>
              </Toolbar>
            </Stack>
          </DialogContent>
        ) : null}
      </Dialog>
    </FeedbackContext.Provider>
  )
}

export function useFeedback(): FeedbackApi {
  const ctx = useContext(FeedbackContext)
  if (!ctx) throw new Error("useFeedback must be used within FeedbackDialogProvider")
  return ctx
}
