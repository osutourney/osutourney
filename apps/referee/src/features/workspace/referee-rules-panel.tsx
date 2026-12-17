import {
  formatBestOfLabel,
  refereeRulesFacts,
  type FmRules,
  type NodeDraft,
} from "@osutourney/contracts"
import { Button, Panel, SlotChip, Text, Toolbar } from "@osutourney/ui"
import { useMemo } from "react"
import type { RefereeMessageKey } from "../../lib/i18n"

function FreemodValue({ rules, summary }: { rules?: FmRules; summary: string }) {
  if (!rules?.requiredGroups.length) return <>{summary || "—"}</>
  return (
    <span className="ref-rules-fm">
      {rules.requiredGroups.map((group, groupIndex) => (
        <span key={groupIndex} className="ref-rules-fm__group">
          <span className="ref-rules-fm__count">{group.count}×</span>
          {group.anyOf.map((mods, comboIndex) => (
            <span key={`${groupIndex}-${comboIndex}`} className="ref-rules-fm__combo">
              {comboIndex > 0 ? <span className="ref-rules-fm__or">|</span> : null}
              {(mods.length ? mods : ["NM"]).map((mod, modIndex) => (
                <span key={`${mod}-${modIndex}`} className="ref-rules-fm__combo">
                  {modIndex > 0 ? <span className="ref-rules-fm__or">+</span> : null}
                  <SlotChip slot={mod} size="xs" />
                </span>
              ))}
            </span>
          ))}
        </span>
      ))}
      <span className="ref-rules-fm__scope">({rules.scope})</span>
    </span>
  )
}

function orderKey(value: string | undefined): string | undefined {
  if (!value) return undefined
  return value.trim().toLowerCase().replace(/[-\s]+/g, "_")
}

