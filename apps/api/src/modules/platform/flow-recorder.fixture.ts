/**
 * Turns what a use case answered and wrote into something a snapshot can hold. The tests freeze
 * the clock of the process far from the real one, so a time written by Postgres (`now()`) shows
 * as `<db-now>` and a time written by the code keeps its value.
 */
const HOUR = 3_600_000;

export function stable(value: unknown, realNow: number): unknown {
  const moment = (date: Date) => (Math.abs(date.getTime() - realNow) < HOUR ? '<db-now>' : date.toISOString());
  if (value instanceof Date) return moment(value);
  if (typeof value === 'string') {
    return value
      .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, '<uuid>')
      .replace(/\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z/g, (text) => moment(new Date(text)));
  }
  if (Array.isArray(value)) return value.map((item) => stable(item, realNow));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, stable(item, realNow)]));
  }
  return value;
}

export type Step = [string, () => unknown];

/** The answer or the refusal of each step, in order. */
export async function answersOf(steps: Step[], realNow: number): Promise<unknown[]> {
  const answers: unknown[] = [];
  for (const [name, run] of steps) {
    try {
      answers.push([name, stable(await run(), realNow)]);
    } catch (error) {
      const failure = error as { code?: string; kind?: string; message: string };
      answers.push([name, { error: failure.code ?? null, kind: failure.kind ?? null, message: stable(failure.message, realNow) }]);
    }
  }
  return answers;
}
