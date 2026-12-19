import { Controller, Get, Post } from '@nestjs/common';
import { PlatformAdminOnly } from './modules/platform/platform-admin.decorator.js';
import { HealthService } from './health.service.js';

@Controller()
export class HealthController {
  constructor(private readonly health: HealthService) {}

  @Get('health')
  getHealth() {
    return this.health.status();
  }

  /** Writes to the queue, so only platform operators may trigger it. */
  @Post('health/jobs')
  @PlatformAdminOnly('owner', 'operations')
  enqueueHealthJob() {
    return this.health.enqueueSmokeJob();
  }
}
