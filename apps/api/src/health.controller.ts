import { Controller, Get, Post } from '@nestjs/common';
import { HealthService } from './health.service.js';

@Controller()
export class HealthController {
  constructor(private readonly health: HealthService) {}

  @Get('health')
  getHealth() {
    return this.health.status();
  }

  @Post('health/jobs')
  enqueueHealthJob() {
    return this.health.enqueueSmokeJob();
  }
}
