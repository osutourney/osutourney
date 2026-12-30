import { BillingService, createBillingStore } from '@osutourney/billing';
import { billingReconcileJobSchema, QUEUE_NAMES } from '@osutourney/contracts';
import { createQueue, createWorker } from '@osutourney/queue';
import { createNotifyService, billingNotifier } from '@osutourney/wiring';
import { billingDirectory } from '../billing-directory.js';
import type { WorkerContext } from '../context.js';

/** Donations whose paid time ran out: grace, expiry and their notices. */
export async function startBilling(context: WorkerContext) {
  const { env, dbRead, dbWrite, tracked, watch, closeLast } = context;
  const notifyQueue = createQueue(QUEUE_NAMES.notifyDeliver, env.REDIS_URL);
  const notify = createNotifyService({ dbRead, dbWrite }, notifyQueue);
  const billing = new BillingService(
    createBillingStore({ dbRead, dbWrite }), env, billingDirectory(dbRead), billingNotifier(notify),
  );
  const reconcileWorker = createWorker(
    QUEUE_NAMES.billingReconcile,
    env.REDIS_URL,
    async (job) => {
      const parsed = billingReconcileJobSchema.safeParse(job.data);
      if (!parsed.success) throw new Error('Invalid billing reconcile job payload');
      return tracked(QUEUE_NAMES.billingReconcile, job.id, parsed.data, () => billing.reconcileEntitlements());
    },
  );
  watch(reconcileWorker, 'billing reconcile failed');

  const reconcileQueue = createQueue(QUEUE_NAMES.billingReconcile, env.REDIS_URL);
  await reconcileQueue.add(QUEUE_NAMES.billingReconcile, { event_id: 'billing-reconcile-scheduled' }, {
    jobId: 'billing-reconcile-scheduled',
    repeat: { every: 60 * 60_000 },
  });
  closeLast(reconcileQueue, notifyQueue);
}
