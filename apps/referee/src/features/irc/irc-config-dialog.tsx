import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  IconButton,
  Input,
  PropField,
  PropSwitch,
  Stack,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { IconEye, IconEyeOff, IconPlugConnected, IconTrash } from "@tabler/icons-react"
import { useEffect, useState } from "react"
import type { RefereeMessageKey } from "../../lib/i18n"
import { ircBridge, isTauriRuntime, type IrcStoreState } from "../../lib/irc-bridge"

type IrcConfigDialogProps = {
  t: (key: RefereeMessageKey) => string
  open: boolean
  onOpenChange: (open: boolean) => void
  irc: IrcStoreState
}

export function IrcConfigDialog({
  t,
  open,
  onOpenChange,
  irc,
}: IrcConfigDialogProps) {
  const [username, setUsername] = useState("")
  const [password, setPassword] = useState("")
  const [saveKeychain, setSaveKeychain] = useState(true)
  const [showPassword, setShowPassword] = useState(false)
  const [connecting, setConnecting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open || !isTauriRuntime()) return
    void ircBridge
      .loadCredentials()
      .then((creds) => {
        if (creds) {
          setUsername(creds.username)
          setPassword(creds.password)
        }
      })
      .catch((error: unknown) => console.warn("irc credentials could not be read", error))
  }, [open])

  async function handleConnect() {
    if (!username.trim() || !password.trim()) return
    setConnecting(true)
    setError(null)
    try {
      if (isTauriRuntime()) {
        if (saveKeychain) {
          await ircBridge.saveCredentials(username.trim(), password)
        }
        await ircBridge.connect(username.trim(), password)
      }
      onOpenChange(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setConnecting(false)
    }
  }

  async function handleDisconnect() {
    if (!isTauriRuntime()) return
    await ircBridge.disconnect()
  }

  async function handleClear() {
    if (!isTauriRuntime()) return
    await ircBridge.clearCredentials()
    setUsername("")
    setPassword("")
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("ircModalTitle")}</DialogTitle>
          <DialogDescription>{t("ircModalBody")}</DialogDescription>
        </DialogHeader>

        <Stack spacing="loose">
          <Toolbar>
            <span
              className="ref-status-pill"
              data-state={irc.connected ? "on" : "off"}
              role="status"
            >
              <span className="ref-status-pill__dot" aria-hidden />
              {irc.connected ? t("statusIrcConnected") : t("statusIrcDisconnected")}
            </span>
            {irc.connected && irc.username ? <Text muted>{irc.username}</Text> : null}
          </Toolbar>

          {irc.connected ? (
            <Button variant="outline" onClick={() => void handleDisconnect()}>
              {t("ircDisconnect")}
            </Button>
          ) : (
            <form noValidate
              className="ref-irc-form"
              onSubmit={(event) => {
                event.preventDefault()
                void handleConnect()
              }}
            >
              <PropField label={t("ircUserLabel")} htmlFor="modal-irc-user">
                <Input
                  id="modal-irc-user"
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                />
              </PropField>
              <PropField label={t("ircPassLabel")} hint={t("ircPassHint")} htmlFor="modal-irc-pass">
                <div className="ref-local-inline">
                  <Input
                    id="modal-irc-pass"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <IconButton
                    type="button"
                    variant="ghost"
                    aria-label={t("ircShowPassword")}
                    aria-pressed={showPassword}
                    title={t("ircShowPassword")}
                    onClick={() => setShowPassword((v) => !v)}
                  >
                    {showPassword ? <IconEyeOff size={18} /> : <IconEye size={18} />}
                  </IconButton>
                </div>
              </PropField>
              <PropSwitch label={t("ircSaveKeychain")} checked={saveKeychain} onCheckedChange={setSaveKeychain} />
              {error ?? irc.error ? (
                <Text style={{ color: "var(--destructive)" }}>{error ?? irc.error}</Text>
              ) : null}
              <Toolbar className="ref-irc-form__actions">
                <Button type="button" variant="ghost" onClick={() => void handleClear()}>
                  <IconTrash size={16} />
                  {t("ircClearCreds")}
                </Button>
                <Button
                  type="submit"
                  loading={connecting}
                  disabled={!username.trim() || !password.trim()}
                >
                  <IconPlugConnected size={16} />
                  {t("ircConnect")}
                </Button>
              </Toolbar>
            </form>
          )}
        </Stack>
      </DialogContent>
    </Dialog>
  )
}
