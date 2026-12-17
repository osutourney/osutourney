import {
  Badge,
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Field,
  FieldGroup,
  FieldLabel,
  Input,
  Stack,
  Text,
  Toolbar,
} from "@osutourney/ui"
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
      .catch(() => {})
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
            <Badge variant={irc.connected ? "default" : "outline"}>
              {irc.connected ? t("statusIrcConnected") : t("statusIrcDisconnected")}
            </Badge>
            {irc.connected && irc.username ? <Text muted>{irc.username}</Text> : null}
          </Toolbar>

          {irc.connected ? (
            <Button variant="outline" onClick={() => void handleDisconnect()}>
              {t("ircDisconnect")}
            </Button>
          ) : (
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="modal-irc-user">{t("ircUserLabel")}</FieldLabel>
                <Input
                  id="modal-irc-user"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="modal-irc-pass">{t("ircPassLabel")}</FieldLabel>
                <Input
                  id="modal-irc-pass"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </Field>
              <label className="ref-checkbox-row">
                <Checkbox
                  checked={saveKeychain}
                  onCheckedChange={(v) => setSaveKeychain(v === true)}
                />
                <span>{t("ircSaveKeychain")}</span>
              </label>
              {error ? <Text style={{ color: "var(--destructive)" }}>{error}</Text> : null}
              <Toolbar>
                <Button
                  loading={connecting}
                  disabled={!username.trim() || !password.trim()}
                  onClick={() => void handleConnect()}
                >
                  {t("ircConnect")}
                </Button>
                <Button variant="ghost" onClick={() => void handleClear()}>
                  {t("ircClearCreds")}
                </Button>
              </Toolbar>
            </FieldGroup>
          )}
        </Stack>
      </DialogContent>
    </Dialog>
  )
}
