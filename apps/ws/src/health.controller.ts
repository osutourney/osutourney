import { Controller, Get } from '@nestjs/common';
import { loadEnv } from '@osutourney/config';

@Controller()
export class HealthController {
  private readonly env = loadEnv();

  @Get('health')
  getHealth() {
    return { ok: true as const, service: 'ws', region: this.env.REGION };
  }
}
