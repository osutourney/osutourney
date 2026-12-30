import { createLogger } from '@osutourney/observability';

export const log = createLogger('bancho:autoref');

/** Runs a non-critical persistence step; a failure is logged, never silent, and never aborts the FSM. */
export async function bestEffort(step: string, lobbyId: number, run: () => Promise<unknown>): Promise<void> {
  try {
    await run();
  } catch (error) {
    log.warn(`best_effort.${step}.failed`, { lobbyId, error: String(error) });
  }
}

export function recordOf(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}
