"use client"

import { buildFormatPreset } from '@osutourney/rules/format-presets';
import { ROSTER_METRICS } from '@osutourney/contracts/roster-rules';
import { bwsRank, rosterRulesProblems } from '@osutourney/rules/roster-rules';
import {
  Button,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  Input,
  Panel,
  Segmented,
  Stack,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { IconAdjustments, IconChevronDown, IconPlus, IconStairs, IconTrash } from "@tabler/icons-react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useEffect, useMemo, useState, type ReactNode } from "react"
import { DateField, DateTimeField } from "@/components/datetime-range-field"
import { FormField } from "@/components/form-field"
import { useNotify } from "@/components/notify/toast"
import { patchEdition } from "@/lib/dashboard-api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import {
  sameDraft,
  SettingsCard,
  SettingsGrid,
  SettingsSaveBar,
  SettingsToggle,
} from "@/features/settings/settings-card"
import { asRecord } from "@/lib/format-record"
import "./roster-tab.css"
import {
  rosterRulesDraftFrom,
  rosterRulesFromDraft,
  tierDraftFrom,
  type RosterRulesDraft,
  type TierDraft,
} from "@/lib/roster-rules-draft"
import { fromTimezoneInputValue, resolveTournamentTimezone, toTimezoneInputValue } from "@/lib/tournament-timezone"
import { patchedEditionSettings, readEditionSettings as readStoredEditionSettings } from "@osutourney/contracts/stored-edition-settings"

type Row = Record<string, unknown>

const EMPTY_TIER: TierDraft = { name: "", from: "", to: "", teamMin: "", teamMax: "", mapMin: "", mapMax: "" }

