"use client"

import { parseRatingsCsv, type RosterRules } from '@osutourney/contracts/roster-rules';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
  Stack,
  Text,
  Textarea,
  Toolbar,
} from "@osutourney/ui"
import { useMutation } from "@tanstack/react-query"
import { useEffect, useMemo, useRef, useState } from "react"
import { EntitySelect } from "@/components/entity-select"
import { FormField } from "@/components/form-field"
import { useNotify } from "@/components/notify/toast"
import { importPlayerRatings, patchPlayer } from "@/features/dashboard/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

type Row = Record<string, unknown>

const AUTOMATIC = "auto"
const MAX_RATINGS = 2_000

/** Paste or load a CSV of ratings; players that are not in the edition are listed, not created. */
export function RatingsImportDialog({
  editionId,
  open,
  onOpenChange,
  onDone,
}: {
  editionId: string
  open: boolean
  onOpenChange: (open: boolean) => void
  onDone: () => void
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const fileInput = useRef<HTMLInputElement>(null)
  const [text, setText] = useState("")
  const [notFound, setNotFound] = useState<string[]>([])
  useEffect(() => {
    if (!open) return
    setText("")
    setNotFound([])
  }, [open])
  const { rows, invalid } = useMemo(() => parseRatingsCsv(text), [text])
  const tooMany = rows.length > MAX_RATINGS

  const submit = useMutation({
    mutationFn: () => importPlayerRatings(editionId, rows),
    onSuccess: (result) => {
      notify.success(t("dashboard:playerStats.ratingsSaved", { count: result.updated }))
      onDone()
      if (result.notFound.length === 0) onOpenChange(false)
      else setNotFound(result.notFound)
    },
    onError: (error) => notify.error(error),
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("dashboard:playerStats.ratingsTitle")}</DialogTitle>
          <DialogDescription>{t("dashboard:playerStats.ratingsHint")}</DialogDescription>
        </DialogHeader>
        <Stack spacing="loose">
          <Textarea
            rows={8}
            value={text}
            aria-label={t("dashboard:playerStats.ratingsTitle")}
            placeholder={"player,rating\npeppy,1250.5\n2,980"}
            onChange={(event) => setText(event.target.value)}
          />
          <input
            ref={fileInput}
            type="file"
            accept=".csv,.txt,text/csv,text/plain"
            hidden
            onChange={async (event) => {
              const file = event.target.files?.[0]
              event.target.value = ""
              if (file) setText(await file.text())
            }}
          />
          {text.trim() ? (
            <Text muted>{t("dashboard:playerStats.ratingsRead", { count: rows.length })}</Text>
          ) : null}
          {tooMany ? <Text role="alert">{t("dashboard:playerStats.ratingsTooMany", { max: MAX_RATINGS })}</Text> : null}
          {invalid.length ? (
            <Text role="alert">{t("dashboard:playerStats.ratingsInvalid", { lines: invalid.slice(0, 5).join(" · ") })}</Text>
          ) : null}
          {notFound.length ? (
            <Text role="status">{t("dashboard:playerStats.ratingsNotFound", { players: notFound.join(", ") })}</Text>
          ) : null}
          <Toolbar>
            <Button type="button" variant="outline" onClick={() => fileInput.current?.click()}>
              {t("dashboard:playerStats.ratingsFile")}
            </Button>
            <Button
              type="button"
              loading={submit.isPending}
              disabled={rows.length === 0 || tooMany}
              onClick={() => submit.mutate()}
            >
              {t("dashboard:playerStats.ratingsSubmit")}
            </Button>
          </Toolbar>
        </Stack>
      </DialogContent>
    </Dialog>
  )
}

/** Rating and tier of one player set by hand. */
export function PlayerTierDialog({
  player,
  playerName,
  rules,
  onOpenChange,
  onDone,
}: {
  player: Row | null
  playerName: string
  rules: RosterRules | null
  onOpenChange: (open: boolean) => void
  onDone: () => void
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const [tier, setTier] = useState(AUTOMATIC)
  const [rating, setRating] = useState("")
  useEffect(() => {
    if (!player) return
    const profile = (player.profile ?? {}) as Row
    setTier(profile.tierManual === true && player.tier ? String(player.tier) : AUTOMATIC)
    setRating(player.rating == null ? "" : String(player.rating))
  }, [player])
  const parsedRating = rating.trim() === "" ? null : Number(rating)
  const invalid = parsedRating != null && !(parsedRating >= 0)

  const save = useMutation({
    mutationFn: () =>
      patchPlayer(String(player!.id), { rating: parsedRating, tier: tier === AUTOMATIC ? null : tier }),
    onSuccess: () => {
      notify.success(t("dashboard:playerStats.saved"))
      onDone()
      onOpenChange(false)
    },
    onError: (error) => notify.error(error),
  })

  return (
    <Dialog open={player !== null} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("dashboard:playerStats.editTitle", { name: playerName })}</DialogTitle>
        </DialogHeader>
        <Stack spacing="loose">
          {rules?.tiers.length ? (
            <FormField label={t("dashboard:playerStats.tier")} description={t("dashboard:playerStats.tierHint")}>
              <EntitySelect
                value={tier}
                onValueChange={(next) => setTier(next ?? AUTOMATIC)}
                options={[
                  { value: AUTOMATIC, label: t("dashboard:playerStats.tierAutomatic") },
                  ...rules.tiers.map(({ name }) => ({ value: name, label: name })),
                ]}
              />
            </FormField>
          ) : null}
          <FormField label={t("dashboard:playerStats.rating")} description={t("dashboard:playerStats.ratingHint")} invalid={invalid}>
            <Input
              inputMode="decimal"
              aria-label={t("dashboard:playerStats.rating")}
              aria-invalid={invalid}
              value={rating}
              onChange={(event) => setRating(event.target.value)}
            />
          </FormField>
          <Toolbar>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              {t("dashboard:common.cancel")}
            </Button>
            <Button loading={save.isPending} disabled={invalid} onClick={() => save.mutate()}>
              {t("dashboard:common.save")}
            </Button>
          </Toolbar>
        </Stack>
      </DialogContent>
    </Dialog>
  )
}
