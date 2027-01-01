import { Body, Controller, Delete, Get, Param, Patch, Post, Req } from '@nestjs/common';
import { EventService } from '@osutourney/community';
import { EventDiscordPicker } from './event-discord-targets.js';
import { createEventSchema, updateEventSchema } from '@osutourney/contracts/events';
import { StaffCapability } from '@osutourney/roster';
import { actingUserId } from '../../acting-user.js';
import { requireEntityId } from '../../entity-id.js';
import type { AuthRequest } from '../identity/auth-request.js';
import { RequireStaffCapability } from '../roster/require-staff-capability.decorator.js';

/** Staff announcements of an edition. */
@Controller('dashboard/editions/:editionId/events')
export class EventsController {
  constructor(private readonly events: EventService, private readonly discord: EventDiscordPicker) {}

  @Get('discord-targets')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  discordTargets(@Param('editionId') editionId: string) {
    return this.discord.targets(requireEntityId(editionId));
  }

  @Get()
  @RequireStaffCapability(StaffCapability.ReadDashboard)
  list(@Param('editionId') editionId: string) {
    return this.events.list(requireEntityId(editionId));
  }

  @Post()
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  create(@Param('editionId') editionId: string, @Req() request: AuthRequest, @Body() body: unknown) {
    return this.events.create(requireEntityId(editionId), createEventSchema.parse(body), actingUserId(request));
  }

  @Patch(':id')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  update(@Param('editionId') editionId: string, @Param('id') id: string, @Body() body: unknown) {
    return this.events.update(requireEntityId(editionId), requireEntityId(id, 'Event'), updateEventSchema.parse(body));
  }

  @Delete(':id')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  remove(@Param('editionId') editionId: string, @Param('id') id: string) {
    return this.events.remove(requireEntityId(editionId), requireEntityId(id, 'Event'));
  }
}
