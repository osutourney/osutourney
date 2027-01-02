import type { DraftBlockReason } from "@osutourney/rules/match-draft-domain"
import type { DraftSetupLabels, DraftViewLabels, MatchClockLabels } from "@osutourney/ui"

type Translate = (key: string, vars?: Record<string, string | number>) => string

const KEY = "dashboard:referee.draft"

export const blockText = (t: Translate, reason: DraftBlockReason | undefined) =>
  reason ? t(`${KEY}.block.${reason}`) : undefined

export function draftViewLabels(t: Translate): DraftViewLabels {
  const team = (key: string) => (name: string) => t(`${KEY}.${key}`, { team: name })
  return {
    turn: { protect: team("turnProtect"), ban: team("turnBan"), pick: team("turnPick") },
    turnByResult: (rule) =>
      t(`${KEY}.${rule.outcome === "winner" ? "starterWinnerOfMap" : "starterLoserOfMap"}`, { map: rule.map }),
    whoStarts: t(`${KEY}.whoStarts`),
    whoWon: (slot) => t(`${KEY}.whoWon`, { slot }),
    wins: team("wins"),
    won: team("won"),
    finished: team("finished"),
    finishedTie: t(`${KEY}.finishedTie`),
    noStep: t(`${KEY}.noStep`),
    section: {
      protect: t(`${KEY}.protects`),
      ban: t(`${KEY}.bans`),
      pick: t(`${KEY}.picks`),
      tiebreaker: t(`${KEY}.tiebreaker`),
    },
    secondBans: t(`${KEY}.secondBans`),
    pending: t(`${KEY}.pending`),
    skipped: t(`${KEY}.skipped`),
    awaiting: t(`${KEY}.awaiting`),
    edit: (entry) => t(`${KEY}.edit`, { entry }),
    editTitle: t(`${KEY}.editTitle`),
    editMap: t(`${KEY}.editMap`),
    editWinner: t(`${KEY}.editWinner`),
    save: t(`${KEY}.save`),
    cancel: t("dashboard:common.cancel"),
  }
}

export function draftSetupLabels(t: Translate, hasProtects: boolean): DraftSetupLabels {
  const choice = "dashboard:competitionFlow.rundown.choice"
  return {
    whoWonRoll: t("dashboard:competitionFlow.rundown.whoStarts"),
    choosePrompt: (team) => t("dashboard:competitionFlow.rundown.choosePrompt", { team }),
    firstPick: t(`${choice}.first_pick`),
    firstBan: t(`${choice}.${hasProtects ? "first_protect_ban" : "first_ban"}`),
  }
}

export function matchClockLabels(t: Translate): MatchClockLabels {
  const key = "dashboard:referee.clock"
  return {
    choose: t(`${key}.choose`),
    startCountdown: t(`${key}.startCountdown`),
    cancelCountdown: t(`${key}.cancelCountdown`),
    start: t(`${key}.start`),
    startMap: t(`${key}.startMap`),
    cancelStart: t(`${key}.cancelStart`),
    seconds: t(`${key}.seconds`),
    remaining: (seconds) => t(`${key}.remaining`, { seconds }),
  }
}
