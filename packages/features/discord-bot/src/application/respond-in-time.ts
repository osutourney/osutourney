/** Discord gives 3 seconds to answer; past that the user sees an error although the command ran. */
const ANSWER_WITHIN_MS = 2_000;
const EPHEMERAL = 64;
const DEFERRED_REPLY = 5;

type Answer = { type: number; data?: unknown };

/**
 * Answers directly when the command is quick. A slow one is acknowledged ("thinking…") and its
 * answer replaces that message when ready.
 */
export async function respondInTime(
  interaction: { application_id?: string; token?: string },
  work: Promise<Answer>,
  onError: (error: unknown) => void,
  options: { fetchImpl?: typeof fetch; withinMs?: number } = {},
): Promise<Answer> {
  const { application_id: application, token } = interaction;
  if (!application || !token) return work;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), options.withinMs ?? ANSWER_WITHIN_MS);
  });
  const first = await Promise.race([work, late]).finally(() => clearTimeout(timer));
  if (first) return first;
  void work
    .then(async (answer) => {
      const response = await (options.fetchImpl ?? fetch)(
        `https://discord.com/api/v10/webhooks/${application}/${encodeURIComponent(token)}/messages/@original`,
        { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(answer.data) },
      );
      if (!response.ok) onError(new Error(`Discord follow-up failed with ${response.status}`));
    })
    .catch(onError);
  return { type: DEFERRED_REPLY, data: { flags: EPHEMERAL } };
}
