// packages/core/src/storage/sqlite-storage-provider.ts
import Database from 'better-sqlite3';
import type { Entry } from '../entry/entry.js';
import { isBatchOrigin } from '../entry/entry.js';
import type { RollupBucket, RollupDelta, RollupStore } from '../rollup/rollup-store.js';
import { mergeHistograms, normalizeHistogram } from '../rollup/rollup-store.js';
import { decodeCursor, encodeCursor } from './cursor.js';
import { safeJsonParse } from './safe-json.js';
import {
  type AggregateWindow,
  type BoundedPruneCapable,
  type BoundedPruneResult,
  type BoundedPruneScope,
  type EntryAggregateResult,
  type EntryAggregation,
  type EntryQuery,
  type EntryWithBatch,
  type LeaseCapableStorage,
  type Page,
  type PruneScope,
  quantileRank,
  type TagCount,
  type TagQuery,
} from './storage-provider.js';

export interface SqliteStorageOptions {
  /** File path or ':memory:'. Defaults to ':memory:'. */
  path?: string;
}

const DEFAULT_LIMIT = 50;

/** Every persisted column EXCEPT `content`, for content-less projection scans. */
const CONTENTLESS_COLUMNS =
  'id, batch_id, type, family_hash, tags, sequence, duration_ms, origin, instance_id, trace_id, span_id, created_at';

interface Row {
  id: string;
  batch_id: string;
  type: string;
  family_hash: string | null;
  /** Undefined on content-less projection scans (omitContent). */
  content?: string;
  tags: string;
  sequence: number;
  duration_ms: number | null;
  origin: string;
  instance_id: string;
  trace_id: string | null;
  span_id: string | null;
  created_at: number;
}

interface RollupRow {
  metric: string;
  bucket_start: number;
  count: number;
  sum: number;
  max: number;
  /** JSON-encoded fixed-length latency histogram; null on legacy rows. */
  histogram: string | null;
}

/**
 * Default storage provider: embedded SQLite via better-sqlite3, JSON1 for tags.
 *
 * Declared against {@link BoundedPruneCapable} and {@link LeaseCapableStorage}
 * (both extend `StorageProvider`) so dropping either capability is a compile
 * error rather than a silent fall back to unbounded, unlocked pruning.
 */
