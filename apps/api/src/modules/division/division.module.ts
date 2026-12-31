import { CompetitionObserver } from '../competition/competition-observer.js';
import { divisionRepository } from '../tournament/tournament-sources.js';
import { assignmentRepository, divisionModeSources } from '@osutourney/wiring';
import {
  BadRequestException, Body, Controller, Get, Inject, Module, Param, Post, Query, Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { createAuditWriter } from '@osutourney/audit';
import {
  assignDivisionSchema,
  autoAssignDivisionsSchema,
  beginCompetitionSchema,
  completeDivisionSchema,
  confirmDivisionWinnerSchema,
  finalizeAssignmentSchema,
  listDivisionPoolSchema,
  previewDivisionAssignmentSchema,
  setDivisionModeSchema,
  startDivisionSchema,
} from '@osutourney/contracts/divisions';
import type { Database } from '@osutourney/database';
import { StaffCapability } from '@osutourney/roster';
import {
  assignDivisions, assignToSingleDivision, autoAssignDivisions, beginCompetition, completeDivision,
  confirmDivisionWinner, finalizeAssignment,
  listDivisionPool, previewDivisionAssignment, setDivisionMode, startDivision,
} from '@osutourney/tournament';
import { ZodError, type ZodTypeAny } from 'zod';
import { DB_READ, DB_WRITE } from '../data.module.js';
import { RosterModule } from '../roster/roster.module.js';
import { RequireStaffCapability } from '../roster/require-staff-capability.decorator.js';
import { respondList } from '../../list-page.js';

function parseBody<T extends ZodTypeAny>(schema: T, body: unknown): ReturnType<T['parse']> {
  try {
    return schema.parse(body ?? {});
  } catch (error) {
    if (error instanceof ZodError
      || (error && typeof error === 'object' && (error as { name?: string }).name === 'ZodError')) {
      const flattened = typeof (error as ZodError).flatten === 'function'
        ? (error as ZodError).flatten()
        : { formErrors: [String(error)], fieldErrors: {} };
      throw new BadRequestException(flattened);
    }
    throw error;
  }
}

type AuthRequest = Request & { userId?: string };

@Controller('dashboard/divisions')
class DivisionAssignmentController {
  constructor(
    @Inject(DB_READ) private readonly dbRead: Database,
    @Inject(DB_WRITE) private readonly dbWrite: Database,
  ) {}

  private repo() { return assignmentRepository(this.dbRead, this.dbWrite); }
  private audit() { return createAuditWriter(this.dbWrite); }
  private observer() { return new CompetitionObserver(this.dbRead, this.dbWrite); }

  @Get('pool')
  @RequireStaffCapability(StaffCapability.ReadDashboard)
  async pool(@Query() query: unknown) {
    const input = parseBody(listDivisionPoolSchema, query);
    const rows = await listDivisionPool(this.repo(), input.edition_id, input.type, input.unassignedOnly);
    const record = query && typeof query === 'object' ? query as Record<string, string> : {};
    return respondList(rows as Array<Record<string, unknown>>, record, {
      keys: ['name', 'username'],
      filter: (row, params) => {
        const division = String(row.division_id ?? row.divisionId ?? '');
        if (params.scope === '__none__' && division) return false;
        if (params.scope && params.scope !== '__none__' && division !== params.scope) return false;
        return true;
      },
      extraMeta: {
        members: (rows as Array<Record<string, unknown>>).filter((row) => String(row.division_id ?? row.divisionId ?? '') === (record.division_id ?? '')).length,
        unassigned: (rows as Array<Record<string, unknown>>).filter((row) => !(row.division_id ?? row.divisionId)).length,
      },
    });
  }

  @Get('recommendations')
  @RequireStaffCapability(StaffCapability.ReadDashboard)
  recommendations(@Query() query: unknown) {
    const input = parseBody(previewDivisionAssignmentSchema, query);
    return previewDivisionAssignment(this.repo(), input.edition_id, input.type);
  }

  @Post('preview')
  @RequireStaffCapability(StaffCapability.ReadDashboard)
  preview(@Body() body: unknown) {
    const input = parseBody(autoAssignDivisionsSchema, { ...(body as object), dryRun: true });
    return autoAssignDivisions(this.repo(), this.audit(), input);
  }

  @Post('auto')
  @RequireStaffCapability(StaffCapability.ManageAll)
  auto(@Body() body: unknown, @Req() request: AuthRequest) {
    const input = parseBody(autoAssignDivisionsSchema, body);
    return autoAssignDivisions(this.repo(), this.audit(), input, request.userId);
  }

  @Post('assign')
  @RequireStaffCapability(StaffCapability.ManageAll)
  assign(@Body() body: unknown, @Req() request: AuthRequest) {
    const input = parseBody(assignDivisionSchema, body);
    return assignDivisions(this.repo(), this.audit(), input, request.userId);
  }

  @Post('finalize')
  @RequireStaffCapability(StaffCapability.ManageAll)
  async finalize(@Body() body: unknown, @Req() request: AuthRequest) {
    const input = parseBody(finalizeAssignmentSchema, body);
    const result = await finalizeAssignment(this.repo(), this.audit(), input, request.userId);
    await this.observer().assignmentChanged(input.edition_id);
    return result;
  }

  @Post('begin-competition')
  @RequireStaffCapability(StaffCapability.ManageAll)
  async begin(@Body() body: unknown, @Req() request: AuthRequest) {
    const input = parseBody(beginCompetitionSchema, body);
    const result = await beginCompetition(this.repo(), this.audit(), input, request.userId);
    await this.observer().assignmentChanged(input.edition_id);
    return result;
  }

  @Post('mode')
  @RequireStaffCapability(StaffCapability.ManageAll)
  async mode(@Body() body: unknown, @Req() request: AuthRequest) {
    const input = parseBody(setDivisionModeSchema, body);
    const result = await setDivisionMode(
      divisionRepository(this.dbRead, this.dbWrite), divisionModeSources(this.dbWrite), this.audit(),
      input, request.userId,
    );
    // Read from the primary: the other divisions were deleted a moment ago.
    if (!input.multiDivision) {
      await assignToSingleDivision(
        assignmentRepository(this.dbWrite, this.dbWrite), this.audit(), input.edition_id, request.userId,
      );
    }
    await this.observer().assignmentChanged(input.edition_id);
    return result;
  }

  @Post('start/:id')
  @RequireStaffCapability(StaffCapability.ManageAll)
  start(@Param('id') id: string, @Body() body: unknown, @Req() request: AuthRequest) {
    const input = parseBody(startDivisionSchema, { ...(body as object), division_id: id });
    return startDivision(this.repo(), this.audit(), input, request.userId);
  }

  @Post('complete/:id')
  @RequireStaffCapability(StaffCapability.ManageAll)
  async complete(@Param('id') id: string, @Body() body: unknown, @Req() request: AuthRequest) {
    const input = parseBody(completeDivisionSchema, { ...(body as object), division_id: id });
    const result = await completeDivision(this.repo(), this.audit(), input, request.userId);
    await this.observer().assignmentChanged(input.edition_id);
    return result;
  }

  @Post('confirm-winner/:id')
  @RequireStaffCapability(StaffCapability.ManageAll)
  confirmWinner(@Param('id') id: string, @Body() body: unknown, @Req() request: AuthRequest) {
    const input = parseBody(confirmDivisionWinnerSchema, { ...(body as object), division_id: id });
    return confirmDivisionWinner(this.repo(), this.audit(), input, request.userId);
  }
}

@Module({ imports: [RosterModule], controllers: [DivisionAssignmentController] })
export class DivisionModule {}
