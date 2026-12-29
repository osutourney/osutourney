import { Controller, Get } from '@nestjs/common';
import {
  getRefereeClientReleasesCatalog,
  getRefereeDesktopPolicy,
} from '../../lib/referee-releases.service.js';

/** Public alias matching Go `GET /referee/releases`. */
@Controller('referee')
export class RefereeClientReleasesController {
  @Get('releases')
  releases() {
    return getRefereeClientReleasesCatalog();
  }

  @Get('desktop-policy')
  desktopPolicy() {
    return getRefereeDesktopPolicy();
  }
}
