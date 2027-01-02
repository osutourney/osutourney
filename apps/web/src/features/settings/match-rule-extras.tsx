"use client"

import { secondBanFirstSchema } from "@osutourney/contracts/competition"
import { NumberStepper, Stack, Switch, Text } from "@osutourney/ui"
import { EntitySelect } from "@/components/entity-select"
import { FormField } from "@/components/form-field"
import { SettingsGrid, SettingsSwitchRow } from "@/features/settings/settings-card"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { RollOutcomeField } from "@/components/roll-outcome-field"
import { type RuleExtras } from "@/lib/rule-extras"

const ORDERS = ["abba", "abab", "winner_first", "loser_first", "fixed"] as const
const NO_TIER_BAN = "none"
const TEAM_MODES = ["HeadToHead", "TagCoop", "TeamVs", "TagTeamVs"] as const
const WIN_CONDITIONS = ["Score", "Accuracy", "Combo", "ScoreV2"] as const

/** Warmups on/off: with it on, teams can vote for and pick warmups at the start of the match. */
export function WarmupsSwitch({ value, onChange }: { value: boolean; onChange: (next: boolean) => void }) {
  const { t } = useSiteI18n()
  return (
    <SettingsSwitchRow
      title={t("dashboard:ruleExtras.warmups")}
      description={t("dashboard:ruleExtras.warmupsHint")}
      control={<Switch checked={value} onCheckedChange={onChange} aria-label={t("dashboard:ruleExtras.warmups")} />}
    />
  )
}

