import type { RosterStore } from '../stores.js';
import type { RosterSources } from '../sources.js';
import { randomUUID } from 'node:crypto';
import type { AuditRecorder } from '@osutourney/audit';
import type { RosterAutoScreenProgress, ScreenPlayerDto } from '@osutourney/contracts';
import { publishRealtime } from '@osutourney/realtime';
import { QUEUE_NAMES } from '@osutourney/contracts';
import { RosterError, checkEditionEligibility } from '../roster-support.js';

/** Review of registrations, by staff or by the automatic rules. */
export class Screenings {
  constructor(
    private readonly store: RosterStore,
    private readonly audit: AuditRecorder,
    private readonly sources: RosterSources,
  ) {}

  private async assertEditionStage(editionId: number, stages: string[], code = 'INVALID_EDITION_STAGE') {
    const edition = await this.sources.edition(editionId);
    if (!edition) throw new RosterError('Edition not found', 'NOT_FOUND');
    if (!stages.includes(edition.status)) throw new RosterError(`Edition stage is ${edition.status}`, code);
    return edition;
  }

  async screenPlayer(input: ScreenPlayerDto, options: { quiet?: boolean } = {}) {
    await this.assertEditionStage(input.edition_id, ['screening']);
    const player = await this.store.teams.player(input.player_id);
    if (!player) throw new RosterError('Player not found', 'NOT_FOUND');
    if (player.edition_id !== input.edition_id) throw new RosterError('Player belongs to another edition', 'EDITION_MISMATCH');
    const existing = await this.store.screenings.ofPlayer(input.edition_id, input.player_id);
    const values = { ...input, reviewedAt: input.status === 'pending' ? null : new Date(), updatedAt: new Date() };
    const screening = existing
      ? await this.store.screenings.update(existing.id, values)
      : await this.store.screenings.insert(values);
    if (!screening) throw new RosterError('Screening could not be saved');
    if (!options.quiet) {
      await this.audit({ action: 'screening.save', entityType: 'screening', entityId: String(screening.id), before: existing, after: screening });
    }
    return screening;
  }

  async revertScreening(id: number) {
    const before = await this.store.screenings.screening(id);
    if (!before) throw new RosterError('Screening not found', 'NOT_FOUND');
    await this.assertEditionStage(before.edition_id, ['screening'], 'SCREENING_CLOSED');
    if (before.status === 'pending') return before;
    const updated = await this.store.screenings.transaction(async (tx) => {
      // The player goes back with the review: an accepted one could still be drafted or assigned.
      if (before.player_id != null) {
        await tx.releasePlayer(before.player_id);
      }
      return tx.update(id, {
        status: 'pending', result: {}, notes: null, reviewedAt: null, updatedAt: new Date(),
        // An open appeal was against the decision being undone, and would block the edition start.
        appealStatus: before.appealStatus === 'pending' ? null : before.appealStatus,
      });
    });
    await this.audit({ action: 'screening.revert', entityType: 'screening', entityId: String(id), before, after: updated });
    return updated;
  }

  listScreenings(edition_id: number) {
    return this.store.screenings.list(edition_id);
  }

  async finalizeScreening(
    id: number,
    status: 'approved' | 'rejected',
    input: {
      reviewer_id?: number | null;
      result?: Record<string, unknown>;
      notes?: string | null;
      appealable?: boolean;
    },
    options: { quiet?: boolean } = {},
  ) {
    const before = await this.store.screenings.screening(id);
    if (!before) throw new RosterError('Screening not found', 'NOT_FOUND');
    await this.assertEditionStage(before.edition_id, ['screening'], 'SCREENING_CLOSED');
    const updated = await this.store.screenings.update(id, {
      ...input,
      status,
      reviewedAt: new Date(),
      updatedAt: new Date(),
    });
    if (before.player_id != null) {
      await this.store.teams.updatePlayer(before.player_id, {
        status: status === 'approved' ? 'accepted' : 'rejected',
        updatedAt: new Date(),
      });
    }
    if (!options.quiet) {
      await this.audit({ action: 'screening.finalize', entityType: 'screening', entityId: String(id), before, after: updated });
    }
    return updated;
  }

  /**
   * Automatic approval of a player nobody has decided on. The conditions are part of the writes:
   * staff keep reviewing while the job runs, and their decision stays.
   */
  private async approvePending(edition_id: number, player_id: number) {
    return this.store.screenings.transaction(async (tx) => {
      await tx.addPending(edition_id, player_id);
      if (!await tx.acceptRegistered(player_id)) return false;
      // Rolls the player back too.
      if (!await tx.approvePending(edition_id, player_id, { auto: true, reasons: [] })) {
        throw new RosterError('Screening was already decided', 'INVALID_STATE');
      }
      return true;
    });
  }

