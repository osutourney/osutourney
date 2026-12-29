"use client"

import {
  Button,
  Input,
  NumberStepper,
  PropGrid,
  Stack,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { fmRulesSchema, type FmRules } from '@osutourney/contracts/mod-score';
import { useState } from "react"
import { FormField } from "@/components/form-field"
import { modValueTokens, parseModValues } from "@/lib/mod-values"
import { modsFromSlot } from "@/lib/osu-beatmap"

export type FmRuleFormValue = {
  count: string
  /** Explicit allowed mod combos (e.g. HD, HDHR, HDDT) — no auto-expansion. */
  variants: string[]
}

export type FmRulesFormValues = {
  rules: FmRuleFormValue[]
  /** Mods the players of a team have to add up to ("0" = no minimum). */
  minMods: string
  /** Combinations that count something other than 1, as `HDHR=2`. */
  weights: string[]
}

function normalizeVariantToken(raw: string): string {
  return raw.replace(/^\+/, "").trim().toUpperCase()
}

function parseVariantTokens(raw: string): string[] {
  return raw
    .split(/[,\s]+/)
    .map(normalizeVariantToken)
    .filter(Boolean)
}

function uniqueVariants(tokens: string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const token of tokens) {
    if (seen.has(token)) continue
    seen.add(token)
    out.push(token)
  }
  return out
}

/** Flatten stored `anyOf` combos back into slot-like tokens for editing. */
export function variantsFromAnyOf(anyOf: string[][]): string[] {
  return uniqueVariants(
    anyOf.map((combo) => combo.map((mod) => normalizeVariantToken(mod)).filter(Boolean).join("")),
  )
}

export function emptyFmRulesForm(): FmRulesFormValues {
  return { rules: [{ count: "1", variants: ["HD"] }], minMods: "0", weights: [] }
}

export function fmRulesFormFromRules(rules: FmRules | undefined): FmRulesFormValues {
  if (!rules || (!rules.requiredGroups.length && !rules.minMods)) return emptyFmRulesForm()
  return {
    minMods: String(rules.minMods ?? 0),
    weights: modValueTokens(rules.modWeights),
    rules: rules.requiredGroups.map((group) => ({
      count: String(group.count),
      variants: variantsFromAnyOf(group.anyOf).length
        ? variantsFromAnyOf(group.anyOf)
        : ["HD"],
    })),
  }
}

/** Build the per-team `anyOf` groups from manually entered variants. */
export function fmRulesPayloadFromForm(
  form: FmRulesFormValues,
): { ok: true; body: { fmRules: FmRules } } | { ok: false; error: string } {
  const minMods = Number(form.minMods || 0)
  const modWeights = parseModValues(form.weights)
  if (!Number.isInteger(minMods) || minMods < 0 || !modWeights) return { ok: false, error: "invalid-min-mods" }
  if (!form.rules.length && !minMods) return { ok: false, error: "invalid-rule" }
  for (const rule of form.rules) {
    const count = Number(rule.count.trim())
    if (!Number.isInteger(count) || count < 1) {
      return { ok: false, error: "invalid-rule" }
    }
    if (!rule.variants.length) {
      return { ok: false, error: "invalid-variants" }
    }
  }

  const requiredGroups = form.rules.map((rule) => {
    const seen = new Set<string>()
    const anyOf = rule.variants
      .map((variant) => modsFromSlot(variant))
      .filter((combo) => combo.length > 0)
      .filter((combo) => {
        const key = JSON.stringify(combo)
        if (seen.has(key)) return false
        seen.add(key)
        return true
      })
    return { anyOf, count: Number(rule.count.trim()) }
  })

  if (requiredGroups.some((group) => group.anyOf.length === 0)) {
    return { ok: false, error: "invalid-variants" }
  }

  const parsed = fmRulesSchema.safeParse({
    scope: "per_team",
    requiredGroups,
    ...(minMods ? { minMods } : {}),
    ...(minMods && form.weights.length ? { modWeights } : {}),
  })
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid FM rules" }
  }
  return { ok: true, body: { fmRules: parsed.data } }
}