export function RefereeRulesPanel({
  t,
  draft,
  lobbySettings,
  roundSettings,
  editionSettings,
  onSetRules,
  setRulesDisabled,
}: {
  t: (key: RefereeMessageKey) => string
  draft: NodeDraft | null
  lobbySettings?: unknown
  roundSettings?: unknown
  editionSettings?: unknown
  onSetRules?: () => void | Promise<void>
  setRulesDisabled?: boolean
  /** @deprecated use layered settings props */
  rules?: Record<string, unknown>
}) {
  const facts = useMemo(
    () =>
      refereeRulesFacts({
        draft,
        lobbySettings,
        roundSettings,
        editionSettings,
      }),
    [draft, lobbySettings, roundSettings, editionSettings],
  )

  const yn = (value: boolean | undefined) => {
    if (value === undefined) return "—"
    return value ? t("yes") : t("no")
  }

  const draftOrderLabel = (value: string | undefined) => {
    const key = orderKey(value)
    if (!key) return "—"
    if (key === "abba") return t("orderAbba")
    if (key === "abab") return t("orderAbab")
    if (key === "winner_first") return t("orderWinnerFirst")
    if (key === "loser_first") return t("orderLoserFirst")
    if (key === "fixed") return t("orderFixed")
    return value!
  }

  const firstPickLabel = (value: string | undefined) => {
    const key = orderKey(value)
    if (!key) return "—"
    if (key === "roll") return t("firstPickRoll")
    if (key === "red") return t("firstPickRed")
    if (key === "blue") return t("firstPickBlue")
    return value!
  }

  const rollOutcomeLabel = (value: string | undefined) => {
    const key = orderKey(value)
    if (!key) return "—"
    if (key === "winner_chooses") return t("rollWinnerChooses")
    if (key === "winner_chooses_bans") return t("rollWinnerChoosesBans")
    if (key === "winner_chooses_protects") return t("rollWinnerChoosesProtects")
    if (key === "winner_first_pick") return t("rollWinnerFirstPick")
    if (key === "winner_first_ban") return t("rollWinnerFirstBan")
    if (key === "winner_first_protect_ban") return t("rollWinnerFirstProtectBan")
    return value!
  }

  const showDraft = facts.format !== "qualifier" && facts.format !== "play_all"

  return (
    <Panel>
      <Panel.Header>
        <Toolbar style={{ width: "100%", justifyContent: "space-between" }}>
          <Text style={{ fontWeight: 700 }}>{t("rulesTitle")}</Text>
          {onSetRules ? (
            <Button
              size="sm"
              variant="ghost"
              disabled={setRulesDisabled}
              title="!mp set"
              onClick={() => void onSetRules()}
            >
              {t("helperSetRules")}
            </Button>
          ) : null}
        </Toolbar>
      </Panel.Header>
      <Panel.Body>
        <div className="ref-rules-grid">
          <div className="ref-rules-grid__item">
            <span className="ref-rules-grid__label">{t("ruleBestOf")}</span>
            <span className="ref-rules-grid__value">{formatBestOfLabel(facts)}</span>
          </div>
          <div className="ref-rules-grid__item">
            <span className="ref-rules-grid__label">{t("ruleTeamSize")}</span>
            <span className="ref-rules-grid__value">{facts.teamSizeLabel}</span>
          </div>
          <div className="ref-rules-grid__item">
            <span className="ref-rules-grid__label">{t("ruleScoreMode")}</span>
            <span className="ref-rules-grid__value">{facts.scoreModeLabel}</span>
          </div>
          <div className="ref-rules-grid__item">
            <span className="ref-rules-grid__label">{t("ruleBans")}</span>
            <span className="ref-rules-grid__value">{String(facts.bansPerTeam ?? "—")}</span>
          </div>
          <div className="ref-rules-grid__item">
            <span className="ref-rules-grid__label">{t("ruleProtects")}</span>
            <span className="ref-rules-grid__value">{String(facts.protectsPerTeam ?? "—")}</span>
          </div>
          {showDraft ? (
            <>
              <div className="ref-rules-grid__item">
                <span className="ref-rules-grid__label">{t("ruleProtectOrder")}</span>
                <span className="ref-rules-grid__value">{draftOrderLabel(facts.protectOrder)}</span>
              </div>
              <div className="ref-rules-grid__item">
                <span className="ref-rules-grid__label">{t("ruleBanOrder")}</span>
                <span className="ref-rules-grid__value">{draftOrderLabel(facts.banOrder)}</span>
              </div>
              <div className="ref-rules-grid__item">
                <span className="ref-rules-grid__label">{t("ruleFirstPick")}</span>
                <span className="ref-rules-grid__value">{firstPickLabel(facts.firstPick)}</span>
              </div>
              <div className="ref-rules-grid__item ref-rules-grid__item--wide">
                <span className="ref-rules-grid__label">{t("ruleRollOutcome")}</span>
                <span className="ref-rules-grid__value">{rollOutcomeLabel(facts.rollOutcome)}</span>
              </div>
            </>
          ) : null}
          <div className="ref-rules-grid__item">
            <span className="ref-rules-grid__label">{t("ruleDoublePick")}</span>
            <span className="ref-rules-grid__value">{yn(facts.doublePick)}</span>
          </div>
          <div className="ref-rules-grid__item">
            <span className="ref-rules-grid__label">{t("ruleDoubleBan")}</span>
            <span className="ref-rules-grid__value">{yn(facts.doubleBan)}</span>
          </div>
          <div className="ref-rules-grid__item">
            <span className="ref-rules-grid__label">{t("ruleSameModPick")}</span>
            <span className="ref-rules-grid__value">
              {facts.maxSameModPickStreak ?? t("unlimited")}
            </span>
          </div>
          <div className="ref-rules-grid__item">
            <span className="ref-rules-grid__label">{t("ruleSameModBan")}</span>
            <span className="ref-rules-grid__value">
              {facts.maxSameModBanStreak ?? t("unlimited")}
            </span>
          </div>
          <div className="ref-rules-grid__item">
            <span className="ref-rules-grid__label">{t("ruleWarmups")}</span>
            <span className="ref-rules-grid__value">{yn(facts.warmups)}</span>
          </div>
          <div className="ref-rules-grid__item">
            <span className="ref-rules-grid__label">{t("ruleTimeouts")}</span>
            <span className="ref-rules-grid__value">{String(facts.timeoutsPerTeam ?? "—")}</span>
          </div>
          <div className="ref-rules-grid__item">
            <span className="ref-rules-grid__label">{t("ruleTimerProtect")}</span>
            <span className="ref-rules-grid__value">
              {facts.timers.protectSec != null ? `${facts.timers.protectSec}s` : "—"}
            </span>
          </div>
          <div className="ref-rules-grid__item">
            <span className="ref-rules-grid__label">{t("ruleTimerBan")}</span>
            <span className="ref-rules-grid__value">
              {facts.timers.banSec != null ? `${facts.timers.banSec}s` : "—"}
            </span>
          </div>
          <div className="ref-rules-grid__item">
            <span className="ref-rules-grid__label">{t("ruleTimerPick")}</span>
            <span className="ref-rules-grid__value">
              {facts.timers.pickSec != null ? `${facts.timers.pickSec}s` : "—"}
            </span>
          </div>
          <div className="ref-rules-grid__item ref-rules-grid__item--wide">
            <span className="ref-rules-grid__label">{t("ruleFreemod")}</span>
            <span className="ref-rules-grid__value">
              <FreemodValue rules={facts.fmRules} summary={facts.fmSummary} />
            </span>
          </div>
        </div>
      </Panel.Body>
    </Panel>
  )
}
