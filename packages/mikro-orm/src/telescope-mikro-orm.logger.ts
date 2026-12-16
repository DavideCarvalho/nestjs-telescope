// packages/mikro-orm/src/telescope-mikro-orm.logger.ts

// Namespace import: `markCoveredByTelescope` is new in core 3, so with core 2 the call below is skipped.
import * as telescope from '@dudousxd/nestjs-telescope';
import {
  EntryType,
  queryFamilyHash,
  type RecordInput,
  telescopeRecord,
} from '@dudousxd/nestjs-telescope';
import { DefaultLogger, type LogContext, type LoggerOptions } from '@mikro-orm/core';

export interface TelescopeLoggerOptions {
  /** Queries at/above this many ms get a 'slow' tag. Default 100. */
  slowMs?: number;
  /**
   * Suppress MikroORM's own console output while still recording into Telescope.
   * Enable this when `debug` is only turned on to feed Telescope and you don't
   * want every query echoed to stdout. Default false.
   */
  silent?: boolean;
}

/** A MikroORM DefaultLogger subclass that tees every executed query into
 *  `record`, while preserving MikroORM's own logging behavior via super.
 *  When `record` is omitted, each `logQuery` lazily resolves the boot-time
 *  `telescopeRecord` global sink instead — see {@link telescopeMikroOrmLogger}. */
export class TelescopeMikroOrmLogger extends DefaultLogger {
  constructor(
    options: LoggerOptions,
    private readonly _record: ((input: RecordInput) => void) | undefined,
    private readonly slowMs: number,
  ) {
    super(options);
    // SQL is recorded here, so the OpenTelemetry span processor skips the DB driver spans.
    telescope.markCoveredByTelescope?.('query');
  }

  // Matches DefaultLogger.logQuery's concrete signature exactly.
  override logQuery(context: { query: string } & LogContext): void {
    const sql = context.query;
    if (sql) {
      const took = typeof context.took === 'number' ? context.took : null;
      const tags: string[] = took !== null && took >= this.slowMs ? ['slow'] : [];
      // Resolved AT CALL TIME (not captured at construction) so that when no
      // explicit `record` was supplied, binding order doesn't matter: MikroORM
      // can construct this logger (via `MikroORM.init()`) before Nest DI has
      // wired `TelescopeService`, and `telescopeRecord` is a no-op until then.
      const record = this._record ?? telescopeRecord;
      let familyHash: string | undefined;
      record({
        type: EntryType.Query,
        content: {
          sql,
          bindings: Array.isArray(context.params) ? [...context.params] : [],
          took,
        },
        // Read by the recorder only once it keeps the entry, so a sampled-out
        // or paused query never pays for normalizing its SQL.
        get familyHash() {
          familyHash ??= queryFamilyHash(sql);
          return familyHash;
        },
        durationMs: took,
        // Logged once the query returns: anchor createdAt to when it started.
        ...(took !== null ? { startedAt: new Date(Date.now() - took) } : {}),
        ...(tags.length > 0 ? { tags } : {}),
      });
    }
    super.logQuery(context);
  }
}

/** Builds a `loggerFactory`-compatible function that records every query.
 *
 * Host-wired usage:
 * ```ts
 * MikroORM.init({
 *   debug: ['query'],
 *   // Capture queries for Telescope without spamming the console:
 *   loggerFactory: telescopeMikroOrmLogger(record, { slowMs: 100, silent: true }),
 * });
 * ```
 *
 * Zero-config usage — omit `record` entirely and the logger resolves the
 * boot-time global sink (`telescopeRecord`) at call time, so it works even
 * when `MikroORM.init()` runs before `TelescopeModule` has wired anything
 * (entries are simply dropped until it does). Options can be passed FIRST in
 * that case — no `undefined` placeholder needed:
 * ```ts
 * MikroORM.init({
 *   debug: ['query'],
 *   loggerFactory: telescopeMikroOrmLogger({ slowMs: 100, silent: true }),
 * });
 * ```
 */
export function telescopeMikroOrmLogger(
  options?: TelescopeLoggerOptions,
): (loggerOptions: LoggerOptions) => TelescopeMikroOrmLogger;
export function telescopeMikroOrmLogger(
  record: ((input: RecordInput) => void) | undefined,
  options?: TelescopeLoggerOptions,
): (loggerOptions: LoggerOptions) => TelescopeMikroOrmLogger;
export function telescopeMikroOrmLogger(
  recordOrOptions?: ((input: RecordInput) => void) | TelescopeLoggerOptions,
  maybeOptions: TelescopeLoggerOptions = {},
): (loggerOptions: LoggerOptions) => TelescopeMikroOrmLogger {
  // Options-first overload: a non-function first arg IS the options bag.
  const record = typeof recordOrOptions === 'function' ? recordOrOptions : undefined;
  const options =
    typeof recordOrOptions === 'function' || recordOrOptions === undefined
      ? maybeOptions
      : recordOrOptions;
  const slowMs = options.slowMs ?? 100;
  const silent = options.silent ?? false;
  // When silent, swap MikroORM's writer for a no-op so `super.logQuery` records
  // into Telescope but never echoes to stdout. Queries still flow because the
  // host keeps `debug` enabled — only the console output is dropped.
  return (loggerOptions: LoggerOptions) =>
    new TelescopeMikroOrmLogger(
      silent ? { ...loggerOptions, writer: () => undefined } : loggerOptions,
      record,
      slowMs,
    );
}
