import { type FmRules } from '@osutourney/contracts/mod-score';
import { type NodeDraft } from '@osutourney/contracts/node-draft';
import {
  fmMinModsLabel,
  formatBestOfLabel,
  refereeRulesFacts,
} from '@osutourney/contracts/referee-rules-facts';
import { Button, Panel, Section, SlotChip, Text, Toolbar } from "@osutourney/ui"
import { useMemo, type ReactNode } from "react"
import type { RefereeMessageKey } from "../../lib/i18n"

function FreemodValue({ rules, summary }: { rules?: FmRules; summary: string }) {
  if (!rules?.requiredGroups.length) return <>{summary || "—"}</>
  return (
    <span className="ref-rules-fm">
      {rules.minMods ? <span className="ref-rules-fm__group">{fmMinModsLabel(rules)}</span> : null}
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
    if (key === "higher_seed_chooses") return t("rollHigherSeedChooses")
    return value!
  }

  const showDraft = facts.format !== "qualifier" && facts.format !== "play_all"
  const seconds = (value: number | null | undefined) => (value != null ? `${value}s` : "—")

  type Fact = { key: string; label: string; value: ReactNode; wide?: boolean }
  // What a referee needs at a glance during the match; the rest folds under "More rules".
  const core: Fact[] = [
    { key: "bestOf", label: t("ruleBestOf"), value: formatBestOfLabel(facts) },
    { key: "teamSize", label: t("ruleTeamSize"), value: facts.teamSizeLabel },
    { key: "scoreMode", label: t("ruleScoreMode"), value: facts.scoreModeLabel },
    { key: "bans", label: t("ruleBans"), value: String(facts.bansPerTeam ?? "—") },
    { key: "protects", label: t("ruleProtects"), value: String(facts.protectsPerTeam ?? "—") },
    ...(facts.lineupTiers ? [{ key: "lineupTiers", label: t("ruleLineupTiers"), value: facts.lineupTiers }] : []),
    ...(showDraft && facts.tierBan
      ? [{ key: "tierBan", label: t("ruleTierBan"), value: `${facts.tierBan.perTeam}×${facts.tierBan.tier}` }]
      : []),
    ...(showDraft && facts.blindProtects
      ? [{ key: "blindProtects", label: t("ruleBlindProtects"), value: t("yes") }]
      : []),
    ...(showDraft
      ? [
          { key: "firstPick", label: t("ruleFirstPick"), value: firstPickLabel(facts.firstPick) },
          { key: "roll", label: t("ruleRollOutcome"), value: rollOutcomeLabel(facts.rollOutcome), wide: true },
        ]
      : []),
    {
      key: "freemod",
      label: t("ruleFreemod"),
      value: <FreemodValue rules={facts.fmRules} summary={facts.fmSummary} />,
      wide: true,
    },
  ]
  const more: Fact[] = [
    ...(showDraft
      ? [
          { key: "protectOrder", label: t("ruleProtectOrder"), value: draftOrderLabel(facts.protectOrder) },
          { key: "banOrder", label: t("ruleBanOrder"), value: draftOrderLabel(facts.banOrder) },
        ]
      : []),
    { key: "doublePick", label: t("ruleDoublePick"), value: yn(facts.doublePick) },
    { key: "doubleBan", label: t("ruleDoubleBan"), value: yn(facts.doubleBan) },
    { key: "sameModPick", label: t("ruleSameModPick"), value: facts.maxSameModPickStreak ?? t("unlimited") },
    { key: "sameModBan", label: t("ruleSameModBan"), value: facts.maxSameModBanStreak ?? t("unlimited") },
    { key: "warmups", label: t("ruleWarmups"), value: yn(facts.warmups) },
    { key: "timeouts", label: t("ruleTimeouts"), value: String(facts.timeoutsPerTeam ?? "—") },
    { key: "timerProtect", label: t("ruleTimerProtect"), value: seconds(facts.timers.protectSec) },
    { key: "timerBan", label: t("ruleTimerBan"), value: seconds(facts.timers.banSec) },
    { key: "timerPick", label: t("ruleTimerPick"), value: seconds(facts.timers.pickSec) },
  ]
  const grid = (items: Fact[]) => (
    <div className="ref-rules-grid">
      {items.map((item) => (
        <div key={item.key} className={item.wide ? "ref-rules-grid__item ref-rules-grid__item--wide" : "ref-rules-grid__item"}>
          <span className="ref-rules-grid__label">{item.label}</span>
          <span className="ref-rules-grid__value">{item.value}</span>
        </div>
      ))}
    </div>
  )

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
        {grid(core)}
        <Section flat collapsible defaultOpen={false} title={t("rulesMore")} className="ref-rules-more">
          {grid(more)}
        </Section>
      </Panel.Body>
    </Panel>
  )
}
