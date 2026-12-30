import { Button, Toolbar } from "@osutourney/ui"
import { useState, type ComponentProps } from "react"
import type { MatchFlowStep } from "./match-flow-step"
import { RefereeSheetPanel } from "./referee-sheet-panel"
import { WorkspaceDraftBody } from "./workspace-draft-body"
import { WorkspaceMatchToolbar } from "./workspace-match-toolbar"

type MatchSheetProps = {
  toolbar: Omit<ComponentProps<typeof WorkspaceMatchToolbar>, "setFlowStep">
  setup: Omit<ComponentProps<typeof WorkspaceDraftBody>, "teamsBusy" | "setTeamsBusy">
  draftPanel: Omit<ComponentProps<typeof RefereeSheetPanel>, "t" | "flowStep">
}

/** Sheet column: toolbar, step tabs and the body of the active step. */
export function MatchSheet({ toolbar, setup, draftPanel }: MatchSheetProps) {
  const { t, skipDraft } = toolbar
  const [flowStep, setFlowStep] = useState<MatchFlowStep>("setup")
  const [teamsBusy, setTeamsBusy] = useState(false)

  const sheetSteps: { id: MatchFlowStep; label: string }[] = [
    { id: "setup", label: t("flowSetup") },
    ...(!skipDraft ? [{ id: "draft" as const, label: t("flowDraft") }] : []),
  ]

  // If draft was removed (qualifier), stay on setup.
  const activeSheetStep: MatchFlowStep =
    flowStep === "draft" && !skipDraft ? "draft" : "setup"

  return (
    <div className="ref-match-layout__sheet">
      <WorkspaceMatchToolbar {...toolbar} setFlowStep={setFlowStep} />

      {sheetSteps.length > 1 ? (
        <Toolbar className="ref-match-layout__sheet-tabs" aria-label={t("flowTitle")}>
          {sheetSteps.map((item) => (
            <Button
              key={item.id}
              size="sm"
              variant={activeSheetStep === item.id ? "secondary" : "ghost"}
              onClick={() => setFlowStep(item.id)}
            >
              {item.label}
            </Button>
          ))}
        </Toolbar>
      ) : null}

      {activeSheetStep === "setup" ? (
        <WorkspaceDraftBody {...setup} teamsBusy={teamsBusy} setTeamsBusy={setTeamsBusy} />
      ) : null}

      {activeSheetStep === "draft" && !skipDraft ? (
        <RefereeSheetPanel {...draftPanel} t={t} flowStep="draft" />
      ) : null}
    </div>
  )
}