type FmRulesFormFieldsProps = {
  form: FmRulesFormValues
  onChange: (next: FmRulesFormValues) => void
  labels: {
    rule: string
    count: string
    countHint: string
    variants: string
    variantsHint: string
    variantsPlaceholder: string
    addVariant: string
    perTeam: string
    addRule: string
    removeRule: string
    hint: string
    minMods: string
    minModsHint: string
    weights: string
    weightsHint: string
  }
}

/** Typed mods (`HD`, `HDHR`, `EZ=1.8`) kept as chips. */
export function VariantChips({
  variants,
  onChange,
  labels,
}: {
  variants: string[]
  onChange: (next: string[]) => void
  labels: Pick<FmRulesFormFieldsProps["labels"], "variantsPlaceholder" | "addVariant">
}) {
  const [draft, setDraft] = useState("")

  function commitDraft() {
    const tokens = parseVariantTokens(draft)
    if (!tokens.length) return
    onChange(uniqueVariants([...variants, ...tokens]))
    setDraft("")
  }

  return (
    <Stack spacing="tight">
      <Toolbar className="fm-rule-card__chips">
        {variants.map((variant) => (
          <Button
            key={variant}
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => onChange(variants.filter((row) => row !== variant))}
          >
            {variant} ×
          </Button>
        ))}
      </Toolbar>
      <Toolbar>
        <Input
          value={draft}
          placeholder={labels.variantsPlaceholder}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commitDraft}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === ",") {
              event.preventDefault()
              commitDraft()
            }
          }}
        />
        <Button type="button" size="sm" variant="outline" onClick={commitDraft}>
          {labels.addVariant}
        </Button>
      </Toolbar>
    </Stack>
  )
}

export function FmRulesFormFields({ form, onChange, labels }: FmRulesFormFieldsProps) {
  function setRule(index: number, patch: Partial<FmRuleFormValue>) {
    const rules = form.rules.map((rule, i) => (i === index ? { ...rule, ...patch } : rule))
    onChange({ ...form, rules })
  }

  return (
    <Stack spacing="loose">
      <PropGrid columns={2}>
        <FormField label={labels.minMods} description={labels.minModsHint}>
          <NumberStepper
            min={0}
            max={32}
            aria-label={labels.minMods}
            value={form.minMods}
            onChange={(minMods) => onChange({ ...form, minMods })}
          />
        </FormField>
        {Number(form.minMods) > 0 ? (
          <FormField label={labels.weights} description={labels.weightsHint}>
            <VariantChips
              variants={form.weights}
              onChange={(weights) => onChange({ ...form, weights })}
              labels={{ variantsPlaceholder: "HDHR=2, EZHD=2", addVariant: labels.addVariant }}
            />
          </FormField>
        ) : null}
      </PropGrid>
      <Text muted>{labels.hint}</Text>
      {form.rules.map((rule, index) => {
        const count = rule.count.trim() || "1"
        return (
          <Stack key={index} spacing="tight" className="fm-rule-card">
            <div className="fm-rule-card__head">
              <Text style={{ fontWeight: 600 }}>
                {labels.rule} {index + 1}
              </Text>
              {form.rules.length > 1 || Number(form.minMods) > 0 ? (
                <Button
                  size="sm"
                  variant="ghost"
                  type="button"
                  onClick={() =>
                    onChange({ ...form, rules: form.rules.filter((_, i) => i !== index) })
                  }
                >
                  {labels.removeRule}
                </Button>
              ) : null}
            </div>
            <FormField label={labels.count} description={labels.countHint}>
              <Input
                value={rule.count}
                inputMode="numeric"
                onChange={(event) => setRule(index, { count: event.target.value })}
              />
            </FormField>
            <FormField label={labels.variants} description={labels.variantsHint}>
              <VariantChips
                variants={rule.variants}
                onChange={(next) => setRule(index, { variants: next })}
                labels={labels}
              />
            </FormField>
            <Text muted className="fm-rule-card__summary">
              {count} {labels.perTeam}: {rule.variants.join(", ") || "—"}
            </Text>
          </Stack>
        )
      })}
      <Button
        size="sm"
        variant="outline"
        type="button"
        onClick={() =>
          onChange({
            ...form,
            rules: [...form.rules, { count: "1", variants: ["HD"] }],
          })
        }
      >
        {labels.addRule}
      </Button>
    </Stack>
  )
}
