"use client"

import { groupStageConfigSchema, type GroupTiebreaker } from '@osutourney/contracts/group-stage';
import {
  groupStageTotals,
  type GroupDestination,
  type GroupPool,
  type GroupStageConfig,
} from '@osutourney/rules/group-stage';
import { Button, Input, NumberStepper, Text } from "@osutourney/ui"
import { IconPlus, IconTrash } from "@tabler/icons-react"
import { EntitySelect } from "@/components/entity-select"
import { FormField } from "@/components/form-field"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { SettingsGrid } from "@/features/settings/settings-card"
import "./group-stage-fields.css"

/** Two of each group to a bracket of 8. */
export const DEFAULT_GROUP_STAGE: GroupStageConfig = groupStageConfigSchema.parse({
  pools: [{ groups: 4, size: 4, places: ["winners", "winners"] }],
})

/** Usual orders; a division saved with another one keeps it as an extra option. */
const TIEBREAKER_ORDERS: GroupTiebreaker[][] = [
  ["map_diff", "head_to_head"],
  ["head_to_head", "map_diff"],
  ["maps_won", "map_diff", "head_to_head"],
  ["head_to_head", "map_diff", "maps_won"],
]

const clamp = (value: string, min: number, max: number) =>
  Math.min(max, Math.max(min, Math.floor(Number(value)) || min))

/** Editor of `division.settings.groupStage`: categories, sizes, destinations and rules. */
export function GroupStageFields({
  value,
  onChange,
  double,
}: {
  value: GroupStageConfig
  onChange: (next: GroupStageConfig) => void
  /** Losers is only a destination in double elimination. */
  double: boolean
}) {
  const { t } = useSiteI18n()
  const totals = groupStageTotals(value, double)

  const patchPool = (index: number, patch: Partial<GroupPool>) =>
    onChange({ ...value, pools: value.pools.map((pool, i) => (i === index ? { ...pool, ...patch } : pool)) })
  const setPlace = (index: number, place: number, destination: GroupDestination) => {
    const pool = value.pools[index]!
    const places = Array.from({ length: pool.size }, (_, i) => pool.places[i] ?? "out")
    places[place] = destination
    patchPool(index, { places })
  }

  const destinations = [
    { value: "winners", label: t("dashboard:groups.toWinners") },
    ...(double ? [{ value: "losers", label: t("dashboard:groups.toLosers") }] : []),
    { value: "out", label: t("dashboard:groups.toOut") },
  ]
  const orderKey = (order: readonly GroupTiebreaker[]) => order.join(">")
  const orders = TIEBREAKER_ORDERS.some((order) => orderKey(order) === orderKey(value.tiebreakers))
    ? TIEBREAKER_ORDERS
    : [...TIEBREAKER_ORDERS, value.tiebreakers]

  return (
    <div className="group-stage-fields">
      {value.pools.map((pool, index) => (
        <fieldset key={index} className="group-stage-fields__pool">
          <div className="group-stage-fields__row">
            <FormField
              className="group-stage-fields__name"
              label={t("dashboard:groups.poolName")}
              description={t("dashboard:groups.poolNameHint")}
            >
              <Input
                value={pool.name}
                maxLength={32}
                placeholder={t("dashboard:groups.poolNamePlaceholder")}
                onChange={(event) => patchPool(index, { name: event.target.value })}
              />
            </FormField>
            <FormField label={t("dashboard:groups.poolGroups")}>
              <NumberStepper
                min={1}
                max={26}
                aria-label={t("dashboard:groups.poolGroups")}
                value={pool.groups}
                onChange={(next) => patchPool(index, { groups: clamp(next, 1, 26) })}
              />
            </FormField>
            <FormField label={t("dashboard:groups.poolSize")}>
              <NumberStepper
                min={2}
                max={16}
                aria-label={t("dashboard:groups.poolSize")}
                value={pool.size}
                onChange={(next) => patchPool(index, { size: clamp(next, 2, 16) })}
              />
            </FormField>
            {value.pools.length > 1 ? (
              <Button
                variant="ghost"
                size="icon"
                aria-label={t("dashboard:groups.removePool")}
                onClick={() => onChange({ ...value, pools: value.pools.filter((_, i) => i !== index) })}
              >
                <IconTrash size={16} />
              </Button>
            ) : null}
          </div>
          <div className="group-stage-fields__places">
            {Array.from({ length: pool.size }, (_, place) => {
              const label = t("dashboard:groups.place", { place: place + 1 })
              const destination = pool.places[place] ?? "out"
              return (
                <FormField key={place} label={label}>
                  <EntitySelect
                    size="sm"
                    aria-label={label}
                    value={destination === "losers" && !double ? "out" : destination}
                    options={destinations}
                    onValueChange={(next) => next && setPlace(index, place, next as GroupDestination)}
                  />
                </FormField>
              )
            })}
          </div>
        </fieldset>
      ))}

      {value.pools.length < 8 ? (
        <Button
          variant="outline"
          size="sm"
          className="group-stage-fields__add"
          onClick={() => onChange({ ...value, pools: [...value.pools, { ...value.pools.at(-1)!, name: "" }] })}
        >
          <IconPlus size={16} />
          {t("dashboard:groups.addPool")}
        </Button>
      ) : null}

      <SettingsGrid columns={2}>
        <FormField
          label={t("dashboard:groups.draw")}
          optionsHelp={(["snake", "pots", "manual"] as const).map((draw) => ({
            label: t(`dashboard:groups.drawOptions.${draw}`),
            description: t(`dashboard:groups.drawHelp.${draw}`),
          }))}
        >
          <EntitySelect
            value={value.draw}
            options={(["snake", "pots", "manual"] as const).map((draw) => ({
              value: draw,
              label: t(`dashboard:groups.drawOptions.${draw}`),
            }))}
            onValueChange={(next) => next && onChange({ ...value, draw: next as GroupStageConfig["draw"] })}
          />
        </FormField>
        <FormField label={t("dashboard:groups.forfeitMaps")} description={t("dashboard:groups.forfeitMapsHint")}>
          <Input
            type="number"
            min={0}
            max={20}
            value={value.forfeitMaps ?? ""}
            placeholder={t("dashboard:groups.forfeitMapsAuto")}
            onChange={(event) =>
              onChange({
                ...value,
                forfeitMaps: event.target.value === "" ? null : clamp(event.target.value, 0, 20),
              })
            }
          />
        </FormField>
      </SettingsGrid>
      <FormField label={t("dashboard:groups.tiebreakers")} description={t("dashboard:groups.tiebreakersHint")}>
        <EntitySelect
          value={orderKey(value.tiebreakers)}
          options={orders.map((order) => ({
            value: orderKey(order),
            label: order.map((tiebreaker) => t(`dashboard:groups.tiebreaker.${tiebreaker}`)).join(" → ")
              || t("dashboard:groups.tiebreaker.none"),
          }))}
          onValueChange={(next) => {
            const order = orders.find((candidate) => orderKey(candidate) === next)
            if (order) onChange({ ...value, tiebreakers: order })
          }}
        />
      </FormField>

      {totals.groups > 26 ? <Text className="toast--error">{t("dashboard:groups.tooManyGroups")}</Text> : null}
    </div>
  )
}