/** Settings → Team balance (tiers and BWS): how strong each player is and what every team has to be made of. */
export function RosterTab({ edition, tournament, editionId }: { edition: Row; tournament: Row; editionId: string }) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const qc = useQueryClient()
  const settings = edition.settings
  const clockTz = resolveTournamentTimezone(tournament.settings, settings)
  const base = useMemo(
    () => rosterRulesDraftFrom(settings, (iso) => toTimezoneInputValue(iso, clockTz)),
    [settings, clockTz],
  )
  const [draft, setDraft] = useState<RosterRulesDraft>(base)
  useEffect(() => setDraft(base), [base])
  const patch = (partial: Partial<RosterRulesDraft>) => setDraft((current) => ({ ...current, ...partial }))
  const patchTier = (index: number, partial: Partial<TierDraft>) =>
    patch({ tiers: draft.tiers.map((tier, i) => (i === index ? { ...tier, ...partial } : tier)) })

  const result = rosterRulesFromDraft(draft, (value) => fromTimezoneInputValue(value, clockTz))
  const teamSize = Number(edition.teamSize ?? edition.team_size) || 1
  const problems = result.ok && result.rules
    ? rosterRulesProblems(result.rules, { teamSize, teamRoster: Number(edition.teamRoster ?? edition.team_roster) || teamSize })
    : []
  const errorText = result.ok ? null : t(`dashboard:rosterRules.error.${result.error}`, { tier: result.tier ?? "" })

  const save = useMutation({
    mutationFn: async () => {
      if (!result.ok) throw new Error(errorText ?? "")
      const current = readStoredEditionSettings(settings)
      const matchRules = asRecord(current.match_rules) ?? {}
      const matchDraft = asRecord(matchRules.draft) ?? {}
      const bannedTier = asRecord(matchDraft.tierBan)?.tier
      // A ban of a tier that is gone would leave the draft waiting for players nobody has.
      const orphanBan = bannedTier != null && !result.rules?.tiers.some((tier) => tier.name === bannedTier)
      await patchEdition(editionId, {
        settings: patchedEditionSettings(settings, {
          rosterRules: result.rules,
          ...(orphanBan ? { match_rules: { ...matchRules, draft: { ...matchDraft, tierBan: null } } } : {}),
        }),
      })
    },
    onSuccess: () => {
      notify.success(t("dashboard:rosterRules.saved"))
      void qc.invalidateQueries({ queryKey: ["dash-edition", editionId] })
      void qc.invalidateQueries({ queryKey: ["players", editionId] })
    },
    onError: (error) => notify.error(error),
  })

  const numberField = (index: number, key: Exclude<keyof TierDraft, "name">, label: string, placeholder: string, hint?: string) => (
    <FormField label={label} description={hint}>
      <Input
        inputMode="decimal"
        aria-label={label}
        value={draft.tiers[index]![key]}
        placeholder={placeholder}
        onChange={(event) => patchTier(index, { [key]: event.target.value })}
      />
    </FormField>
  )
  const noLimit = t("dashboard:rosterRules.noLimit")

  // What the BWS settings do to a sample player, so that nobody has to read the formula.
  const sample = 10000
  const config = {
    base: Number(draft.bwsBase),
    exponent: Number(draft.bwsExponent),
    badgesSince: null,
    maxRank: null,
  }
  const examples = config.base > 0 && config.base <= 1 && config.exponent > 0
    ? [1, 3, 5].map((badges) => ({ badges, rank: bwsRank(sample, badges, config) }))
    : []

  /** "1 – 5,000 · per team: max 1", the tier in one line. */
  const summaryOf = (tier: TierDraft) => {
    const limits = (min: string, max: string) =>
      [
        min && t("dashboard:rosterRules.summaryMin", { count: min }),
        max && t("dashboard:rosterRules.summaryMax", { count: max }),
      ].filter(Boolean).join(", ")
    const team = limits(tier.teamMin, tier.teamMax)
    const map = limits(tier.mapMin, tier.mapMax)
    return [
      `${t(`dashboard:rosterRules.metrics.${draft.metric}`)}: ${tier.from || noLimit} – ${tier.to || noLimit}`,
      team && t("dashboard:rosterRules.summaryTeam", { limits: team }),
      map && t("dashboard:rosterRules.summaryMap", { limits: map }),
    ].filter(Boolean).join(" · ")
  }

  const advanced = (children: ReactNode, label = t("dashboard:rosterRules.advanced")) => (
    <Collapsible>
      <CollapsibleTrigger className="roster-tab__more">
        <IconAdjustments size={16} aria-hidden />
        {label}
        <IconChevronDown size={16} className="roster-tab__chevron" aria-hidden />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="roster-tab__more-body">{children}</div>
      </CollapsibleContent>
    </Collapsible>
  )

  return (
    <Stack>
      <Text muted>{t("dashboard:rosterRules.optional")}</Text>

      <SettingsCard level="optional" title={t("dashboard:rosterRules.tiersTitle")} description={t("dashboard:rosterRules.tiersHint")}>
        <Stack spacing="loose">
          {draft.tiers.length === 0 ? <Text muted>{t("dashboard:rosterRules.noTiers")}</Text> : null}
          {draft.tiers.length > 0 ? (
            <FormField
              label={t("dashboard:rosterRules.metric")}
              optionsHelp={ROSTER_METRICS.map((metric) => ({
                label: t(`dashboard:rosterRules.metrics.${metric}`),
                description: t(`dashboard:rosterRules.metricHelp.${metric}`),
              }))}
            >
              <Segmented
                aria-label={t("dashboard:rosterRules.metric")}
                value={draft.metric}
                onValueChange={(metric) => patch({ metric, ...(metric === "bws" ? { useBws: true } : {}) })}
                options={ROSTER_METRICS.map((metric) => ({ value: metric, label: t(`dashboard:rosterRules.metrics.${metric}`) }))}
              />
            </FormField>
          ) : null}
          {draft.tiers.map((tier, index) => (
            <Panel key={index} tight>
              <Panel.Body>
                <Stack>
                  <p className="roster-tab__summary">
                    <strong>{tier.name || `T${index + 1}`}</strong>
                    <span>{summaryOf(tier)}</span>
                  </p>
                  <SettingsGrid columns={3}>
                    <FormField label={t("dashboard:rosterRules.tierName")}>
                      <Input
                        aria-label={t("dashboard:rosterRules.tierName")}
                        value={tier.name}
                        maxLength={12}
                        placeholder={`T${index + 1}`}
                        onChange={(event) => patchTier(index, { name: event.target.value })}
                      />
                    </FormField>
                    {numberField(index, "from", t("dashboard:rosterRules.from"), noLimit)}
                    {numberField(index, "to", t("dashboard:rosterRules.to"), noLimit)}
                  </SettingsGrid>
                  <SettingsGrid columns={2}>
                    {numberField(index, "teamMin", t("dashboard:rosterRules.teamMin"), "0")}
                    {numberField(index, "teamMax", t("dashboard:rosterRules.teamMax"), noLimit)}
                  </SettingsGrid>
                  {advanced(
                    <>
                      <Text muted>{t("dashboard:rosterRules.perMapHint")}</Text>
                      <SettingsGrid columns={2}>
                        {numberField(index, "mapMin", t("dashboard:rosterRules.mapMin"), "0")}
                        {numberField(index, "mapMax", t("dashboard:rosterRules.mapMax"), noLimit)}
                      </SettingsGrid>
                    </>,
                    t("dashboard:rosterRules.perMapTitle"),
                  )}
                  <Toolbar>
                    <Button type="button" size="sm" variant="ghost" onClick={() => patch({ tiers: draft.tiers.filter((_, i) => i !== index) })}>
                      <IconTrash size={16} />
                      {t("dashboard:rosterRules.removeTier")}
                    </Button>
                  </Toolbar>
                </Stack>
              </Panel.Body>
            </Panel>
          ))}
          {draft.tiers.length > 0 ? <Text muted>{t("dashboard:rosterRules.rangeHint")}</Text> : null}
          {problems.map((problem) => (
            <Text key={problem} role="status">{t(`dashboard:rosterRules.problem.${problem}`)}</Text>
          ))}
          <Toolbar>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={draft.tiers.length >= 8}
              onClick={() => patch({ tiers: [...draft.tiers, { ...EMPTY_TIER, name: `T${draft.tiers.length + 1}` }] })}
            >
              <IconPlus size={16} />
              {t("dashboard:rosterRules.addTier")}
            </Button>
            {draft.tiers.length === 0 ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => patch({ metric: "rank", tiers: buildFormatPreset("suiji").rosterRules!.tiers.map(tierDraftFrom) })}
              >
                <IconStairs size={16} />
                {t("dashboard:rosterRules.useSuiji")}
              </Button>
            ) : null}
          </Toolbar>
        </Stack>
      </SettingsCard>

      <SettingsCard level="advanced" title={t("dashboard:rosterRules.bwsTitle")} description={t("dashboard:rosterRules.bwsHelp")}>
        <SettingsToggle
          title={t("dashboard:rosterRules.useBws")}
          description={t("dashboard:rosterRules.useBwsHint")}
          checked={draft.useBws}
          onCheckedChange={(useBws) => patch({ useBws, ...(!useBws && draft.metric === "bws" ? { metric: "rank" } : {}) })}
        />
        {draft.useBws ? (
          <Stack>
            {examples.length > 0 ? (
              <div className="roster-tab__example">
                <p>{t("dashboard:rosterRules.exampleTitle", { rank: sample.toLocaleString() })}</p>
                <ul>
                  {examples.map((example) => (
                    <li key={example.badges}>
                      <span>{t("dashboard:rosterRules.exampleBadges", { badges: example.badges })}</span>
                      <strong>#{example.rank.toLocaleString()}</strong>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {advanced(
              <SettingsGrid columns={2}>
                <FormField label={t("dashboard:rosterRules.badgesSince")} description={t("dashboard:rosterRules.badgesSinceHint")}>
                  <DateField value={draft.badgesSince} onChange={(badgesSince) => patch({ badgesSince })} empty={t("dashboard:rosterRules.allBadges")} />
                </FormField>
                <FormField label={t("dashboard:rosterRules.bwsMaxRank")} description={t("dashboard:rosterRules.bwsMaxRankHint")}>
                  <Input inputMode="numeric" aria-label={t("dashboard:rosterRules.bwsMaxRank")} value={draft.bwsMaxRank} placeholder={noLimit} onChange={(e) => patch({ bwsMaxRank: e.target.value })} />
                </FormField>
                <FormField label={t("dashboard:rosterRules.bwsBase")} description={t("dashboard:rosterRules.bwsFormula")}>
                  <Input inputMode="decimal" aria-label={t("dashboard:rosterRules.bwsBase")} value={draft.bwsBase} onChange={(e) => patch({ bwsBase: e.target.value })} />
                </FormField>
                <FormField label={t("dashboard:rosterRules.bwsExponent")} description={t("dashboard:rosterRules.bwsFormula")}>
                  <Input inputMode="decimal" aria-label={t("dashboard:rosterRules.bwsExponent")} value={draft.bwsExponent} onChange={(e) => patch({ bwsExponent: e.target.value })} />
                </FormField>
              </SettingsGrid>,
            )}
          </Stack>
        ) : null}
      </SettingsCard>

      {advanced(
        <FormField label={t("dashboard:rosterRules.frozenAt")} description={t("dashboard:rosterRules.frozenAtHint")} note={clockTz}>
          <DateTimeField
            aria-label={t("dashboard:rosterRules.frozenAt")}
            value={draft.frozenAt}
            onChange={(frozenAt) => patch({ frozenAt })}
            empty={t("dashboard:edition.dateNotSet")}
          />
        </FormField>,
        t("dashboard:rosterRules.freezeTitle"),
      )}

      {errorText ? <Text role="alert">{errorText}</Text> : null}

      <SettingsSaveBar
        dirty={!sameDraft(draft, base)}
        saving={save.isPending}
        disabled={!result.ok}
        onSave={() => save.mutate()}
        onDiscard={() => setDraft(base)}
      />
    </Stack>
  )
}
