import { Button, IconButton, StepButton, Steps } from "@osutourney/ui"
import { IconArrowLeft, IconArrowRight } from "@tabler/icons-react"
import { useState, type ComponentProps, type ReactNode } from "react"
import type { MatchFlowStep } from "./match-flow-step"
import { RefereeSheetPanel } from "./referee-sheet-panel"
import { WorkspaceDraftBody } from "./workspace-draft-body"

type MatchSheetProps = {
  setup: Omit<ComponentProps<typeof WorkspaceDraftBody>, "teamsBusy" | "setTeamsBusy" | "step" | "skipDraft">
  draftPanel: Omit<ComponentProps<typeof RefereeSheetPanel>, "t" | "flowStep">
  skipDraft: boolean
  /** Step the match itself has reached; shown until the referee picks one. */
  reached: MatchFlowStep
  chosen: MatchFlowStep | null
  onChoose: (step: MatchFlowStep) => void
  controls: ReactNode
  rules: ReactNode
  broadcast: ReactNode
  /** Missing for matches with nowhere to import from. */
  scores: ReactNode
  finish: ReactNode
}

/** Sheet column: the body of the active step and how to move between steps. */
export function MatchSheet({
  setup,
  draftPanel,
  skipDraft,
  reached,
  chosen,
  onChoose,
  controls,
  rules,
  broadcast,
  scores,
  finish,
}: MatchSheetProps) {
  const { t } = setup
  const [teamsBusy, setTeamsBusy] = useState(false)
  const steps: { id: MatchFlowStep; label: string }[] = [
    { id: "setup", label: t("flowSetup") },
    ...(!skipDraft ? [{ id: "draft" as const, label: t("flowDraft") }] : []),
    ...(scores ? [{ id: "scores" as const, label: t("flowScores") }] : []),
    { id: "finish", label: t("flowFinish") },
  ]
  const wanted = chosen ?? reached
  const index = Math.max(0, steps.findIndex((item) => item.id === wanted))
  const active = steps[index]!.id
  const previous = steps[index - 1]
  const next = steps[index + 1]
  const reachedIndex = steps.findIndex((item) => item.id === reached)

  return (
    <div className="ref-match-layout__sheet">
      <div className="ref-match-layout__flow">
        <Steps aria-label={t("flowTitle")}>
          {steps.map((item, i) => (
            <StepButton
              key={item.id}
              index={i}
              label={item.label}
              active={active === item.id}
              done={i < reachedIndex}
              onClick={() => onChoose(item.id)}
            />
          ))}
        </Steps>
      </div>

      {active === "setup" || active === "draft" ? controls : null}
      <WorkspaceDraftBody
        {...setup}
        step={active}
        skipDraft={skipDraft}
        teamsBusy={teamsBusy}
        setTeamsBusy={setTeamsBusy}
      />
      {active === "draft" ? <RefereeSheetPanel {...draftPanel} t={t} flowStep="draft" /> : null}
      {active === "scores" ? scores : null}
      {active === "finish" ? finish : null}

      <nav className="ref-match-layout__nav" aria-label={t("flowTitle")}>
        {previous ? (
          <IconButton
            variant="ghost"
            aria-label={t("flowBack").replace("{step}", previous.label)}
            onClick={() => onChoose(previous.id)}
          >
            <IconArrowLeft aria-hidden />
          </IconButton>
        ) : null}
        {next ? (
          <Button size="sm" variant="secondary" onClick={() => onChoose(next.id)}>
            <span>{t("flowNext").replace("{step}", next.label)}</span>
            <IconArrowRight size={16} aria-hidden />
          </Button>
        ) : null}
      </nav>

      {active === "setup" ? rules : null}
      {active === "setup" || active === "finish" ? broadcast : null}
    </div>
  )
}
