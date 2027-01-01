import { parseOsuMatchId } from "@osutourney/rules/node-draft"
import { Button, Field, FieldLabel, Input, Panel, Stack, Switch, Text } from "@osutourney/ui"
import { IconDownload } from "@tabler/icons-react"
import { useId, useState } from "react"
import type { RefereeMessageKey } from "../../lib/i18n"

/** Scores step: read the match from its MP link. */
const RESULT_KEYS = { queued: "scoresQueued", invalid: "scoresInvalidMp", failed: "scoresFailed" } as const

export function WorkspaceScores({
  t,
  defaultMp,
  onImport,
}: {
  t: (key: RefereeMessageKey) => string
  defaultMp: string
  onImport: (body: { osuMatchId: string; linkOnly?: boolean }) => Promise<unknown>
}) {
  const mpId = useId()
  const linkOnlyId = useId()
  const [mp, setMp] = useState(defaultMp)
  const [linkOnly, setLinkOnly] = useState(false)
  const [result, setResult] = useState<"queued" | "invalid" | "failed" | null>(null)

  async function importFromMp() {
    const osuMatchId = parseOsuMatchId(mp)
    if (!osuMatchId) return setResult("invalid")
    setResult(null)
    try {
      await onImport({ osuMatchId, ...(linkOnly ? { linkOnly: true } : {}) })
      setResult("queued")
    } catch (error) {
      console.warn("Referee could not import the scores:", error)
      setResult("failed")
    }
  }

  return (
    <Panel>
      <Panel.Body>
        <Stack spacing="tight">
          <Field>
            <FieldLabel htmlFor={mpId}>{t("scoresMpLabel")}</FieldLabel>
            <Input
              id={mpId}
              value={mp}
              onChange={(event) => setMp(event.target.value)}
              placeholder="https://osu.ppy.sh/community/matches/123456789"
            />
          </Field>
          <Stack row spacing="tight">
            <Switch id={linkOnlyId} checked={linkOnly} onCheckedChange={setLinkOnly} />
            <label htmlFor={linkOnlyId}>{t("scoresLinkOnly")}</label>
          </Stack>
          <Button disabled={!mp.trim()} onClick={importFromMp}>
            <IconDownload size={16} aria-hidden />
            <span>{t("importScores")}</span>
          </Button>
          {result ? (
            <Text muted role="status">
              {t(RESULT_KEYS[result])}
            </Text>
          ) : null}
        </Stack>
      </Panel.Body>
    </Panel>
  )
}
