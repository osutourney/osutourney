import type { FeatureLevel } from "@/lib/feature-level"
import type { SetupStepId } from "./setup-readiness"

export const SETUP_STEP_LEVEL: Record<SetupStepId, FeatureLevel> = {
  preset: "required",
  format: "required",
  rules: "required",
  schedule: "required",
  eligibility: "optional",
  divisions: "required",
  mappools: "required",
  bindings: "required",
}
