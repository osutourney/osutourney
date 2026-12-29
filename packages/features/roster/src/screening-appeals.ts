import type { RosterSources } from './sources.js';
import type { AuditRecorder } from '@osutourney/audit';
import {
  APPEAL_MAX_FILES,
  APPEAL_MAX_FILE_BYTES,
  APPEAL_MAX_MESSAGES,
  appealContentType,
  appealsOpenForEdition,
  canFileAppeal,
  checkAppealFile,
  type ReviewScreeningAppealDto,
  type ScreeningAppealAttachment,
  type ScreeningAppealMessage,
} from '@osutourney/contracts/screening-appeal';
import { players, screenings, type DbPair } from '@osutourney/database';
import { and, eq, sql, type SQL } from 'drizzle-orm';
import { RosterError } from './roster-service.js';

export type AppealFile = { name: string; buffer: Buffer };

/** Port: where evidence files are persisted (implemented over the blob store by the API). */
export type AppealFileStorage = {
  save(screeningId: number, file: { name: string; contentType: string; buffer: Buffer }): Promise<ScreeningAppealAttachment>;
};

const FILE_ERRORS = {
  empty: 'The attached file is empty',
  too_large: `Each file must be at most ${APPEAL_MAX_FILE_BYTES / (1024 * 1024)} MB`,
  unsupported_type: 'Unsupported file type',
} as const;

/** What the screened player may see: never staff notes or the internal screening result. */
export type PlayerScreeningView = {
  id: number;
  status: string;
  appealable: boolean;
  appealStatus: string | null;
  canAppeal: boolean;
  /** `false` once the edition started: appeals can no longer be filed or decided. */
  appealsOpen: boolean;
  messages: ScreeningAppealMessage[];
};

function readMessages(value: unknown): ScreeningAppealMessage[] {
  return Array.isArray(value) ? value as ScreeningAppealMessage[] : [];
}

function safeFileName(name: string): string {
  return name.replace(/[\\/\u0000-\u001f]/g, '_').slice(-200) || 'file';
}

/** Throws a `RosterError` describing the first invalid file. */
export function assertAppealFiles(files: Array<{ name: string; size: number }>): void {
  if (files.length > APPEAL_MAX_FILES) {
    throw new RosterError(`At most ${APPEAL_MAX_FILES} files can be attached`, 'FILE_INVALID');
  }
  for (const file of files) {
    const check = checkAppealFile(file);
    if (check !== 'ok') throw new RosterError(`${file.name}: ${FILE_ERRORS[check]}`, 'FILE_INVALID');
  }
}

export class ScreeningAppealService {
  constructor(
    private readonly db: DbPair,
    private readonly audit: AuditRecorder,
    private readonly files: AppealFileStorage,
    private readonly sources: RosterSources,
  ) {}

  /** The signed-in player's screening for an edition, or `null` when they have none. */
  async getMine(edition_id: number, user_id: number): Promise<PlayerScreeningView | null> {
    const screening = await this.findOwnScreening(edition_id, user_id);
    return screening ? this.toView(screening, await this.editionStatus(edition_id)) : null;
  }

  async submitAsPlayer(input: {
    edition_id: number;
    user_id: number;
    message: string;
    files: AppealFile[];
  }) {
    assertAppealFiles(input.files.map((file) => ({ name: file.name, size: file.buffer.length })));
    const screening = await this.findOwnScreening(input.edition_id, input.user_id);
    if (!screening) throw new RosterError('You have no screening in this edition', 'NOT_FOUND');
    if (!screening.appealable) throw new RosterError('This screening cannot be appealed', 'INVALID_STATE');
    const editionStatus = await this.editionStatus(input.edition_id);
    if (!appealsOpenForEdition(editionStatus)) {
      throw new RosterError('Appeals are closed once the tournament has started', 'INVALID_STATE');
    }
    if (!canFileAppeal(screening, editionStatus)) throw new RosterError('This appeal was already decided', 'INVALID_STATE');
    if (readMessages(screening.appealMessages).length >= APPEAL_MAX_MESSAGES) {
      throw new RosterError('Appeal message limit reached', 'INVALID_STATE');
    }

    const attachments = await this.storeFiles(screening.id, input.files);
    const updated = await this.appendMessage(screening, {
      author_id: input.user_id,
      authorRole: 'player',
      via: 'web',
      message: input.message,
      attachments,
      createdAt: new Date().toISOString(),
    // Read by the write itself: staff may decide while the files upload.
    }, { appealStatus: sql`coalesce(${screenings.appealStatus}, 'pending')` });
    await this.audit({
      actor_id: input.user_id,
      action: 'screening.appeal.submit',
      entityType: 'screening',
      entityId: String(screening.id),
      before: screening,
      after: updated,
      metadata: { attachments: attachments.length },
    });
    return this.toView(updated, editionStatus);
  }

