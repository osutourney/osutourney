"use client"

import { type FmRules } from '@osutourney/contracts/fm-rules';
import { type NodeDraft } from '@osutourney/rules/node-draft';
import {
  fmMinModsLabel,
  formatBestOfLabel,
  refereeRulesFacts,
  type RefereeRulesFacts,
} from '@osutourney/rules/referee-rules-facts';
import { SlotChip, Text } from "@osutourney/ui"
import { useMemo, type ReactNode } from "react"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

type FactItem = { label: string; value: ReactNode; wide?: boolean }

function secLabel(value: number | undefined): string {
  return value != null ? `${value}s` : "—"
}

function minLabel(seconds: number | undefined): string {
  if (seconds == null) return "—"
  if (seconds < 60) return `${seconds}s`
  const mins = Math.round((seconds / 60) * 10) / 10
  return `${mins}m`
}

function orderKey(value: string | undefined): string | undefined {
  if (!value) return undefined
  return value.trim().toLowerCase().replace(/[-\s]+/g, "_")
}

function hasDraft(format: string | undefined): boolean {
  return format !== "qualifier" && format !== "play_all"
}

function FreemodValue({
  rules,
  summary,
  slotColors,
}: {
  rules?: FmRules
  summary: string
  slotColors?: Record<string, string> | null
}) {
  if (!rules?.requiredGroups.length) return <>{summary || "—"}</>
  return (
    <span className="referee-rules-strip__fm">
      {rules.minMods ? <span className="referee-rules-strip__fm-group">{fmMinModsLabel(rules)}</span> : null}
      {rules.requiredGroups.map((group, groupIndex) => (
        <span key={groupIndex} className="referee-rules-strip__fm-group">
          <span className="referee-rules-strip__fm-count">{group.count}×</span>
          {group.anyOf.map((mods, comboIndex) => (
            <span key={`${groupIndex}-${comboIndex}`} className="referee-rules-strip__fm-combo">
              {comboIndex > 0 ? (
                <span className="referee-rules-strip__fm-or" aria-hidden>
                  |
                </span>
              ) : null}
              {(mods.length ? mods : ["NM"]).map((mod, modIndex) => (
                <span key={`${mod}-${modIndex}`} className="referee-rules-strip__fm-combo">
                  {modIndex > 0 ? (
                    <span className="referee-rules-strip__fm-or" aria-hidden>
                      +
                    </span>
                  ) : null}
                  <SlotChip slot={mod} colors={slotColors} size="xs" />
                </span>
              ))}
            </span>
          ))}
        </span>
      ))}
      <span className="referee-rules-strip__fm-scope">({rules.scope})</span>
    </span>
  )
}