export class SqliteStorageProvider
  implements BoundedPruneCapable, LeaseCapableStorage, RollupStore
{
  private readonly db: Database.Database;
  /** The type that filled the last "all types but some" prune batch; the next one starts after it. */
  private lastPrunedType: string | null = null;
  /** Prepared once; reused by store() and update(). */
  private readonly stmtInsert: Database.Statement;
  /** Prepared once; reused by find() and update(). */
  private readonly stmtFindRow: Database.Statement;
  /** Prepared once; reused by batch(). */
  private readonly stmtBatch: Database.Statement;
  /** Prepared once; reused by recordRollups() to read the existing rollup row. */
  private readonly stmtSelectRollup: Database.Statement;
  /** Prepared once; reused by recordRollups() — additive upsert incl. histogram. */
  private readonly stmtUpsertRollup: Database.Statement;

  constructor(options: SqliteStorageOptions = {}) {
    const path = options.path ?? ':memory:';
    this.db = new Database(path);

    // WAL is only meaningful for file-backed databases; skip for :memory:.
    if (path !== ':memory:') {
      this.db.pragma('journal_mode = WAL');
    }

    this.db.exec(`
      create table if not exists telescope_entries (
        id text primary key,
        batch_id text not null,
        type text not null,
        family_hash text,
        content text not null,
        tags text not null,
        sequence integer not null,
        duration_ms integer,
        origin text not null,
        instance_id text not null,
        trace_id text,
        span_id text,
        created_at integer not null
      );
      create index if not exists ix_te_created on telescope_entries (created_at, id);
      create index if not exists ix_te_type_created on telescope_entries (type, created_at);
      create index if not exists ix_te_batch on telescope_entries (batch_id, sequence);
      -- In page order, so listing one family reads a page and not the whole family. Takes over from
      -- ix_te_family, which databases created before it still have.
      create index if not exists ix_te_family_created on telescope_entries (family_hash, created_at, id) where family_hash is not null;
      drop index if exists ix_te_family;

      create table if not exists telescope_rollups (
        metric text not null,
        bucket_start integer not null,
        count integer not null,
        sum integer not null,
        max integer not null,
        histogram text,
        primary key (metric, bucket_start)
      );
      create index if not exists ix_tr_bucket on telescope_rollups (bucket_start);

      create table if not exists telescope_seen_families (
        family_hash text primary key,
        last_seen integer not null
      );

      create table if not exists telescope_leases (
        lease_key text primary key,
        owner text not null,
        expires_at integer not null
      );
    `);

    // Self-heal tables created before trace_id/span_id existed (additive, no migration).
    // On a freshly-created table these columns already exist, so both no-op via the swallow.
    this.ensureColumn('telescope_entries', 'trace_id text');
    this.ensureColumn('telescope_entries', 'span_id text');

    // Self-heal a telescope_rollups table created before the histogram column
    // existed. Legacy rows have a null histogram; reads normalize that to zeros.
    this.ensureColumn('telescope_rollups', 'histogram text');

    // Index trace_id only AFTER the column is guaranteed to exist (a legacy table
    // predating the column would otherwise make the index DDL fail). The
    // #/traces/:id view filters by traceId; without this it's a full scan.
    this.db.exec(
      'create index if not exists ix_te_trace on telescope_entries (trace_id) where trace_id is not null;',
    );

    // Prepare hot-path statements once, after schema is guaranteed to exist.
    this.stmtInsert = this.db.prepare(
      `insert or replace into telescope_entries
       (id, batch_id, type, family_hash, content, tags, sequence, duration_ms, origin, instance_id, trace_id, span_id, created_at)
       values (@id, @batch_id, @type, @family_hash, @content, @tags, @sequence, @duration_ms, @origin, @instance_id, @trace_id, @span_id, @created_at)`,
    );
    this.stmtFindRow = this.db.prepare('select * from telescope_entries where id = ?');
    /** Returns all entries in a batch, ordered by sequence ascending. Capped at 1000 rows. */
    this.stmtBatch = this.db.prepare(
      'select * from telescope_entries where batch_id = ? order by sequence asc limit 1000',
    );
    this.stmtSelectRollup = this.db.prepare(
      'select metric, bucket_start, count, sum, max, histogram from telescope_rollups where metric = @metric and bucket_start = @bucket_start',
    );
    // Additive merge happens in JS (recordRollups reads the existing row, folds
    // the delta in, and writes the merged totals), so the upsert REPLACES every
    // aggregate column with the already-merged value. Doing the merge in JS keeps
    // count/sum/max and the element-wise histogram merge on a single code path.
    this.stmtUpsertRollup = this.db.prepare(
      `insert into telescope_rollups (metric, bucket_start, count, sum, max, histogram)
       values (@metric, @bucket_start, @count, @sum, @max, @histogram)
       on conflict(metric, bucket_start) do update set
         count = excluded.count,
         sum = excluded.sum,
         max = excluded.max,
         histogram = excluded.histogram`,
    );
  }

  close(): void {
    this.db.close();
  }

  /**
   * Idempotently adds a column to `table`. SQLite has no
   * `add column if not exists`, so we attempt the alter and swallow ONLY the
   * duplicate-column error (the column is already present); anything else re-throws.
   */
  private ensureColumn(table: string, ddl: string): void {
    try {
      this.db.exec(`alter table ${table} add column ${ddl}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!message.includes('duplicate column')) throw error;
    }
  }

  async store(entries: Entry[]): Promise<void> {
    if (entries.length === 0) return;
    const tx = this.db.transaction((rows: Row[]) => {
      for (const row of rows) this.stmtInsert.run(row);
    });
    tx(entries.map((e) => this.toRow(e)));
  }

  async update(id: string, patch: Partial<Entry>): Promise<void> {
    // Atomic read-modify-write: the findRow and write happen in a single transaction,
    // eliminating the lost-update window.
    const tx = this.db.transaction(() => {
      const existing = this.stmtFindRow.get(id) as Row | undefined;
      if (!existing) return;
      const merged: Entry = { ...this.fromRow(existing), ...patch, id: existing.id };
      this.stmtInsert.run(this.toRow(merged));
    });
    tx();
  }

  async find(id: string): Promise<EntryWithBatch | null> {
    const row = this.stmtFindRow.get(id) as Row | undefined;
    if (!row) return null;
    const entry = this.fromRow(row);
    return { ...entry, batch: await this.batch(entry.batchId) };
  }

  /** The window of an aggregation as a where clause (`created_at` is epoch ms here). */
  private windowWhere(window: AggregateWindow, params: Record<string, unknown>): string[] {
    const where = ['created_at > @after'];
    params.after = window.after.getTime();
    if (window.before !== undefined) {
      where.push('created_at < @before');
      params.before = window.before.getTime();
    }
    if (window.type !== undefined) {
      where.push('type = @type');
      params.type = window.type;
    }
    if (window.types !== undefined) {
      where.push(
        window.types.length === 0
          ? '0'
          : `type in (${window.types.map((_, index) => `@type${index}`).join(', ')})`,
      );
      window.types.forEach((type, index) => {
        params[`type${index}`] = type;
      });
    }
    if (window.tag !== undefined) {
      where.push('exists (select 1 from json_each(telescope_entries.tags) where value = @tag)');
      params.tag = window.tag;
    }
    return where;
  }

  async aggregate(request: EntryAggregation): Promise<EntryAggregateResult> {
    const params: Record<string, unknown> = {};
    const where = this.windowWhere(request.window, params).join(' and ');
    switch (request.kind) {
      case 'count': {
        const bucket = request.bucket;
        if (bucket !== undefined) {
          params.bStart = bucket.startMs;
          params.bWidth = Math.max(1, Math.floor(bucket.widthMs));
        }
        const rows = this.db
          .prepare(
            bucket !== undefined
              ? `select type, (created_at - @bStart) / @bWidth as bucket, count(*) as count
                 from telescope_entries where ${where} group by type, bucket`
              : `select type, null as bucket, count(*) as count
                 from telescope_entries where ${where} group by type`,
          )
          .all(params) as { type: string; bucket: number | null; count: number }[];
        return {
          kind: 'count',
          rows: rows.map((row) => ({
            type: row.type,
            bucket: row.bucket === null ? null : Math.floor(Number(row.bucket)),
            count: Number(row.count),
          })),
        };
      }
      case 'slowest': {
        params.limit = Math.max(0, Math.floor(request.limit));
        const rows = this.db
          .prepare(
            `select id, type, duration_ms, batch_id from telescope_entries
             where ${where} and duration_ms is not null
             order by duration_ms desc, id asc limit @limit`,
          )
          .all(params) as { id: string; type: string; duration_ms: number; batch_id: string }[];
        return {
          kind: 'slowest',
          rows: rows.map((row) => ({
            id: row.id,
            type: row.type,
            durationMs: row.duration_ms,
            batchId: row.batch_id,
          })),
        };
      }
      case 'families': {
        const countTag = request.countTag;
        const groups = this.db
          .prepare(
            `select type, family_hash, count(*) as count, count(duration_ms) as duration_count,
                    coalesce(sum(duration_ms), 0) as duration_sum${
                      countTag !== undefined
                        ? `, sum(exists (select 1 from json_each(telescope_entries.tags)
                                         where value = @countTag)) as tagged`
                        : ''
                    }
             from telescope_entries where ${where} and family_hash is not null
             group by type, family_hash`,
          )
          .all(countTag !== undefined ? { ...params, countTag } : params) as {
          type: string;
          family_hash: string;
          count: number;
          duration_count: number;
          duration_sum: number;
          tagged?: number;
        }[];
        // Nearest rank per quantile, in SQL: ceil(q * n) in double precision, clamped to [1, n].
        const rankOf = (index: number): string => {
          const x = `(@q${index} * n)`;
          return `min(n, max(1, cast(${x} as integer) + (${x} > cast(${x} as integer))))`;
        };
        request.quantiles.forEach((q, index) => {
          params[`q${index}`] = q;
        });
        const ranked =
          request.quantiles.length === 0
            ? []
            : (this.db
                .prepare(
                  `select type, family_hash, rn, duration_ms from (
                     select type, family_hash, duration_ms,
                            row_number() over (partition by type, family_hash order by duration_ms) as rn,
                            count(*) over (partition by type, family_hash) as n
                     from telescope_entries
                     where ${where} and family_hash is not null and duration_ms is not null
                   ) where ${request.quantiles.map((_, index) => `rn = ${rankOf(index)}`).join(' or ')}`,
                )
                .all(params) as {
                type: string;
                family_hash: string;
                rn: number;
                duration_ms: number;
              }[]);
        const valueAt = new Map<string, number>();
        for (const row of ranked) {
          valueAt.set(`${row.type}\u0000${row.family_hash}\u0000${row.rn}`, row.duration_ms);
        }
        return {
          kind: 'families',
          rows: groups.map((group) => {
            const n = Number(group.duration_count);
            return {
              type: group.type,
              familyHash: group.family_hash,
              count: Number(group.count),
              durationCount: n,
              durationSum: Number(group.duration_sum),
              ...(countTag !== undefined ? { tagged: Number(group.tagged ?? 0) } : {}),
              quantiles: request.quantiles.map((q) =>
                n === 0
                  ? 0
                  : (valueAt.get(
                      `${group.type}\u0000${group.family_hash}\u0000${quantileRank(q, n)}`,
                    ) ?? 0),
              ),
            };
          }),
        };
      }
      case 'batchFamilies': {
        params.minCount = Math.max(1, Math.floor(request.minCount));
        const rows = this.db
          .prepare(
            `select batch_id, family_hash, count(*) as count,
                    coalesce(sum(duration_ms), 0) as duration_sum
             from telescope_entries where ${where} and family_hash is not null
             group by batch_id, family_hash having count(*) >= @minCount`,
          )
          .all(params) as {
          batch_id: string;
          family_hash: string;
          count: number;
          duration_sum: number;
        }[];
        return {
          kind: 'batchFamilies',
          rows: rows.map((row) => ({
            batchId: row.batch_id,
            familyHash: row.family_hash,
            count: Number(row.count),
            durationSum: Number(row.duration_sum),
          })),
        };
      }
      case 'tagSets': {
        params.tagPrefix = request.tagPrefix;
        const rows = this.db
          .prepare(
            `select tags, count(*) as count, coalesce(sum(duration_ms), 0) as duration_sum
             from telescope_entries
             where ${where} and exists (
               select 1 from json_each(telescope_entries.tags)
               where substr(value, 1, length(@tagPrefix)) = @tagPrefix
             )
             group by tags`,
          )
          .all(params) as { tags: string; count: number; duration_sum: number }[];
        return {
          kind: 'tagSets',
          rows: rows.map((row) => ({
            tags: safeJsonParse<string[]>(row.tags, []),
            count: Number(row.count),
            durationSum: Number(row.duration_sum),
          })),
        };
      }
    }
  }

  async get(query: EntryQuery): Promise<Page<Entry>> {
    const where: string[] = [];
    const params: Record<string, unknown> = {};

    if (query.ids !== undefined) {
      // Empty id set ⇒ no rows. A bare `id in ()` is invalid SQLite, so return early.
      if (query.ids.length === 0) {
        return { data: [], nextCursor: null };
      }
      const placeholders = query.ids.map((_, index) => `@id${index}`);
      where.push(`id in (${placeholders.join(', ')})`);
      query.ids.forEach((id, index) => {
        params[`id${index}`] = id;
      });
    }
    if (query.type !== undefined) {
      where.push('type = @type');
      params.type = query.type;
    }
    if (query.familyHash !== undefined) {
      where.push('family_hash = @familyHash');
      params.familyHash = query.familyHash;
    }
    if (query.batchId !== undefined) {
      where.push('batch_id = @batchId');
      params.batchId = query.batchId;
    }
    if (query.traceId !== undefined) {
      where.push('trace_id = @traceId');
      params.traceId = query.traceId;
    }
    if (query.before !== undefined) {
      where.push('created_at < @before');
      params.before = query.before.getTime();
    }
    if (query.after !== undefined) {
      where.push('created_at > @after');
      params.after = query.after.getTime();
    }
    if (query.tag !== undefined) {
      where.push('exists (select 1 from json_each(telescope_entries.tags) where value = @tag)');
      params.tag = query.tag;
    }
    if (query.search !== undefined) {
      // Free-text scan over the stored content JSON. SQLite LIKE is case-insensitive
      // for ASCII by default. Runs in the WHERE over the `content` column, so it is
      // independent of the omitContent projection.
      where.push("content like '%' || @search || '%'");
      params.search = query.search;
    }

    const cursor = query.cursor ? decodeCursor(query.cursor) : null;
    if (cursor) {
      where.push('(created_at < @cCreated or (created_at = @cCreated and id < @cId))');
      params.cCreated = cursor.createdAt;
      params.cId = cursor.id;
    }

    const limit =
      query.limit !== undefined && Number.isInteger(query.limit) && query.limit > 0
        ? query.limit
        : DEFAULT_LIMIT;
    const whereClause = where.length > 0 ? `where ${where.join(' and ')}` : '';
    // omitContent: project every column EXCEPT the heavy `content` blob so the
    // primary aggregate scan never reads/parses it.
    const columns = query.omitContent ? CONTENTLESS_COLUMNS : '*';
    const sql = `select ${columns} from telescope_entries
      ${whereClause}
      order by created_at desc, id desc limit @limit`;
    params.limit = limit + 1; // fetch one extra to know if there is a next page

    const rows = this.db.prepare(sql).all(params) as Row[];
    const hasMore = rows.length > limit;
    const page = rows.slice(0, limit).map((row) => this.fromRow(row, query.omitContent === true));
    const last = page.at(-1);
    return {
      data: page,
      nextCursor: hasMore && last ? encodeCursor(last.createdAt.getTime(), last.id) : null,
    };
  }

  /**
   * Returns all entries belonging to `batchId`, sorted by sequence ascending.
   * Capped at 1000 rows to avoid pathological memory loads.
   */
  async batch(batchId: string): Promise<Entry[]> {
    const rows = this.stmtBatch.all(batchId) as Row[];
    return rows.map((row) => this.fromRow(row));
  }

  async tags(prefix?: string, query?: TagQuery): Promise<TagCount[]> {
    const conditions: string[] = [];
    const params: Record<string, unknown> = {};
    if (prefix !== undefined) {
      conditions.push(`value like @prefix || '%'`);
      params.prefix = prefix;
    }
    // Applied in SQL, before the bound: a picker searches precisely for the values the bound cut,
    // so narrowing the already-cut page could never find them.
    const search = query?.search?.trim();
    if (search) {
      conditions.push(`lower(value) like '%' || @search || '%'`);
      params.search = search.toLowerCase();
    }
    // `tag asc` is not decoration — it makes the order total, which is what lets `offset` continue a
    // page instead of re-cutting an arbitrary arrangement of equal counts.
    const where = conditions.length ? `where ${conditions.join(' and ')}` : '';
    const page = query?.limit !== undefined ? 'limit @limit offset @offset' : '';
    // `recent`: only the newest rows (walked backwards on `ix_te_created`), so the count no longer
    // grows with the table. Unset, every row is counted (the tag browser's totals).
    const recent =
      query?.recent !== undefined && Number.isFinite(query.recent)
        ? Math.max(0, Math.floor(query.recent))
        : null;
    const source =
      recent === null
        ? 'telescope_entries'
        : '(select tags from telescope_entries order by created_at desc, id desc limit @recent) as telescope_entries';
    if (recent !== null) params.recent = recent;
    const sql = `select value as tag, count(*) as count
       from ${source}, json_each(telescope_entries.tags)
       ${where}
       group by value
       order by count desc, tag asc
       ${page}`;
    if (query?.limit !== undefined) {
      params.limit = query.limit;
      params.offset = query.offset ?? 0;
    }
    const rows = this.db.prepare(sql).all(params) as { tag: string; count: number }[];
    return rows.map((row) => ({ tag: row.tag, count: row.count }));
  }

  async prune(olderThan: Date, keepLast?: number): Promise<number> {
    const cutoff = olderThan.getTime();
    if (keepLast === undefined) {
      return this.db.prepare('delete from telescope_entries where created_at < ?').run(cutoff)
        .changes;
    }
    // Delete entries older than cutoff, but keep the newest `keepLast` of those old entries.
    return this.db
      .prepare(
        `delete from telescope_entries
         where created_at < @cutoff
           and id not in (
             select id from telescope_entries where created_at < @cutoff
             order by created_at desc, id desc limit @keepLast
           )`,
      )
      .run({ cutoff, keepLast }).changes;
  }

  async pruneScoped(input: PruneScope): Promise<number> {
    const cutoff = input.before.getTime();
    // Build the type predicate as a parameterised fragment so the single delete
    // and the keepLast carve-out share identical row selection. `type = ?`,
    // `type NOT IN (?, ?, …)`, or (neither) the whole table.
    const { typeSql, typeParams } = this.scopedTypePredicate(input);
    const where = `created_at < ?${typeSql ? ` and ${typeSql}` : ''}`;
    if (input.keepLast === undefined) {
      return this.db
        .prepare(`delete from telescope_entries where ${where}`)
        .run(cutoff, ...typeParams).changes;
    }
    // Delete the in-scope-and-old rows, but spare the newest `keepLast` of them.
    return this.db
      .prepare(
        `delete from telescope_entries
         where ${where}
           and id not in (
             select id from telescope_entries where ${where}
             order by created_at desc, id desc limit ?
           )`,
      )
      .run(cutoff, ...typeParams, cutoff, ...typeParams, input.keepLast).changes;
  }

  async pruneScopedBatch(input: BoundedPruneScope): Promise<BoundedPruneResult> {
    if (input.type !== undefined || !input.excludeTypes?.length) {
      return this.pruneOldestBatch(input);
    }
    // All types but some, one type at a time: as one `type not in (…)` read, SQLite walks the
    // `created_at` index over every kept row of the excluded types, which are excluded because they
    // are kept longer.
    const excluded = new Set(input.excludeTypes);
    let deleted = 0;
    for (const type of startingAfter(this.distinctTypes(), this.lastPrunedType)) {
      if (excluded.has(type)) continue;
      const batch = this.pruneOldestBatch({
        before: input.before,
        type,
        limit: input.limit - deleted,
      });
      deleted += batch.deleted;
      if (batch.hasMore) {
        this.lastPrunedType = type;
        return { deleted, hasMore: true };
      }
    }
    return { deleted, hasMore: false };
  }

  /** The entry types present: one index seek per type, not a scan. */
  private distinctTypes(): string[] {
    const next = this.db.prepare(
      'select type from telescope_entries where type > ? order by type limit 1',
    );
    const first = this.db.prepare('select type from telescope_entries order by type limit 1');
    const types: string[] = [];
    let row = first.get() as { type: string } | undefined;
    while (row !== undefined) {
      types.push(row.type);
      row = next.get(row.type) as { type: string } | undefined;
    }
    return types;
  }

  /** Deletes the oldest `limit` entries of one scope. */
  private pruneOldestBatch(input: BoundedPruneScope): BoundedPruneResult {
    const cutoff = input.before.getTime();
    const { typeSql, typeParams } = this.scopedTypePredicate(input);
    const where = `created_at < ?${typeSql ? ` and ${typeSql}` : ''}`;
    // `delete ... where id in (select ... order by ... limit ?)`, NOT
    // `delete ... order by ... limit ?`: the latter needs SQLite to have been
    // compiled with SQLITE_ENABLE_UPDATE_DELETE_LIMIT, which is not the default
    // and is not something a library gets to assume about the host's build. The
    // subquery form is plain SQL that every SQLite has, and it is the same shape
    // the other providers use, so the batching semantics stay identical across
    // engines. `ix_te_created` (created_at, id) serves the ordered scan.
    const changes = this.db
      .prepare(
        `delete from telescope_entries
         where id in (
           select id from telescope_entries where ${where}
           order by created_at asc, id asc limit ?
         )`,
      )
      .run(cutoff, ...typeParams, input.limit).changes;
    // A single-statement delete-by-subquery deletes exactly what it selected, so
    // a short batch means the scope is drained.
    return { deleted: changes, hasMore: changes >= input.limit };
  }

  async tryAcquireLease(
    key: string,
    owner: string,
    ttlMs: number,
    nowMs: number,
  ): Promise<boolean> {
    // One statement, so the check and the set cannot interleave with another
    // connection on the same file. `on conflict do update ... where` applies the
    // update ONLY when the existing lease is expired or already ours; when the
    // predicate fails the row is untouched and `changes` is 0.
    const changes = this.db
      .prepare(
        `insert into telescope_leases (lease_key, owner, expires_at) values (?, ?, ?)
         on conflict(lease_key) do update set owner = excluded.owner, expires_at = excluded.expires_at
         where telescope_leases.expires_at <= ? or telescope_leases.owner = excluded.owner`,
      )
      .run(key, owner, nowMs + ttlMs, nowMs).changes;
    return changes > 0;
  }

  async releaseLease(key: string, owner: string): Promise<void> {
    // Owner-scoped: a holder whose lease expired and was re-granted must not
    // delete the new holder's row.
    this.db
      .prepare('delete from telescope_leases where lease_key = ? and owner = ?')
      .run(key, owner);
  }

  /**
   * Returns the SQL fragment + ordered params for a {@link PruneScope}'s type
   * selector. `type` → `type = ?`; `excludeTypes` → `type not in (?, …)` (an
   * empty exclude list degenerates to "no type filter", i.e. all types); neither
   * → no fragment.
   */
  private scopedTypePredicate(input: PruneScope): { typeSql: string; typeParams: string[] } {
    if (input.type !== undefined) {
      return { typeSql: 'type = ?', typeParams: [input.type] };
    }
    if (input.excludeTypes !== undefined && input.excludeTypes.length > 0) {
      const placeholders = input.excludeTypes.map(() => '?').join(', ');
      return { typeSql: `type not in (${placeholders})`, typeParams: [...input.excludeTypes] };
    }
    return { typeSql: '', typeParams: [] };
  }

  async clear(): Promise<void> {
    this.db.exec(
      'delete from telescope_entries; delete from telescope_rollups; delete from telescope_seen_families;',
    );
  }

  /**
   * SHARED new-exception dedup. Atomic check-and-update INSIDE a transaction so
   * concurrent replicas writing to the SAME database file race safely: exactly
   * one sees `true` for a brand-new family. Returns `true` when the family was
   * never seen or last seen longer ago than `windowMs`.
   */
  async markFamilySeen(familyHash: string, nowMs: number, windowMs: number): Promise<boolean> {
    const tx = this.db.transaction((): boolean => {
      const row = this.db
        .prepare('select last_seen from telescope_seen_families where family_hash = ?')
        .get(familyHash) as { last_seen: number } | undefined;
      const isNew = row === undefined || nowMs - row.last_seen >= windowMs;
      this.db
        .prepare(
          `insert into telescope_seen_families (family_hash, last_seen) values (?, ?)
           on conflict(family_hash) do update set last_seen = excluded.last_seen`,
        )
        .run(familyHash, nowMs);
      return isNew;
    });
    return tx();
  }

  // ── RollupStore SPI ────────────────────────────────────────────────────────

  async recordRollups(deltas: RollupDelta[]): Promise<void> {
    if (deltas.length === 0) return;
    // Read-modify-write inside ONE transaction: fold each delta onto the current
    // row (or zeros when absent) and write the merged totals. The histogram is
    // merged element-wise; count/sum/max accumulate. Deltas in the same batch
    // hitting the same bucket fold sequentially (each read sees prior writes).
    const tx = this.db.transaction((batch: RollupDelta[]) => {
      for (const delta of batch) {
        const existing = this.stmtSelectRollup.get({
          metric: delta.metric,
          bucket_start: delta.bucketStart,
        }) as RollupRow | undefined;
        const baseCount = existing?.count ?? 0;
        const baseSum = existing?.sum ?? 0;
        const baseMax = existing?.max ?? Number.NEGATIVE_INFINITY;
        const baseHistogram = normalizeHistogram(this.parseHistogram(existing?.histogram ?? null));
        const mergedHistogram = mergeHistograms(baseHistogram, delta.histogram);
        this.stmtUpsertRollup.run({
          metric: delta.metric,
          bucket_start: delta.bucketStart,
          count: baseCount + delta.count,
          sum: baseSum + delta.sum,
          max: Math.max(baseMax, delta.max),
          histogram: JSON.stringify(mergedHistogram),
        });
      }
    });
    tx(deltas);
  }

  async queryRollups(
    metrics: string[],
    fromBucket: number,
    toBucket: number,
  ): Promise<RollupBucket[]> {
    if (metrics.length === 0) return [];
    const placeholders = metrics.map((_, index) => `@m${index}`);
    const params: Record<string, unknown> = { from: fromBucket, to: toBucket };
    metrics.forEach((metric, index) => {
      params[`m${index}`] = metric;
    });
    const sql = `select metric, bucket_start, count, sum, max, histogram
      from telescope_rollups
      where metric in (${placeholders.join(', ')})
        and bucket_start between @from and @to`;
    const rows = this.db.prepare(sql).all(params) as RollupRow[];
    return rows.map((row) => ({
      metric: row.metric,
      bucketStart: row.bucket_start,
      count: row.count,
      sum: row.sum,
      max: row.max,
      histogram: normalizeHistogram(this.parseHistogram(row.histogram)),
    }));
  }

  /**
   * Parses a stored histogram JSON string back into a number[]. Legacy/null rows
   * and any malformed JSON yield null, which {@link normalizeHistogram} turns
   * into an all-zeros array of the canonical length.
   */
  private parseHistogram(raw: string | null): number[] | null {
    if (raw === null) return null;
    try {
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) return null;
      return parsed.map((value) => (typeof value === 'number' ? value : 0));
    } catch {
      return null;
    }
  }

  private toRow(entry: Entry): Row {
    return {
      id: entry.id,
      batch_id: entry.batchId,
      type: entry.type,
      family_hash: entry.familyHash,
      content: JSON.stringify(entry.content),
      tags: JSON.stringify(entry.tags),
      sequence: entry.sequence,
      duration_ms: entry.durationMs,
      origin: entry.origin,
      instance_id: entry.instanceId,
      trace_id: entry.traceId,
      span_id: entry.spanId,
      created_at: entry.createdAt.getTime(),
    };
  }

  private fromRow(row: Row, omitContent = false): Entry {
    // When omitContent projected the column away, `row.content` is undefined;
    // skip parsing entirely and hand back null.
    const rawContent =
      omitContent || row.content === undefined ? null : safeJsonParse<unknown>(row.content, {});
    const rawTags = safeJsonParse<unknown>(row.tags, []);
    return {
      id: row.id,
      batchId: row.batch_id,
      type: row.type,
      familyHash: row.family_hash,
      content: rawContent,
      tags: Array.isArray(rawTags) ? (rawTags as string[]) : [],
      sequence: row.sequence,
      durationMs: row.duration_ms,
      origin: isBatchOrigin(row.origin) ? row.origin : 'manual',
      instanceId: row.instance_id,
      traceId: row.trace_id ?? null,
      spanId: row.span_id ?? null,
      createdAt: new Date(row.created_at),
    };
  }
}

/** `types` starting after `last`, so a type with a long backlog takes turns with the others. */
function startingAfter(types: string[], last: string | null): string[] {
  const sorted = [...types].sort();
  const from = last === null ? -1 : sorted.findIndex((type) => type > last);
  return from <= 0 ? sorted : [...sorted.slice(from), ...sorted.slice(0, from)];
}
