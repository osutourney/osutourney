import { auditDirectory } from './audit-directory.js';
import { Controller, Get, Inject, Module, NotFoundException, Param, Query } from '@nestjs/common';
import {
  getAuditByEdition,
  listAuditByEdition,
  listAuditByGuild,
  listEventsByEdition,
} from '@osutourney/audit';
import type { Database } from '@osutourney/database';
import { StaffCapability } from '@osutourney/roster';
import { DB_READ } from '../data.module.js';
import { RequireStaffCapability } from '../roster/require-staff-capability.decorator.js';
import { RosterModule } from '../roster/roster.module.js';
import { requireEntityId } from '../../entity-id.js';

@Controller('dashboard/editions/:id')
class EditionAuditController {
  constructor(@Inject(DB_READ) private readonly dbRead: Database) {}

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('audit-logs')
  auditLogs(@Param('id') id: string, @Query() query: Record<string, string>) {
    return listAuditByEdition(this.dbRead, auditDirectory(this.dbRead), requireEntityId(id), query);
  }

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('audit-logs/:logId')
  async auditLog(@Param('id') id: string, @Param('logId') logId: string) {
    const row = await getAuditByEdition(this.dbRead, auditDirectory(this.dbRead), requireEntityId(id), requireEntityId(logId));
    if (!row) throw new NotFoundException('Audit log not found');
    return row;
  }

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('events')
  events(@Param('id') id: string) {
    return listEventsByEdition(this.dbRead, requireEntityId(id));
  }
}

@Controller('dashboard/guilds/:guildId')
class GuildAuditController {
  constructor(@Inject(DB_READ) private readonly dbRead: Database) {}

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('audit-logs')
  auditLogs(@Param('guildId') guildId: string, @Query('limit') _limit?: string) {
    return listAuditByGuild(this.dbRead, auditDirectory(this.dbRead), guildId);
  }
}

@Module({
  imports: [RosterModule],
  controllers: [EditionAuditController, GuildAuditController],
})
export class AuditModule {}
