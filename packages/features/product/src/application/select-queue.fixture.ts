/** Test double of a Drizzle reader: each `select()` answers the next list of rows, whatever the query is. */
export function selectQueue(answers: ReadonlyArray<readonly unknown[]>) {
  const queue = [...answers];
  const query = (rows: readonly unknown[]): unknown => new Proxy({}, {
    get: (_target, key) => key === 'then'
      ? (resolve: (value: unknown) => unknown) => Promise.resolve(rows).then(resolve)
      : () => query(rows),
  });
  return { select: () => query(queue.shift() ?? []), left: () => queue.length };
}
