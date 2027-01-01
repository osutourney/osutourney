/** Discord gives 3 seconds to answer; past that the user sees an error although the command ran. */
const ANSWER_WITHIN_MS = 2_000;
const EPHEMERAL = 64;
const REPLY = 4;
const DEFERRED_REPLY = 5;
const DEFERRED_UPDATE = 6;

type Answer = { type: number; data?: unknown };

/**
 * Answers directly when the work is quick. A slow one is acknowledged first: a command shows
 * "thinking…" and its answer replaces that; a pressed button leaves its message as it is, which the
 * answer then edits, or answers under it to whoever pressed.
 */
export async function respondInTime(
  interaction: { type?: number; application_id?: string; token?: string },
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
  const button = interaction.type === 3;
  const webhook = `https://discord.com/api/v10/webhooks/${application}/${encodeURIComponent(token)}`;
  void work
    .then(async (answer) => {
      // A new message under a button (flags and all) is posted; anything else edits the original.
      const post = button && answer.type === REPLY;
      const response = await (options.fetchImpl ?? fetch)(
        post ? webhook : `${webhook}/messages/@original`,
        { method: post ? 'POST' : 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(answer.data) },
      );
      if (!response.ok) onError(new Error(`Discord follow-up failed with ${response.status}`));
    })
    .catch(onError);
  return button ? { type: DEFERRED_UPDATE } : { type: DEFERRED_REPLY, data: { flags: EPHEMERAL } };
}
