"use client"

import type { TeamDraftPlayer, TeamDraftView } from '@osutourney/contracts/team-draft';
import { Badge, Button, CountryFlag, EmptyState, Input, Panel, Segmented, Stack, Text } from "@osutourney/ui"
import { useMutation } from "@tanstack/react-query"
import { useMemo, useState, type ReactNode } from "react"
import { EntitySelect } from "@/components/entity-select"
import { EntityThumb } from "@/components/entity-thumb"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { useNotify } from "@/components/notify/toast"
import { useAuth } from "@/features/auth/auth-provider"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { pickTeamDraftPlayer, replaceTeamDraftCaptain, type DraftScope } from "./api"
import { clockLabel, playerFacts, upcomingSeats } from "./draft-format"
import { useDraftError, useStoreDraft, useTurnClock } from "./use-team-draft"
import "./draft-room.css"

const UPCOMING = 6
/** Under this, the clock calls for attention. */
const HURRY_SECONDS = 15
const ALL_TIERS = "all"

/**
 * The draft room: turn, teams and free players. Staff pick for whoever is on turn, the captain
 * on turn picks for their team, and everyone else only watches.
 */
export function DraftRoom({
  draft,
  scope,
  editionId,
  actions,
}: {
  draft: TeamDraftView
  scope: DraftScope
  editionId: string
  actions?: ReactNode
}) {
  const { t } = useSiteI18n()
  const { user } = useAuth()
  const { turn, seats } = draft
  const mySeat = seats.find((seat) => seat.captain && String(seat.captain.user_id) === user?.id)?.seat ?? null
  const myTurn = turn != null && mySeat === turn.seat
  const canPick = draft.status === "live" && turn != null && (scope === "staff" || myTurn)

  return (
    <Stack spacing="loose" className="draft-room">
      <TurnPanel draft={draft} myTurn={myTurn && draft.status === "live"} mySeat={mySeat} actions={actions} />
      <div className={canPick ? "draft-room__layout draft-room__layout--picking" : "draft-room__layout"}>
        <section aria-label={t("teamDraft.teams")}>
          <Teams draft={draft} mySeat={mySeat} scope={scope} editionId={editionId} />
        </section>
        <section aria-label={t("teamDraft.pool")}>
          <Pool draft={draft} scope={scope} editionId={editionId} canPick={canPick} />
        </section>
      </div>
    </Stack>
  )
}

function TurnPanel({
  draft,
  myTurn,
  mySeat,
  actions,
}: {
  draft: TeamDraftView
  myTurn: boolean
  mySeat: number | null
  actions?: ReactNode
}) {
  const { t } = useSiteI18n()
  const seconds = useTurnClock(draft)
  const { turn, seats } = draft
  const name = (seat: number) => seats[seat]?.teamName ?? `#${seat + 1}`
  const upcoming = upcomingSeats(draft, UPCOMING)
  const waiting = turn && mySeat != null && !myTurn
    ? draft.sequence.indexOf(mySeat, turn.number + 1) - turn.number
    : 0

  const turnTitle = () => {
    if (!turn) return draft.name
    return myTurn ? t("teamDraft.yourTurn") : t("teamDraft.turnOf", { team: name(turn.seat) })
  }

  return (
    <Panel variant={myTurn ? "elevated" : "bordered"} className={myTurn ? "draft-turn draft-turn--mine" : "draft-turn"}>
      <Panel.Body className="draft-turn__body">
        <div className="draft-turn__row">
          <div className="draft-turn__who" aria-live="polite">
            <span className="draft-turn__label">
              {t(`teamDraft.status.${draft.status}`)}
              {turn ? ` · ${t("teamDraft.pickOf", {
                round: turn.round, rounds: draft.picksPerTeam, number: turn.number + 1, total: draft.sequence.length,
              })}` : ""}
            </span>
            <strong className="draft-turn__team">
              {turnTitle()}
            </strong>
            {waiting > 0 ? <Text muted>{t("teamDraft.yourTurnIn", { count: waiting })}</Text> : null}
            {draft.status === "review" ? <Text muted>{t("teamDraft.reviewHint")}</Text> : null}
          </div>
          {seconds != null ? (
            <span
              role="timer"
              className={seconds <= HURRY_SECONDS && draft.status === "live" ? "draft-turn__clock draft-turn__clock--hurry" : "draft-turn__clock"}
            >
              {clockLabel(seconds)}
            </span>
          ) : null}
        </div>
        {turn && upcoming.length > 0 ? (
          <p className="draft-turn__next">
            {t("teamDraft.next")}: {upcoming.map(name).join(" → ")}
          </p>
        ) : null}
        {actions}
      </Panel.Body>
    </Panel>
  )
}

function PlayerName({ player }: { player: TeamDraftPlayer }) {
  return (
    <span className="draft-player">
      <EntityThumb src={player.avatarUrl} name={player.username} />
      <span className="draft-player__text">
        <span className="draft-player__name">
          {player.username}
          {player.country ? <CountryFlag code={player.country} size={16} /> : null}
        </span>
        <span className="draft-player__facts">{playerFacts(player)}</span>
      </span>
    </span>
  )
}

