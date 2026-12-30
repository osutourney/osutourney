import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { loadApiEnv } from '@osutourney/config';
import { QUEUE_NAMES, type HealthJobPayload } from '@osutourney/contracts';
import { createCoalescer } from '@osutourney/coalesce';
import { createQueue } from '@osutourney/queue';

@Injectable()
export class HealthService implements OnModuleDestroy {
  private readonly env = loadApiEnv();
  private readonly queue = createQueue(QUEUE_NAMES.health, this.env.REDIS_URL);
  private readonly coalesceStatus = createCoalescer<{
    ok: true;
    service: string;
    region: string;
  }>();

  status() {
    return this.coalesceStatus('health-status', async () => ({
      ok: true as const,
      service: 'api',
      region: this.env.REGION,
    }));
  }

  async enqueueSmokeJob() {
    const payload: HealthJobPayload = {
      event_id: crypto.randomUUID(),
      requestedAt: new Date().toISOString(),
      source: 'api',
    };

    await this.queue.add('health.smoke', payload, {
      jobId: payload.event_id,
    });

    return { queued: true, event_id: payload.event_id };
  }

  async onModuleDestroy() {
    await this.queue.close();
  }
}