/** Inline rules strip: everything a referee needs mid-match — no Settings detour. */
export function RefereeRulesStrip({
  draft,
  lobbySettings,
  roundSettings,
  editionSettings,
  mappoolRules,
  facts: factsProp,
  slotColors,
  bare = false,
}: {
  draft?: NodeDraft | null
  lobbySettings?: unknown
  roundSettings?: unknown
  editionSettings?: unknown
  mappoolRules?: unknown
  facts?: RefereeRulesFacts
  /** Edition map-slot palette (NM/HD/…). */
  slotColors?: Record<string, string> | null
  /** Inside a disclosure that already names the block. */
  bare?: boolean
}) {
  const { t } = useSiteI18n()
  const facts = useMemo(
    () =>
      factsProp ??
      refereeRulesFacts({
        draft,
        lobbySettings,
        roundSettings,
        editionSettings,
        mappoolRules,
      }),
    [factsProp, draft, lobbySettings, roundSettings, editionSettings, mappoolRules],
  )

  const showDraft = hasDraft(facts.format)

  const yn = (value: boolean | undefined) => {
    if (value === undefined) return "—"
    return value ? t("dashboard:common.yes") : t("dashboard:common.no")
  }

  const formatLabel = (value: string | undefined) => {
    if (!value) return "—"
    if (value === "team_match") return t("dashboard:rules.formatTeam")
    if (value === "qualifier") return t("dashboard:rules.formatQualifier")
    if (value === "play_all") return t("dashboard:rules.formatPlayAll")
    return value
  }

  const lineupLabel = (value: string | undefined) => {
    if (!value) return "—"
    if (value === "strict") return t("dashboard:rules.lineupStrict")
    if (value === "flexible") return t("dashboard:rules.lineupFlexible")
    return value
  }

  const draftOrderLabel = (value: string | undefined) => {
    const key = orderKey(value)
    if (!key) return "—"
    const translated = t(`dashboard:ruleExtras.order.${key}`)
    return translated.includes("ruleExtras.order") ? value! : translated
  }

  const rollOutcomeLabel = (value: string | undefined) => {
    const key = orderKey(value)
    if (!key) return "—"
    const translated = t(`dashboard:ruleExtras.rollOutcome.${key}`)
    return translated.includes("ruleExtras.rollOutcome") ? value! : translated
  }

  const firstPickLabel = (value: string | undefined) => {
    const key = orderKey(value)
    if (!key) return "—"
    if (key === "roll") return "Roll"
    if (key === "red") return t("dashboard:lobby.sideRed")
    if (key === "blue") return t("dashboard:lobby.sideBlue")
    return value!
  }

  const matchItems: FactItem[] = [
    { label: t("dashboard:referee.rules.format"), value: formatLabel(facts.format) },
    ...(showDraft
      ? [{ label: t("dashboard:referee.rules.bestOf"), value: formatBestOfLabel(facts) }]
      : []),
    { label: t("dashboard:referee.rules.teamSize"), value: facts.teamSizeLabel },
    { label: t("dashboard:referee.rules.lineup"), value: lineupLabel(facts.lineupMode) },
    ...(facts.lineupTiers
      ? [{ label: t("dashboard:referee.rules.lineupTiers"), value: facts.lineupTiers }]
      : []),
    { label: t("dashboard:referee.rules.scoreMode"), value: facts.scoreModeLabel },
    { label: t("dashboard:referee.rules.teamMode"), value: facts.teamModeLabel },
    { label: t("dashboard:referee.rules.winCondition"), value: facts.winConditionLabel },
    ...(facts.mpExtraSlots != null
      ? [
          {
            label: t("dashboard:referee.rules.extraSlots"),
            value: String(facts.mpExtraSlots),
          },
        ]
      : []),
  ]

  const draftItems: FactItem[] = showDraft
    ? [
        { label: t("dashboard:referee.rules.protects"), value: facts.protectsPerTeam ?? "—" },
        { label: t("dashboard:referee.rules.bans"), value: facts.bansPerTeam ?? "—" },
        {
          label: t("dashboard:referee.rules.protectOrder"),
          value: draftOrderLabel(facts.protectOrder),
        },
        { label: t("dashboard:referee.rules.banOrder"), value: draftOrderLabel(facts.banOrder) },
        {
          label: t("dashboard:referee.rules.firstPick"),
          value: firstPickLabel(facts.firstPick),
        },
        {
          label: t("dashboard:referee.rules.rollOutcome"),
          value: rollOutcomeLabel(facts.rollOutcome),
        },
        ...(facts.blindProtects
          ? [{ label: t("dashboard:referee.rules.blindProtects"), value: yn(true) }]
          : []),
        ...(facts.tierBan
          ? [{
              label: t("dashboard:referee.rules.tierBan"),
              value: `${facts.tierBan.perTeam}×${facts.tierBan.tier}`,
            }]
          : []),
        ...(facts.secondBan
          ? [{
              label: t("dashboard:referee.rules.secondBan"),
              value: t("dashboard:referee.rules.secondBanValue", {
                count: facts.secondBan.bansPerTeam,
                after: facts.secondBan.afterPicks,
                starter: t(`dashboard:ruleExtras.secondBanStarter.${facts.secondBan.first}`),
              }),
            }]
          : []),
        ...(facts.doublePick != null
          ? [{ label: t("dashboard:referee.rules.doublePick"), value: yn(facts.doublePick) }]
          : []),
        ...(facts.doubleBan != null
          ? [{ label: t("dashboard:referee.rules.doubleBan"), value: yn(facts.doubleBan) }]
          : []),
        {
          label: t("dashboard:referee.rules.sameModPick"),
          value: facts.maxSameModPickStreak ?? t("dashboard:ruleExtras.unlimited"),
        },
        {
          label: t("dashboard:referee.rules.sameModBan"),
          value: facts.maxSameModBanStreak ?? t("dashboard:ruleExtras.unlimited"),
        },
        { label: t("dashboard:referee.rules.warmups"), value: yn(facts.warmups) },
        { label: t("dashboard:referee.rules.optionalTb"), value: yn(facts.optionalTb) },
        {
          label: t("dashboard:referee.rules.maxAborts"),
          value: facts.maxAbortsPerMap ?? "—",
        },
        {
          label: t("dashboard:referee.rules.timeouts"),
          value: facts.timeoutsPerTeam ?? "—",
        },
        ...(facts.fmRules && facts.fmSummary !== "—"
          ? [
              {
                label: t("dashboard:referee.rules.fm"),
                wide: true,
                value: (
                  <FreemodValue
                    rules={facts.fmRules}
                    summary={facts.fmSummary}
                    slotColors={slotColors}
                  />
                ),
              },
            ]
          : []),
      ]
    : [
        { label: t("dashboard:referee.rules.warmups"), value: yn(facts.warmups) },
        {
          label: t("dashboard:referee.rules.maxAborts"),
          value: facts.maxAbortsPerMap ?? "—",
        },
        {
          label: t("dashboard:referee.rules.timeouts"),
          value: facts.timeoutsPerTeam ?? "—",
        },
        ...(facts.fmRules && facts.fmSummary !== "—"
          ? [
              {
                label: t("dashboard:referee.rules.fm"),
                wide: true,
                value: (
                  <FreemodValue
                    rules={facts.fmRules}
                    summary={facts.fmSummary}
                    slotColors={slotColors}
                  />
                ),
              },
            ]
          : []),
      ]

  const timerItems: FactItem[] = [
    ...(showDraft
      ? [
          {
            label: t("dashboard:referee.rules.timerProtect"),
            value: secLabel(facts.timers.protectSec),
          },
          { label: t("dashboard:referee.rules.timerBan"), value: secLabel(facts.timers.banSec) },
          { label: t("dashboard:referee.rules.timerPick"), value: secLabel(facts.timers.pickSec) },
        ]
      : []),
    { label: t("dashboard:referee.rules.timerJoin"), value: secLabel(facts.timers.joinSec) },
    {
      label: t("dashboard:referee.rules.timerTimeout"),
      value: secLabel(facts.timers.timeoutSec),
    },
    {
      label: t("dashboard:referee.rules.timerAbort"),
      value: secLabel(facts.timers.abortGraceSec),
    },
    ...(facts.warmups !== false
      ? [
          {
            label: t("dashboard:referee.rules.timerWarmupVote"),
            value: secLabel(facts.timers.warmupVoteSec),
          },
          {
            label: t("dashboard:referee.rules.timerWarmupPick"),
            value: secLabel(facts.timers.warmupPickSec),
          },
        ]
      : []),
    ...(facts.timers.lineupLockSec != null
      ? [
          {
            label: t("dashboard:referee.rules.lineupLock"),
            value: minLabel(facts.timers.lineupLockSec),
          },
        ]
      : []),
    ...(facts.timers.lateBanSec != null && showDraft
      ? [
          {
            label: t("dashboard:referee.rules.lateBan"),
            value: minLabel(facts.timers.lateBanSec),
          },
        ]
      : []),
    ...(facts.timers.autoForfeitSec != null
      ? [
          {
            label: t("dashboard:referee.rules.autoForfeit"),
            value: minLabel(facts.timers.autoForfeitSec),
          },
        ]
      : []),
  ]

  return (
    <div className="referee-rules-strip" role="region" aria-label={t("dashboard:referee.rules.title")}>
      {bare ? null : (
      <div className="referee-rules-strip__head">
        <Text className="referee-rules-strip__title">{t("dashboard:referee.rules.title")}</Text>
        <Text muted className="referee-rules-strip__hint">
          {t("dashboard:referee.rules.hint")}
        </Text>
      </div>
      )}

      <RulesSection title={t("dashboard:referee.rules.sectionMatch")} items={matchItems} />
      <RulesSection
        title={
          showDraft
            ? t("dashboard:referee.rules.sectionDraft")
            : t("dashboard:referee.rules.sectionLobby")
        }
        items={draftItems}
      />
      <RulesSection title={t("dashboard:referee.rules.sectionTimers")} items={timerItems} />
    </div>
  )
}

/** A rule the edition does not set is left out: a wall of dashes hides the ones it does. */
function RulesSection({ title, items: all }: { title: string; items: FactItem[] }) {
  const items = all.filter((item) => item.value !== "—")
  if (items.length === 0) return null
  return (
    <div className="referee-rules-strip__section">
      <Text className="referee-rules-strip__section-title">{title}</Text>
      <div className="referee-rules-strip__grid">
        {items.map((item) => (
          <div
            key={item.label}
            className={
              item.wide ? "referee-rules-strip__item referee-rules-strip__item--wide" : "referee-rules-strip__item"
            }
          >
            <span className="referee-rules-strip__label">{item.label}</span>
            <span className="referee-rules-strip__value">{item.value}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