function Teams({
  draft,
  mySeat,
  scope,
  editionId,
}: {
  draft: TeamDraftView
  mySeat: number | null
  scope: DraftScope
  editionId: string
}) {
  const { t } = useSiteI18n()
  const canReplace = scope === "staff" && ["live", "paused", "review"].includes(draft.status)
  const last = draft.picks.at(-1)?.number
  return (
    <ol className="draft-teams">
      {draft.seats.map((seat) => (
        <li
          key={seat.seat}
          className={[
            "draft-team",
            draft.turn?.seat === seat.seat ? "draft-team--turn" : "",
            mySeat === seat.seat ? "draft-team--mine" : "",
          ].filter(Boolean).join(" ")}
        >
          <div className="draft-team__head">
            <span className="draft-team__order">{seat.seat + 1}</span>
            <strong className="draft-team__name">{seat.teamName}</strong>
            {mySeat === seat.seat ? <Badge variant="secondary">{t("teamDraft.you")}</Badge> : null}
          </div>
          <ul className="draft-team__roster">
            <li className="draft-team__slot">
              {seat.captain ? <PlayerName player={seat.captain} /> : <Text muted>—</Text>}
              <span className="draft-team__note">{t("teamDraft.captain")}</span>
            </li>
            {canReplace && seat.captainBlocked ? (
              <li className="draft-team__slot">
                <ReplaceCaptain draft={draft} seat={seat.seat} editionId={editionId} />
              </li>
            ) : null}
            {draft.picks.filter((pick) => pick.seat === seat.seat).map((pick) => (
              <li key={pick.number} className={pick.number === last ? "draft-team__slot draft-team__slot--new" : "draft-team__slot"}>
                {pick.player ? <PlayerName player={pick.player} /> : <Text muted>{t("teamDraft.skipped")}</Text>}
                <span className="draft-team__note">
                  #{pick.number + 1}{pick.auto && pick.player ? ` · ${t("teamDraft.auto")}` : ""}
                </span>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  )
}

function ReplaceCaptain({ draft, seat, editionId }: { draft: TeamDraftView; seat: number; editionId: string }) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const errorText = useDraftError()
  const store = useStoreDraft("staff", editionId)
  const replace = useMutation({
    mutationFn: (player_id: number) => replaceTeamDraftCaptain(editionId, draft.id, { seat, player_id }),
    onSuccess: (result) => store(result.draft),
    onError: (error) => notify.error(errorText(error)),
  })

  return (
    <EntitySelect
      size="sm"
      aria-label={t("teamDraft.replaceCaptain")}
      placeholder={t("teamDraft.replaceCaptain")}
      disabled={replace.isPending}
      value={null}
      onValueChange={(value) => {
        if (value) replace.mutate(Number(value))
      }}
      options={draft.pool.map((player) => ({ value: String(player.id), label: player.username }))}
    />
  )
}

function Pool({
  draft,
  scope,
  editionId,
  canPick,
}: {
  draft: TeamDraftView
  scope: DraftScope
  editionId: string
  canPick: boolean
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const feedback = useFeedback()
  const errorText = useDraftError()
  const store = useStoreDraft(scope, editionId)
  const [search, setSearch] = useState("")
  const [tier, setTier] = useState(ALL_TIERS)
  const tiers = useMemo(
    () => [...new Set(draft.pool.flatMap((player) => player.tier ?? []))].sort(),
    [draft.pool],
  )
  // The last player of a tier may have just been picked.
  const activeTier = tiers.includes(tier) ? tier : ALL_TIERS
  const query = search.trim().toLowerCase()
  const shown = draft.pool.filter((player) =>
    (activeTier === ALL_TIERS || player.tier === activeTier) && player.username.toLowerCase().includes(query))

  const pick = useMutation({
    mutationFn: (input: { player_id: number; number: number }) => pickTeamDraftPlayer(scope, editionId, draft.id, input),
    onSuccess: store,
    onError: (error) => notify.error(errorText(error)),
  })

  async function choose(player: TeamDraftPlayer) {
    const turn = draft.turn
    if (!turn) return
    const ok = await feedback.confirm({
      title: t("teamDraft.confirmPick", { player: player.username }),
      description: t("teamDraft.confirmPickBody", { team: draft.seats[turn.seat]?.teamName ?? "" }),
      confirmLabel: t("teamDraft.pick"),
    })
    // `number` is the turn that was on screen: if it ended meanwhile, the server refuses the pick.
    if (ok) pick.mutate({ player_id: player.id, number: turn.number })
  }

  return (
    <Stack>
      <div className="draft-pool__filters">
        <Input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder={t("teamDraft.search")}
          aria-label={t("teamDraft.search")}
        />
        {tiers.length > 1 ? (
          <Segmented
            aria-label={t("teamDraft.tier")}
            value={activeTier}
            onValueChange={setTier}
            options={[
              { value: ALL_TIERS, label: t("teamDraft.allTiers") },
              ...tiers.map((name) => ({ value: name, label: name })),
            ]}
          />
        ) : null}
      </div>
      <Text muted>{t(draft.status === "completed" ? "teamDraft.notPicked" : "teamDraft.free", { count: draft.pool.length })}</Text>
      {shown.length === 0 ? <EmptyState title={t("teamDraft.poolEmpty")} /> : (
        <ul className="draft-pool">
          {shown.map((player) => (
            <li key={player.id} className={canPick && player.block ? "draft-pool__row draft-pool__row--blocked" : "draft-pool__row"}>
              <PlayerName player={player} />
              {canPick && player.block ? (
                <span className="draft-team__note">{t(`teamDraft.block.${player.block}`)}</span>
              ) : null}
              {canPick && !player.block ? (
                <Button
                  size="sm"
                  disabled={pick.isPending}
                  aria-label={`${t("teamDraft.pick")} ${player.username}`}
                  onClick={() => void choose(player)}
                >
                  {t("teamDraft.pick")}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </Stack>
  )
}
