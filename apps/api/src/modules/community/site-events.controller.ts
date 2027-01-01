import { Controller, Get, Header, NotFoundException, Param } from '@nestjs/common';
import { EventService } from '@osutourney/community';
import { requireEntityId } from '../../entity-id.js';

@Controller('site/editions/:editionId/events')
export class SiteEventsController {
  constructor(private readonly events: EventService) {}

  @Get()
  list(@Param('editionId') editionId: string) {
    return this.events.listPublic(requireEntityId(editionId));
  }

  @Get('calendar.ics')
  @Header('Content-Type', 'text/calendar; charset=utf-8')
  async calendar(@Param('editionId') editionId: string) {
    const file = await this.events.calendar(requireEntityId(editionId));
    if (!file) throw new NotFoundException('Edition not found');
    return file;
  }
}