  /**
   * Staff (hosts, co-hosts, screeners): reply to the player and/or close the appeal.
   * Accepting an appeal approves the screening and the player, so they can play.
   */
  async review(screening_id: number, reviewer_id: number, input: ReviewScreeningAppealDto) {
    const [before] = await this.db.dbRead.select().from(screenings).where(eq(screenings.id, screening_id)).limit(1);
    if (!before) throw new RosterError('Screening not found', 'NOT_FOUND');
    if (before.appealStatus == null) throw new RosterError('This screening has no appeal', 'INVALID_STATE');
    if (before.appealStatus !== 'pending' && input.decision) {
      throw new RosterError('This appeal was already decided', 'INVALID_STATE');
    }
    if (input.decision && !appealsOpenForEdition(await this.editionStatus(before.edition_id))) {
      throw new RosterError('Appeals can only be decided before the tournament starts', 'INVALID_STATE');
    }

    const now = new Date();
    const patch: Partial<typeof screenings.$inferInsert> = !input.decision ? {}
      : input.decision === 'accepted'
        ? { appealStatus: 'accepted', status: 'approved', reviewer_id, reviewedAt: now }
        : { appealStatus: 'denied', reviewedAt: now };
    const message: ScreeningAppealMessage = {
      author_id: reviewer_id,
      authorRole: 'staff',
      via: 'dashboard',
      message: input.message ?? '',
      attachments: [],
      createdAt: now.toISOString(),
    };
    // A decision applies only to an appeal still open: two reviewers cannot both decide it.
    const open = input.decision ? eq(screenings.appealStatus, 'pending') : undefined;
    const updated = input.message
      ? await this.appendMessage(before, message, patch, open)
      : await this.patchScreening(before.id, patch, open);
    if (input.decision === 'accepted' && before.player_id != null) {
      await this.db.dbWrite.update(players)
        .set({ status: 'accepted', updatedAt: now })
        .where(eq(players.id, before.player_id));
    }
    await this.audit({
      actor_id: reviewer_id,
      action: input.decision ? 'screening.appeal.decide' : 'screening.appeal.reply',
      entityType: 'screening',
      entityId: String(screening_id),
      before,
      after: updated,
      metadata: { decision: input.decision ?? null, playerApproved: input.decision === 'accepted' },
    });
    return updated;
  }

  private async findOwnScreening(edition_id: number, user_id: number) {
    const [row] = await this.db.dbRead.select({ screening: screenings }).from(screenings)
      .innerJoin(players, eq(players.id, screenings.player_id))
      .where(and(eq(screenings.edition_id, edition_id), eq(players.user_id, user_id)))
      .limit(1);
    return row?.screening;
  }

  private async editionStatus(edition_id: number): Promise<string | undefined> {
    const edition = await this.sources.edition(edition_id);
    return edition?.status;
  }

  private toView(screening: typeof screenings.$inferSelect, editionStatus?: string): PlayerScreeningView {
    return {
      id: screening.id,
      status: screening.status,
      appealable: screening.appealable,
      appealStatus: screening.appealStatus,
      canAppeal: canFileAppeal(screening, editionStatus ?? ''),
      appealsOpen: appealsOpenForEdition(editionStatus),
      messages: readMessages(screening.appealMessages),
    };
  }

  private storeFiles(screening_id: number, files: AppealFile[]) {
    return Promise.all(files.map((file) => {
      const name = safeFileName(file.name);
      const contentType = appealContentType(name);
      if (!contentType) throw new RosterError(`${name}: ${FILE_ERRORS.unsupported_type}`, 'FILE_INVALID');
      return this.files.save(screening_id, { name, contentType, buffer: file.buffer });
    }));
  }

  /** Atomic jsonb append so two simultaneous messages never overwrite each other. */
  private async appendMessage(
    before: typeof screenings.$inferSelect,
    message: ScreeningAppealMessage,
    patch: Omit<Partial<typeof screenings.$inferInsert>, 'appealStatus'> & { appealStatus?: string | SQL | null },
    condition?: SQL,
  ) {
    const [updated] = await this.db.dbWrite.update(screenings).set({
      ...patch,
      appealMessages: sql`${screenings.appealMessages} || ${JSON.stringify([message])}::jsonb`,
      updatedAt: new Date(),
    }).where(and(eq(screenings.id, before.id), condition)).returning();
    if (!updated) throw new RosterError('This appeal was already decided', 'INVALID_STATE');
    return updated;
  }

  private async patchScreening(id: number, patch: Partial<typeof screenings.$inferInsert>, condition?: SQL) {
    const [updated] = await this.db.dbWrite.update(screenings)
      .set({ ...patch, updatedAt: new Date() }).where(and(eq(screenings.id, id), condition)).returning();
    if (!updated) throw new RosterError('This appeal was already decided', 'INVALID_STATE');
    return updated;
  }
}
