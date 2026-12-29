import { Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { loadWsEnv } from '@osutourney/config';
import { realtimeEnvelopeSchema } from '@osutourney/contracts';
import { REALTIME_CHANNEL } from '@osutourney/contracts/messaging';
import { Redis } from 'ioredis';
import { DomainGateway } from './domain.gateway.js';

@Injectable()
export class RealtimeSubscriber implements OnModuleInit, OnModuleDestroy {
  private readonly redis = new Redis(loadWsEnv().REDIS_URL);

  constructor(private readonly gateway: DomainGateway) {}

  async onModuleInit() {
    this.redis.on('message', (_channel, message) => {
      try {
        const envelope = realtimeEnvelopeSchema.parse(JSON.parse(message));
        this.gateway.emitRoom(envelope.room, envelope.event, envelope.data);
      } catch (error) {
        console.warn('Ignored invalid realtime envelope', error);
      }
    });
    await this.redis.subscribe(REALTIME_CHANNEL);
  }

  async onModuleDestroy() {
    await this.redis.quit();
  }
}
