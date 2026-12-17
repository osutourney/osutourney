import { Module } from '@nestjs/common';
import { HealthController } from './health.controller.js';
import { HealthGateway } from './health.gateway.js';
import { DomainGateway } from './domain.gateway.js';
import { RealtimeSubscriber } from './realtime.subscriber.js';

@Module({
  controllers: [HealthController],
  providers: [HealthGateway, DomainGateway, RealtimeSubscriber],
})
export class AppModule {}
