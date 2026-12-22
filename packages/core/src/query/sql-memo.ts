// packages/core/src/query/sql-memo.ts

/** An app runs the same few hundred statements; the bounds keep one with literal SQL in check. */
const MAX_STATEMENTS = 1_000;
const MAX_SQL_LENGTH = 4_096;

/**
 * Remembers `compute(sql)` per statement text, for a pure function of the SQL that runs on every
 * captured query. Emptied when full; a statement over {@link MAX_SQL_LENGTH} is never kept.
 */
export function memoizeBySql<T extends string | boolean>(
  compute: (sql: string) => T,
): (sql: string) => T {
  const known = new Map<string, T>();
  return (sql) => {
    const cached = known.get(sql);
    if (cached !== undefined) return cached;
    const value = compute(sql);
    if (sql.length <= MAX_SQL_LENGTH) {
      if (known.size >= MAX_STATEMENTS) known.clear();
      known.set(sql, value);
    }
    return value;
  };
}
