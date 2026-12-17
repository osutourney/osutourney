import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import {
  createRevealSchema,
  generateSlidesSchema,
  generateTemplateSlidesSchema,
  reorderSlidesSchema,
  revealTemplateSchema,
  searchRevealsSchema,
  updateRevealSchema,
  updateRevealSlideSchema,
} from '@osutourney/contracts';
import { RevealService } from '@osutourney/reveal';
import { StaffCapability } from '@osutourney/roster';
import { RequireStaffCapability } from '../roster/require-staff-capability.decorator.js';
import { requireEntityId } from '../../entity-id.js';
import { respondList } from '../../list-page.js';

@Controller()
export class RevealController {
  constructor(private readonly service: RevealService) {}

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('reveals')
  async list(@Query('edition_id') edition_id: string, @Query() query?: Record<string, string>) {
    const rows = await this.service.list(requireEntityId(edition_id, 'Edition'));
    return respondList(rows as Array<Record<string, unknown>>, query, {
      keys: ['name', 'status'],
    });
  }

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Post('dashboard/reveals/search')
  async dashboardSearch(@Body() body: unknown) {
    const input = searchRevealsSchema.parse(body ?? {});
    const rows = await this.service.search(input);
    return respondList(rows as Array<Record<string, unknown>>, input, {
      keys: ['name', 'status'],
      filter: (row, record) => {
        if (record.status && String(row.status ?? '') !== record.status) return false;
        return true;
      },
    });
  }

  @Post('site/reveals/search')
  async search(@Body() body: unknown) {
    const input = searchRevealsSchema.parse(body ?? {});
    const rows = await this.service.search(input);
    return respondList(rows as Array<Record<string, unknown>>, input, {
      keys: ['name', 'status'],
      filter: (row, record) => {
        if (record.status && String(row.status ?? '') !== record.status) return false;
        return true;
      },
    });
  }

  @Get('site/reveals/present/:token')
  present(@Param('token') token: string) {
    return this.service.getByPresentToken(token);
  }

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('reveals/:id')
  get(@Param('id') id: string) {
    return this.service.getRevealWithSlides(requireEntityId(id, 'Reveal'));
  }

  @RequireStaffCapability(StaffCapability.CustomizePortal)
  @Post('reveals')
  create(@Body() body: unknown) {
    return this.service.create(createRevealSchema.parse(body));
  }

  @RequireStaffCapability(StaffCapability.CustomizePortal)
  @Patch('reveals/:id')
  update(@Param('id') id: string, @Body() body: unknown) {
    return this.service.update(requireEntityId(id, 'Reveal'), updateRevealSchema.parse(body));
  }

  @RequireStaffCapability(StaffCapability.CustomizePortal)
  @Delete('reveals/:id')
  remove(@Param('id') id: string) {
    return this.service.remove(requireEntityId(id, 'Reveal'));
  }

  @RequireStaffCapability(StaffCapability.CustomizePortal)
  @Post('reveals/:id/publish')
  publish(@Param('id') id: string) {
    return this.service.publishReveal(requireEntityId(id, 'Reveal'));
  }

  @RequireStaffCapability(StaffCapability.CustomizePortal)
  @Post('reveals/:id/present-token')
  presentToken(@Param('id') id: string) {
    return this.service.ensurePresentToken(requireEntityId(id, 'Reveal'));
  }

  @RequireStaffCapability(StaffCapability.CustomizePortal)
  @Post(['reveals/:id/slides/generate', 'reveals/:id/generate-slides'])
  generate(@Param('id') id: string, @Body() body: unknown) {
    return this.service.generateSlides(requireEntityId(id, 'Reveal'), generateSlidesSchema.parse(body ?? {}).slides);
  }

  @RequireStaffCapability(StaffCapability.CustomizePortal)
  @Post('reveals/:id/example-slides')
  example(@Param('id') id: string) {
    return this.service.generateExampleSlides(requireEntityId(id, 'Reveal'));
  }

  @RequireStaffCapability(StaffCapability.CustomizePortal)
  @Post('reveals/:id/slides/generate-template')
  generateTemplate(@Param('id') id: string, @Body() body: unknown) {
    return this.service.generateSlidesFromTemplate(requireEntityId(id, 'Reveal'), generateTemplateSlidesSchema.parse(body).template);
  }

  @RequireStaffCapability(StaffCapability.CustomizePortal)
  @Patch('reveals/:id/slides/order')
  reorder(@Param('id') id: string, @Body() body: unknown) {
    return this.service.reorderSlides(requireEntityId(id, 'Reveal'), reorderSlidesSchema.parse(body).ids);
  }

  @RequireStaffCapability(StaffCapability.CustomizePortal)
  @Post('reveals/:id/slides/reorder')
  reorderPost(@Param('id') id: string, @Body() body: unknown) {
    return this.service.reorderSlides(requireEntityId(id, 'Reveal'), reorderSlidesSchema.parse(body).ids);
  }

  @RequireStaffCapability(StaffCapability.CustomizePortal)
  @Patch('reveals/:id/slides/:slideId')
  updateSlide(@Param('id') id: string, @Param('slideId') slideId: string, @Body() body: unknown) {
    return this.service.updateSlide(
      requireEntityId(id, 'Reveal'),
      requireEntityId(slideId, 'Slide'),
      updateRevealSlideSchema.parse(body),
    );
  }

  @RequireStaffCapability(StaffCapability.CustomizePortal)
  @Post('reveals/:id/slides/:slideId/reset-template')
  resetSlide(
    @Param('id') id: string,
    @Param('slideId') slideId: string,
    @Body() body: unknown,
  ) {
    const template = body && typeof body === 'object' && 'template' in body
      ? revealTemplateSchema.parse((body as { template: unknown }).template)
      : 'Title';
    return this.service.resetSlideTemplate(
      requireEntityId(id, 'Reveal'),
      requireEntityId(slideId, 'Slide'),
      template,
    );
  }
}
