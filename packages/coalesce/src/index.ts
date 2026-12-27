/**
 * In-process singleflight: N identical keys share one in-flight promise.
 */
export function createCoalescer<T>() {
  const inflight = new Map<string, Promise<T>>();

  return async function coalesce(key: string, load: () => Promise<T>): Promise<T> {
    const existing = inflight.get(key);
    if (existing) {
      return existing;
    }

    const promise = load().finally(() => {
      inflight.delete(key);
    });
    inflight.set(key, promise);
    return promise;
  };
}
