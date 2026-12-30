import { PoolReads } from './pool-reads.js';
import { EditionGates } from '../platform/edition-gates.js';
import { Readable } from 'node:stream';
import {
  Controller,
  Get,
  NotFoundException,
  Param,
  Query,
  ServiceUnavailableException,
  StreamableFile,
} from '@nestjs/common';
import { loadApiEnv } from '@osutourney/config';
import { zipPack } from '@osutourney/mappool';
import { createBlobStore, loadStorageConfig, type BlobStore } from '@osutourney/media';
import { requireEntityId } from '../../entity-id.js';
import { packLinkValid } from './pack-link.js';

/** Each download holds a connection for minutes: past this, ask to come back. */
const MAX_DOWNLOADS = 8;

@Controller('site/mappools')
export class PackDownloadController {
  private active = 0;
  private readonly storage: BlobStore = createBlobStore(loadStorageConfig(loadApiEnv()));
  private readonly secret = loadApiEnv().JWT_SECRET;

  constructor(
    private readonly reads: PoolReads,
    private readonly gates: EditionGates,
  ) {}

  @Get(':id/pack')
  async download(@Param('id') id: string, @Query('token') token?: string) {
    const mappoolId = requireEntityId(id);
    const pool = await this.reads.packPool(mappoolId);
    if (!pool || (!pool.published && !(token && packLinkValid(mappoolId, token, this.secret)))) {
      throw new NotFoundException('Mappool not found');
    }
    await this.gates.assertDonor(pool.edition_id);
    const files = await this.reads.packFiles(mappoolId);
    if (!files.length) throw new NotFoundException('This pool has no mappack');
    if (this.active >= MAX_DOWNLOADS) throw new ServiceUnavailableException('Too many downloads, try again shortly');
    this.active += 1;
    const stream = Readable.from(zipPack(files, (path) => this.storage.read(path)));
    stream.once('close', () => { this.active -= 1; });
    const name = pool.name.replace(/[^\w .-]+/g, '').trim() || `mappool-${mappoolId}`;
    return new StreamableFile(stream, { type: 'application/zip', disposition: `attachment; filename="${name}.zip"` });
  }
}
