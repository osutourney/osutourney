import { createWorkerContext } from './context.js';
import { consumersOf } from './roles.js';

async function main() {
  const context = await createWorkerContext();
  const consumers = consumersOf(context.env.WORKER_ROLE);
  for (const { start } of consumers) await start(context);

  context.logger.info('Worker started', {
    role: context.env.WORKER_ROLE,
    queues: consumers.flatMap((row) => row.queues),
    region: context.env.REGION,
  });
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
