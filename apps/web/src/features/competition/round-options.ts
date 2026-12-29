import { roundCodeSchema } from '@osutourney/contracts/competition';

export {
  isLosersRoundCode,
  roundCodeLabel,
  roundFormatForCode,
  roundTypeForCode,
  type RoundCode,
} from '@osutourney/contracts/round-templates';

/** Every round code the planner and the round dialogs can use. */
export const ROUND_CODE_OPTIONS = roundCodeSchema.options
