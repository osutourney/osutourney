import type { SlotTakeoverDto } from '@osutourney/contracts/features';
import type { useFeedback } from "@/components/feedback/confirm-dialog"
import { isApiError } from "@osutourney/api-client"

type Feedback = ReturnType<typeof useFeedback>
type Translate = (key: string) => string

const codeOf = (error: unknown) =>
  isApiError(error) && typeof error.body === "object" && error.body !== null && "code" in error.body
    ? String(error.body.code)
    : ""

/**
 * Runs a change to a pool and, when the API asks for it, confirms the replacement or asks why a
 * played map leaves. Resolves to false when the user backs out.
 */
export async function withSlotTakeover(
  feedback: Feedback,
  t: Translate,
  run: (takeover: Partial<SlotTakeoverDto>) => Promise<unknown>,
): Promise<boolean> {
  let takeover: Partial<SlotTakeoverDto> = {}
  for (;;) {
    try {
      await run(takeover)
      return true
    } catch (error) {
      const code = codeOf(error)
      if (code === "SLOT_TAKEN" && !takeover.replace) {
        const ok = await feedback.confirm({
          title: t("dashboard:mappools.replaceTitle"),
          description: error instanceof Error ? error.message : undefined,
          confirmLabel: t("dashboard:mappools.replace"),
        })
        if (!ok) return false
        takeover = { ...takeover, replace: true }
      } else if (code === "BEATMAP_PLAYED" && !takeover.reason) {
        const reason = await feedback.prompt({
          title: t("dashboard:mappools.playedTitle"),
          description: t("dashboard:mappools.playedHint"),
        })
        if (!reason) return false
        takeover = { ...takeover, reason: reason.slice(0, 300) }
      } else {
        throw error
      }
    }
  }
}
