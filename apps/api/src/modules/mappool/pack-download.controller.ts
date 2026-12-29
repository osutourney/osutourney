import { Readable } from 'node:stream';
import {
  Controller, Get, Inject, NotFoundException, Param, Query, ServiceUnavailableException, StreamableFile,
} from '@nestjs/common';
import { BillingService } from '@osutourney/billing';
import { loadEnv } from '@osutourney/config';
import type { Database } from '@osutourney/database';
import { listPackFiles, readPackPool, zipPack } from '@osutourney/mappool';
import { createBlobStore, loadStorageConfig, type BlobStore } from '@osutourney/media';
import { assertEditionDonorAccess } from '../../billing-gates.js';
import { requireEntityId } from '../../entity-id.js';
import { DB_READ } from '../data.module.js';
import { packLinkValid } from './pack-link.js';

/** Each download holds a connection for minutes: past this, ask to come back. */
const MAX_DOWNLOADS = 8;

@Controller('site/mappools')
export class PackDownloadController {
  private active = 0;
  private readonly storage: BlobStore = createBlobStore(loadStorageConfig(process.env));
  private readonly secret = loadEnv().JWT_SECRET;

  constructor(
    @Inject(DB_READ) private readonly dbRead: Database,
    private readonly billing: BillingService,
  ) {}

  @Get(':id/pack')
  async download(@Param('id') id: string, @Query('token') token?: string) {
    const mappoolId = requireEntityId(id);
    const pool = await readPackPool(this.dbRead, mappoolId);
    if (!pool || (!pool.published && !(token && packLinkValid(mappoolId, token, this.secret)))) {
      throw new NotFoundException('Mappool not found');
    }
    await assertEditionDonorAccess(this.billing, this.dbRead, pool.edition_id);
    const files = await listPackFiles(this.dbRead, mappoolId);
    if (!files.length) throw new NotFoundException('This pool has no mappack');
    if (this.active >= MAX_DOWNLOADS) throw new ServiceUnavailableException('Too many downloads, try again shortly');
    this.active += 1;
    const stream = Readable.from(zipPack(files, (path) => this.storage.read(path)));
    stream.once('close', () => { this.active -= 1; });
    const name = pool.name.replace(/[^\w .-]+/g, '').trim() || `mappool-${mappoolId}`;
    return new StreamableFile(stream, { type: 'application/zip', disposition: `attachment; filename="${name}.zip"` });
  }
}
