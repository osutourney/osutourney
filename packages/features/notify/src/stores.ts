/** What notify needs from its own table and the job history. `infrastructure/` answers it. */
import type { jobRuns } from '@osutourney/database/jobs';
import type { notifications } from '@osutourney/database/notify';

export type NotificationRow = typeof notifications.$inferSelect;
export type NewNotification = typeof notifications.$inferInsert;
export type NewDeliveryRun = typeof jobRuns.$inferInsert;

export type NotificationStore = {
  insert(values: NewNotification): Promise<NotificationRow | undefined>;
  notification(id: number): Promise<NotificationRow | undefined>;
  /** Newest first. */
  notifications(): Promise<NotificationRow[]>;
  update(id: number, patch: Partial<NewNotification>): Promise<void>;
  createRun(values: NewDeliveryRun): Promise<{ id: number } | undefined>;
  updateRun(id: number, patch: Partial<NewDeliveryRun>): Promise<void>;
};