  /**
   * Enqueue a single worker job that auto-approves pending players who pass
   * edition eligibility. Returns the job_run row for progress polling.
   */
  async enqueueAutoScreen(
    edition_id: number,
    queue: { add: (name: string, data: unknown, options?: { jobId?: string }) => Promise<{ id?: string }> },
  ) {
    await this.assertEditionStage(edition_id, ['screening'], 'SCREENING_CLOSED');
    const event_id = randomUUID();
    const run = await this.store.jobs.create({
      jobName: QUEUE_NAMES.rosterAutoScreen,
      status: 'queued',
      input: { edition_id, event_id, mode: 'approve_passers' },
      output: { total: 0, done: 0, approved: 0, skipped: 0, failed: 0 },
    });
    if (!run) throw new RosterError('Job run could not be created');
    const payload = {
      event_id,
      edition_id,
      job_run_id: run.id,
      mode: 'approve_passers' as const,
    };
    const job = await queue.add(QUEUE_NAMES.rosterAutoScreen, payload, { jobId: event_id });
    const updated = await this.store.jobs.update(run.id, { jobId: String(job.id ?? event_id) });
    await this.audit({
      action: 'screening.auto_approve.enqueue',
      entityType: 'edition',
      entityId: String(edition_id),
      after: payload,
    });
    return updated ?? { ...run, jobId: String(job.id ?? event_id) };
  }

  getJobRun(id: number) {
    return this.store.jobs.find(id).then((run) => run ?? null);
  }

  /**
   * Worker entry: approve every pending player that passes edition rank/country rules.
   * Progress goes over WS (`screening.auto_approve.progress`); job_runs is updated sparingly.
   */
  async runAutoScreen(
    edition_id: number,
    options: {
      job_run_id?: number;
      onProgress?: (progress: RosterAutoScreenProgress) => Promise<void> | void;
    } = {},
  ) {
    await this.assertEditionStage(edition_id, ['screening'], 'SCREENING_CLOSED');
    const edition = await this.sources.edition(edition_id);
    if (!edition) throw new RosterError('Edition not found', 'NOT_FOUND');

    const allPlayers = await this.store.teams.playersOfEdition(edition_id);
    const existingScreenings = await this.listScreenings(edition_id);
    const screeningByPlayer = new Map(
      existingScreenings
        .filter((row) => row.player_id != null)
        .map((row) => [row.player_id as number, row]),
    );

    const pending = allPlayers.filter((player) => {
      const screening = screeningByPlayer.get(player.id);
      return player.status === 'registered' && (!screening || screening.status === 'pending');
    });

    const progress: RosterAutoScreenProgress = {
      total: pending.length,
      done: 0,
      approved: 0,
      skipped: 0,
      failed: 0,
    };
    const room = `edition:${edition_id}`;
    const persistEvery = 25;
    const publish = async (forcePersist = false) => {
      const shouldPersist = forcePersist
        || progress.done === 0
        || progress.done === progress.total
        || progress.done % persistEvery === 0;
      if (shouldPersist && options.job_run_id != null) {
        await this.store.jobs.update(options.job_run_id, { output: progress });
      }
      await publishRealtime({
        room,
        event: 'screening.auto_approve.progress',
        data: {
          edition_id,
          job_run_id: options.job_run_id ?? null,
          status: progress.done >= progress.total ? 'completed' : 'running',
          ...progress,
        },
      });
      await options.onProgress?.(progress);
    };
    await publish(true);

    for (const player of pending) {
      try {
        const check = checkEditionEligibility(edition, {
          rank: player.rank,
          bws: player.bws,
          tier: player.tier,
          country: player.country,
          profile: player.profile,
        });
        if (!check.ok) {
          progress.skipped += 1;
          progress.done += 1;
          await publish();
          continue;
        }
        if (await this.approvePending(edition_id, player.id)) progress.approved += 1;
        else progress.skipped += 1;
      } catch {
        progress.failed += 1;
      }
      progress.done += 1;
      await publish();
    }

    await publish(true);
    await this.audit({
      action: 'screening.auto_approve.complete',
      entityType: 'edition',
      entityId: String(edition_id),
      after: {
        edition_id,
        job_run_id: options.job_run_id ?? null,
        status: 'completed',
        ...progress,
      },
      metadata: { edition_id },
    });
    return progress;
  }

  listAppeals(edition_id: number) {
    return this.store.screenings.appeals(edition_id);
  }
}
