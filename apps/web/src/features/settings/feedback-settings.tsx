"use client"

import {
  DEFAULT_FEEDBACK,
  Section,
  Segmented,
  Switch,
  playSound,
  readFeedbackPreferences,
  saveFeedbackPreferences,
  type FeedbackPreferences,
} from "@osutourney/ui"
import { useEffect, useState } from "react"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { SettingsSwitchRow } from "@/features/settings/settings-card"

/** Sounds and motion of this browser. */
export function FeedbackSettings() {
  const { t } = useSiteI18n()
  const [prefs, setPrefs] = useState<FeedbackPreferences>(DEFAULT_FEEDBACK)

  useEffect(() => setPrefs(readFeedbackPreferences()), [])

  const change = (patch: Partial<FeedbackPreferences>) => {
    const next = { ...prefs, ...patch }
    setPrefs(next)
    saveFeedbackPreferences(next)
    // So that the new level is heard right away.
    if (patch.sound || patch.volume) playSound("success")
  }

  return (
    <Section title={t("settings.feedback.title")}>
      <SettingsSwitchRow
        title={t("settings.feedback.sound")}
        description={t("settings.feedback.soundHint")}
        control={
          <Switch
            aria-label={t("settings.feedback.sound")}
            checked={prefs.sound === "on"}
            onCheckedChange={(on) => change({ sound: on ? "on" : "off" })}
          />
        }
      />
      {prefs.sound === "on" ? (
        <SettingsSwitchRow
          title={t("settings.feedback.volume")}
          control={
            <Segmented
              aria-label={t("settings.feedback.volume")}
              value={prefs.volume}
              onValueChange={(volume) => change({ volume })}
              options={(["low", "medium", "high"] as const).map((value) => ({
                value,
                label: t(`settings.feedback.volumes.${value}`),
              }))}
            />
          }
        />
      ) : null}
      <SettingsSwitchRow
        title={t("settings.feedback.reduceMotion")}
        description={t("settings.feedback.reduceMotionHint")}
        control={
          <Switch
            aria-label={t("settings.feedback.reduceMotion")}
            checked={prefs.motion === "minimal"}
            onCheckedChange={(on) => change({ motion: on ? "minimal" : "system" })}
          />
        }
      />
    </Section>
  )
}