/** Referee-sheet extras for the edition defaults and rounds: draft flags, timers, roll and `!mp` settings. */
export function MatchRuleExtras({
  value,
  onChange,
  withWarmups = true,
  withWinCondition = true,
  withRollOutcome = true,
  showDraft = true,
  showSoftTimers = true,
  showMp = true,
  showSameModStreaks = true,
  showSpecialRules = true,
  tiers = [],
  headings = true,
  bansPerTeam = 0,
  protectsPerTeam = 0,
}: {
  value: RuleExtras
  onChange: (next: RuleExtras) => void
  /** The edition Rules tab shows the warmups toggle inside its own grid. */
  withWarmups?: boolean
  /** The edition Rules tab shows the win condition inside its own grid. */
  withWinCondition?: boolean
  /** The edition Rules tab shows roll outcome next to bans/protects. */
  withRollOutcome?: boolean
  /** Protect/ban order (+ optional same-mod streaks). */
  showDraft?: boolean
  /** Lineup lock / late ban / forfeit-due notices (minutes). */
  showSoftTimers?: boolean
  /** Bancho `!mp` team mode, win condition, extra slots. */
  showMp?: boolean
  /** Same-mod streak limits (advanced; Spodai sheets rarely expose these). */
  showSameModStreaks?: boolean
  /** Blind protects and tier bans. */
  showSpecialRules?: boolean
  /** Tiers of the edition: without them there is no tier ban to offer. */
  tiers?: readonly string[]
  /** Section headings inside this block (turn off when the parent already titles the section). */
  headings?: boolean
  /** Used to filter roll outcomes when `withRollOutcome` is true. */
  bansPerTeam?: number
  protectsPerTeam?: number
}) {
  const { t } = useSiteI18n()
  const patch = (partial: Partial<RuleExtras>) => onChange({ ...value, ...partial })
  const orderOptions = ORDERS.map((order) => ({ value: order, label: t(`dashboard:ruleExtras.order.${order}`) }))
  const orderHelp = ORDERS.map((order) => ({
    label: t(`dashboard:ruleExtras.order.${order}`),
    description: t(`dashboard:ruleExtras.orderHelp.${order}`),
  }))
  const named = (items: readonly string[]) => items.map((item) => ({ value: item, label: item }))
  const tierNames = value.tierBan && !tiers.includes(value.tierBan) ? [...tiers, value.tierBan] : tiers

  return (
    <Stack spacing="loose">
      {withWarmups ? <WarmupsSwitch value={value.warmups} onChange={(warmups) => patch({ warmups })} /> : null}

      {showDraft ? (
        <>
          {headings ? <Text style={{ fontWeight: 600 }}>{t("dashboard:ruleExtras.draftTitle")}</Text> : null}
          <SettingsGrid columns={2}>
            <FormField
              label={t("dashboard:ruleExtras.protectOrder")}
              description={t("dashboard:ruleExtras.protectOrderHint")}
              optionsHelp={orderHelp}
            >
              <EntitySelect
                value={value.protectOrder}
                onValueChange={(next) => next && patch({ protectOrder: next })}
                options={orderOptions}
              />
            </FormField>
            <FormField
              label={t("dashboard:ruleExtras.banOrder")}
              description={t("dashboard:ruleExtras.banOrderHint")}
              optionsHelp={orderHelp}
            >
              <EntitySelect
                value={value.banOrder}
                onValueChange={(next) => next && patch({ banOrder: next })}
                options={orderOptions}
              />
            </FormField>
            <SettingsSwitchRow
              title={t("dashboard:ruleExtras.doublePick")}
              description={t("dashboard:ruleExtras.doublePickHint")}
              control={
                <Switch
                  checked={value.doublePick}
                  onCheckedChange={(doublePick) => patch({ doublePick })}
                  aria-label={t("dashboard:ruleExtras.doublePick")}
                />
              }
            />
            <SettingsSwitchRow
              title={t("dashboard:ruleExtras.doubleBan")}
              description={t("dashboard:ruleExtras.doubleBanHint")}
              control={
                <Switch
                  checked={value.doubleBan}
                  onCheckedChange={(doubleBan) => patch({ doubleBan })}
                  aria-label={t("dashboard:ruleExtras.doubleBan")}
                />
              }
            />
            {showSpecialRules ? (
              <>
                <SettingsSwitchRow
                  title={t("dashboard:ruleExtras.blindProtects")}
                  description={t("dashboard:ruleExtras.blindProtectsHint")}
                  control={
                    <Switch
                      checked={value.blindProtects}
                      onCheckedChange={(blindProtects) => patch({ blindProtects })}
                      aria-label={t("dashboard:ruleExtras.blindProtects")}
                    />
                  }
                />
                {tierNames.length > 0 ? (
                  <FormField
                    label={t("dashboard:ruleExtras.tierBan")}
                    description={t("dashboard:ruleExtras.tierBanHint")}
                  >
                    <EntitySelect
                      value={value.tierBan || NO_TIER_BAN}
                      onValueChange={(next) => patch({ tierBan: !next || next === NO_TIER_BAN ? "" : next })}
                      options={[
                        { value: NO_TIER_BAN, label: t("dashboard:ruleExtras.tierBanNone") },
                        ...named(tierNames),
                      ]}
                    />
                  </FormField>
                ) : null}
                {value.tierBan ? (
                  <FormField label={t("dashboard:ruleExtras.tierBansPerTeam")}>
                    <NumberStepper
                      min={1}
                      max={4}
                      aria-label={t("dashboard:ruleExtras.tierBansPerTeam")}
                      value={value.tierBansPerTeam}
                      onChange={(tierBansPerTeam) => patch({ tierBansPerTeam })}
                    />
                  </FormField>
                ) : null}
              </>
            ) : null}
            {showSpecialRules ? (
              <>
                <SettingsSwitchRow
                  title={t("dashboard:ruleExtras.secondBan")}
                  description={t("dashboard:ruleExtras.secondBanHint")}
                  control={
                    <Switch
                      checked={value.secondBan}
                      onCheckedChange={(secondBan) => patch({ secondBan })}
                      aria-label={t("dashboard:ruleExtras.secondBan")}
                    />
                  }
                />
                {value.secondBan ? (
                  <>
                    <FormField label={t("dashboard:ruleExtras.secondBanAfter")}>
                      <NumberStepper
                        min={1}
                        max={12}
                        aria-label={t("dashboard:ruleExtras.secondBanAfter")}
                        value={value.secondBanAfter}
                        onChange={(secondBanAfter) => patch({ secondBanAfter })}
                      />
                    </FormField>
                    <FormField label={t("dashboard:ruleExtras.secondBanCount")}>
                      <NumberStepper
                        min={1}
                        max={4}
                        aria-label={t("dashboard:ruleExtras.secondBanCount")}
                        value={value.secondBanCount}
                        onChange={(secondBanCount) => patch({ secondBanCount })}
                      />
                    </FormField>
                    <FormField label={t("dashboard:ruleExtras.secondBanFirst")}>
                      <EntitySelect
                        value={value.secondBanFirst}
                        onValueChange={(next) => next && patch({ secondBanFirst: next as RuleExtras["secondBanFirst"] })}
                        options={secondBanFirstSchema.options.map((option) => ({
                          value: option,
                          label: t(`dashboard:ruleExtras.secondBanStarter.${option}`),
                        }))}
                      />
                    </FormField>
                  </>
                ) : null}
              </>
            ) : null}
            {showSameModStreaks ? (
              <>
                <FormField
                  label={t("dashboard:ruleExtras.maxSameModPickStreak")}
                  description={t("dashboard:ruleExtras.maxSameModPickHint")}
                >
                  <NumberStepper
                    min={0}
                    value={value.maxSameModPickStreak}
                    onChange={(next) => patch({ maxSameModPickStreak: next })}
                    placeholder={t("dashboard:ruleExtras.unlimited")}
                  />
                </FormField>
                <FormField
                  label={t("dashboard:ruleExtras.maxSameModBanStreak")}
                  description={t("dashboard:ruleExtras.maxSameModBanHint")}
                >
                  <NumberStepper
                    min={0}
                    value={value.maxSameModBanStreak}
                    onChange={(next) => patch({ maxSameModBanStreak: next })}
                    placeholder={t("dashboard:ruleExtras.unlimited")}
                  />
                </FormField>
              </>
            ) : null}
          </SettingsGrid>
        </>
      ) : null}

      {withRollOutcome ? (
        <RollOutcomeField
          bansPerTeam={bansPerTeam}
          protectsPerTeam={protectsPerTeam}
          value={value.rollOutcome}
          onChange={(rollOutcome) => patch({ rollOutcome })}
        />
      ) : null}

      {showSoftTimers ? (
        <>
          {headings ? <Text style={{ fontWeight: 600 }}>{t("dashboard:ruleExtras.timersTitle")}</Text> : null}
          <SettingsGrid columns={2}>
            <FormField
              label={t("dashboard:ruleExtras.lineupLockMin")}
              description={t("dashboard:ruleExtras.lineupLockHint")}
            >
              <NumberStepper min={0} value={value.lineupLockMin} onChange={(next) => patch({ lineupLockMin: next })} />
            </FormField>
            <FormField
              label={t("dashboard:ruleExtras.lateBanMin")}
              description={t("dashboard:ruleExtras.lateBanHint")}
            >
              <NumberStepper min={0} value={value.lateBanMin} onChange={(next) => patch({ lateBanMin: next })} />
            </FormField>
            <FormField
              label={t("dashboard:ruleExtras.autoForfeitMin")}
              description={t("dashboard:ruleExtras.autoForfeitHint")}
            >
              <NumberStepper min={0} value={value.autoForfeitMin} onChange={(next) => patch({ autoForfeitMin: next })} />
            </FormField>
          </SettingsGrid>
        </>
      ) : null}

      {showMp ? (
        <>
          {headings ? <Text style={{ fontWeight: 600 }}>{t("dashboard:ruleExtras.mpTitle")}</Text> : null}
          <SettingsGrid columns={2}>
            <FormField
              label={t("dashboard:ruleExtras.teamMode")}
              description={t("dashboard:ruleExtras.teamModeHint")}
              optionsHelp={TEAM_MODES.map((mode) => ({
                label: mode,
                description: t(`dashboard:ruleExtras.teamModeHelp.${mode}`),
              }))}
            >
              <EntitySelect
                value={value.mpTeamMode}
                onValueChange={(next) => next && patch({ mpTeamMode: next })}
                options={named(TEAM_MODES)}
              />
            </FormField>
            {withWinCondition ? (
              <FormField
                label={t("dashboard:ruleExtras.winCondition")}
                description={t("dashboard:ruleExtras.winConditionHint")}
                optionsHelp={WIN_CONDITIONS.map((condition) => ({
                  label: condition,
                  description: t(`dashboard:ruleExtras.winConditionHelp.${condition}`),
                }))}
              >
                <EntitySelect
                  value={value.mpWinCondition}
                  onValueChange={(next) => next && patch({ mpWinCondition: next })}
                  options={named(WIN_CONDITIONS)}
                />
              </FormField>
            ) : null}
            <FormField
              label={t("dashboard:ruleExtras.extraSlots")}
              description={t("dashboard:ruleExtras.extraSlotsHint")}
            >
              <NumberStepper min={0} value={value.mpExtraSlots} onChange={(next) => patch({ mpExtraSlots: next })} />
            </FormField>
          </SettingsGrid>
        </>
      ) : null}
    </Stack>
  )
}
