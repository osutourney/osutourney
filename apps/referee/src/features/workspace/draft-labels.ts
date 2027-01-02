import type { DraftBlockReason } from "@osutourney/rules/match-draft-domain"
import type { DraftSetupLabels, DraftViewLabels, MatchClockLabels } from "@osutourney/ui"
import type { RefereeMessageKey } from "../../lib/i18n"

type Translate = (key: RefereeMessageKey) => string

const BLOCK_KEYS = {
  tiebreaker: "blockTiebreaker",
  unprotectable: "blockUnprotectable",
  unbannable: "blockUnbannable",
  protected: "blockProtected",
  used: "blockUsed",
  doubleBan: "blockDoubleBan",
  banStreak: "blockBanStreak",
  banned: "blockBanned",
  doublePick: "blockDoublePick",
  pickStreak: "blockPickStreak",
} as const satisfies Record<DraftBlockReason, RefereeMessageKey>

export const blockText = (t: Translate, reason: DraftBlockReason | undefined) =>
  reason ? t(BLOCK_KEYS[reason]) : undefined

export function draftViewLabels(t: Translate): DraftViewLabels {
  const team = (key: RefereeMessageKey) => (name: string) => t(key).replace("{team}", name)
  return {
    turn: { protect: team("turnProtect"), ban: team("turnBan"), pick: team("turnPick") },
    turnByResult: (rule) =>
      t(rule.outcome === "winner" ? "starterWinnerOfMap" : "starterLoserOfMap").replace("{map}", String(rule.map)),
    whoStarts: t("whoStartsPhase"),
    whoWon: (slot) => t("whoWonMap").replace("{slot}", slot),
    wins: team("playWins"),
    won: team("playWon"),
    finished: team("draftWon"),
    finishedTie: t("draftTie"),
    noStep: t("draftNoStep"),
    section: {
      protect: t("rundownProtects"),
      ban: t("rundownBans"),
      pick: t("rundownPicks"),
      tiebreaker: t("rundownTiebreaker"),
    },
    secondBans: t("rundownSecondBans"),
    pending: t("rowPending"),
    skipped: t("rowSkipped"),
    awaiting: t("rowAwaiting"),
    edit: (entry) => t("editEntry").replace("{entry}", entry),
    editTitle: t("editEntryTitle"),
    editMap: t("editEntryMap"),
    editWinner: t("editEntryWinner"),
    save: t("editSave"),
    cancel: t("cancel"),
  }
}

export function draftSetupLabels(t: Translate, hasProtects: boolean): DraftSetupLabels {
  return {
    whoWonRoll: t("whoWonRoll"),
    choosePrompt: (team) => t("choosePrompt").replace("{team}", team),
    firstPick: t("choiceFirstPick"),
    firstBan: hasProtects ? t("choiceFirstProtectBan") : t("choiceFirstBan"),
  }
}

export function matchClockLabels(t: Translate): MatchClockLabels {
  return {
    choose: t("clockChoose"),
    startCountdown: t("clockStartCountdown"),
    cancelCountdown: t("clockCancelCountdown"),
    start: t("clockStart"),
    startMap: t("clockStartMap"),
    cancelStart: t("clockCancelStart"),
    seconds: t("clockSeconds"),
    remaining: (seconds) => t("clockRemaining").replace("{seconds}", String(seconds)),
  }
}
