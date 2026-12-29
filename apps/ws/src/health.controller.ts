import { Controller, Get } from '@nestjs/common';
import { loadWsEnv } from '@osutourney/config';

@Controller()
export class HealthController {
  private readonly env = loadWsEnv();

  @Get('health')
  getHealth() {
    return { ok: true as const, service: 'ws', region: this.env.REGION };
  }
}
