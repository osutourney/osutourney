export type StaleCacheOptions = {
  /** Served without asking again while younger than this. */
  freshMs: number;
  /** Older than `freshMs`: served at once while one refresh runs. Older than this: waits. */
  maxAgeMs: number;
  /** Entries kept; the oldest ones go first. */
  maxEntries?: number;
  /** A refresh that failed with this error proves the kept value wrong: drop it. */
  invalidates?: (error: unknown) => boolean;
  now?: () => number;
};

/**
 * In-memory stale-while-revalidate cache with one load per key at a time. Failures are never
 * cached: without a usable value the error reaches the caller.
 */
export class StaleCache<T> {
  private readonly entries = new Map<string, { value: T; at: number }>();
  private readonly loading = new Map<string, Promise<T>>();
  private readonly now: () => number;

  constructor(private readonly options: StaleCacheOptions) {
    this.now = options.now ?? Date.now;
  }

  async get(key: string, load: () => Promise<T>): Promise<T> {
    const entry = this.entries.get(key);
    const age = entry ? this.now() - entry.at : Infinity;
    if (entry && age < this.options.freshMs) return entry.value;
    const next = this.refresh(key, load);
    if (!entry || age >= this.options.maxAgeMs) return next;
    // The caller already has an answer; a failed refresh is retried by the next one.
    next.catch(() => undefined);
    return entry.value;
  }

  private refresh(key: string, load: () => Promise<T>): Promise<T> {
    const running = this.loading.get(key);
    if (running) return running;
    const task = load()
      .then((value) => {
        this.entries.delete(key);
        this.entries.set(key, { value, at: this.now() });
        const oldest = this.entries.keys().next().value;
        if (this.entries.size > (this.options.maxEntries ?? 5_000) && oldest !== undefined) this.entries.delete(oldest);
        return value;
      })
      .catch((error: unknown) => {
        if (this.options.invalidates?.(error)) this.entries.delete(key);
        throw error;
      })
      .finally(() => this.loading.delete(key));
    this.loading.set(key, task);
    return task;
  }
}
