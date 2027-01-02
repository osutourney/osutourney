"use client"

import { mpCommands } from "@osutourney/rules/referee-helpers"
import { MatchClock } from "@osutourney/ui"
import { useNotify } from "@/components/notify/toast"
import { matchClockLabels } from "@/features/competition/draft-labels"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

/** The countdown and start controls on the web, which has no IRC: each press copies the command. */
export function RefereeClockCopy({ chooseSeconds }: { chooseSeconds: number }) {
  const { t } = useSiteI18n()
  const notify = useNotify()

  async function copy(title: string, command: string) {
    if (!navigator.clipboard) {
      notify.error(t("dashboard:referee.copyUnavailable"))
      return
    }
    try {
      await navigator.clipboard.writeText(command)
      notify.success(t("dashboard:referee.copied", { title }))
    } catch (error) {
      notify.error(error)
    }
  }

  const labels = matchClockLabels(t)
  return (
    <MatchClock
      labels={labels}
      chooseSeconds={chooseSeconds}
      onTimer={(seconds) => copy(labels.startCountdown, mpCommands.timer(seconds))}
      onStart={(seconds) => copy(labels.startMap, mpCommands.start(seconds))}
      onCancel={() => copy(labels.cancelCountdown, mpCommands.aborttimer())}
    />
  )
}
