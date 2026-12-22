import {
  type BoundedPruneCapable,
  type BoundedPruneResult,
  type BoundedPruneScope,
  decodeCursor,
  type Entry,
  type EntryQuery,
  type EntryWithBatch,
  emptyHistogram,
  encodeCursor,
  HISTOGRAM_BUCKET_COUNT,
  isBatchOrigin,
  type LeaseCapableStorage,
  mergeHistograms,
  normalizeHistogram,
  type Page,
  type PruneScope,
  type RollupBucket,
  type RollupDelta,
  type RollupStore,
  safeJsonParse,
  type TagCount,
  type TagQuery,
} from '@dudousxd/nestjs-telescope';
import type { Redis } from 'ioredis';
import { idFromMember, invBound, lexMember } from './lex-key.js';

export interface RedisStorageOptions {
  /** Namespace for every Telescope key. Defaults to `'telescope:'`. */
  keyPrefix?: string;
}

const DEFAULT_PREFIX = 'telescope:';
const SCAN_COUNT = 200;
/** Arguments per variadic command, so one command never holds Redis for long. Even: they pair up. */
const MAX_COMMAND_ARGS = 1_000;
/** Index members read per page while filtering on something the index does not cover. */
const FILTER_PAGE = 500;
const DEFAULT_LIMIT = 50;

/**
 * Acquire a named lease. Grants when the key is free OR already held by the same
 * owner (re-entrant refresh), and lets Redis own the expiry via `PX` — so the
 * lease is reclaimed after a holder crashes without any caller's clock being
 * involved. GET-then-SET inside one script, so the check and the set cannot
 * interleave with another pod.
 *
 * KEYS: [leaseKey]  ARGV: [owner, ttlMs]
 */
const ACQUIRE_LEASE_LUA = `
local cur = redis.call('GET', KEYS[1])
if (not cur) or (cur == ARGV[1]) then
  redis.call('SET', KEYS[1], ARGV[1], 'PX', ARGV[2])
  return 1
end
return 0
`;

/**
 * Release a named lease, but ONLY if this owner still holds it — otherwise a
 * holder whose lease expired mid-cycle would delete its successor's.
 *
 * KEYS: [leaseKey]  ARGV: [owner]
 */
const RELEASE_LEASE_LUA = `
if redis.call('GET', KEYS[1]) == ARGV[1] then
  return redis.call('DEL', KEYS[1])
end
return 0
`;

/**
 * Atomically merge one rollup delta into its `(metric, bucket)` hash, server-side.
 * count/sum and each histogram cell accumulate via HINCRBY; `max` is a
 * compare-and-set (HINCRBY can't do max); the bucket registers in its per-metric
 * index. Doing it in one script removes the read-then-set race the old
 * client-side HGET→merge→HSET had — concurrent writers to the same bucket no
 * longer lose each other's histogram increments or clobber a higher `max`.
 *
 * KEYS: [rollupKey, rollupIndexKey]
 * ARGV: [bucketStart, count, sum, max, ...histogramCells]
 *
 * The histogram is stored as one field per cell (`h0`..`h{N-1}`) rather than a
 * JSON blob, so each cell is an atomic counter. Reads merge these with any
 * legacy JSON `histogram` field still present on pre-migration buckets. Uses
 * only numeric commands (no cjson) so it runs identically on ioredis-mock.
 */
const RECORD_ROLLUP_LUA = `
local key = KEYS[1]
redis.call('HINCRBY', key, 'count', ARGV[2])
redis.call('HINCRBY', key, 'sum', ARGV[3])
local cur = redis.call('HGET', key, 'max')
if (not cur) or (tonumber(ARGV[4]) > tonumber(cur)) then
  redis.call('HSET', key, 'max', ARGV[4])
end
local cells = #ARGV - 4
for i = 0, cells - 1 do
  local d = tonumber(ARGV[5 + i])
  if d ~= 0 then
    redis.call('HINCRBY', key, 'h' .. i, d)
  end
end
redis.call('ZADD', KEYS[2], ARGV[1], ARGV[1])
return 1
`;

/**
 * Subtract removed entries' tag counts from the tag-count hash, dropping a tag's
 * field once its count reaches zero so the hash only holds live tags.
 *
 * KEYS: [tagsKey]  ARGV: [tag1, count1, tag2, count2, ...]
 */
const DECREMENT_TAGS_LUA = `
for i = 1, #ARGV, 2 do
  local left = redis.call('HINCRBY', KEYS[1], ARGV[i], -tonumber(ARGV[i + 1]))
  if left <= 0 then
    redis.call('HDEL', KEYS[1], ARGV[i])
  end
end
return 1
`;

/**
 * Drop types from the `types` set when their index is gone. One script, so a flush storing such a
 * type cannot land between the check and the removal.
 *
 * KEYS: [typesKey, typeIndexKey...]  ARGV: [type...], in the same order
 */
const FORGET_EMPTY_TYPES_LUA = `
for i = 1, #ARGV do
  if redis.call('ZCARD', KEYS[i + 1]) == 0 then
    redis.call('SREM', KEYS[1], ARGV[i])
  end
end
return 1
`;

/**
 * Redis-backed shared storage provider (ioredis). Suitable for multi-replica
 * deployments where every instance reads/writes the same store.
 *
 * Key scheme (all prefixed with `keyPrefix`):
 * - `e:<id>`               string  — JSON-serialized {@link Entry}
 * - `m:<id>`               string  — the same entry without `content`, read by
 *                                    content-less scans; entries stored before it
 *                                    existed are read from `e:<id>` instead
 * - `idx`                  ZSET    — score 0, member `lexMember(createdAt,id)` (newest-first)
 * - `idx:type:<type>`      ZSET    — same encoding, one per type
 * - `idx:tag:<tag>`        ZSET    — same encoding, one per tag
 * - `idx:family:<fh>`      ZSET    — same encoding, one per family hash
 * - `batch:<batchId>`      ZSET    — score = sequence, member = id
 * - `tags`                 HASH    — tag → count
 * - `types`                SET     — every entry type stored
 * - `r:<metric>:<bucket>`  HASH    — rollup fields `count`/`sum`/`max` + one
 *                                    atomic histogram cell per bucket (`h0`..`h13`);
 *                                    legacy rows may instead carry a JSON `histogram`
 * - `rz:<metric>`          ZSET    — score = bucketStart, member = bucketStart
 *
 * - `lease:<key>`          string  — prune-lock lease value = owner, TTL via PX
 *
 * The host owns the injected ioredis connection; {@link close} is a no-op.
 *
 * Declared against {@link BoundedPruneCapable} and {@link LeaseCapableStorage}
 * (both extend `StorageProvider`) so dropping either capability is a compile
 * error rather than a silent fall back to unbounded, unlocked pruning.
 */
export class RedisStorageProvider implements BoundedPruneCapable, LeaseCapableStorage, RollupStore {
  private readonly redis: Redis;
  private readonly prefix: string;
  /** Whether this process has added the types of older entries to the `types` set. */
  private typesBackfilled = false;
  /** The type that filled the last "all types but some" prune batch; the next one starts after it. */
  private lastPrunedType: string | null = null;

  constructor(redis: Redis, options: RedisStorageOptions = {}) {
    this.redis = redis;
    this.prefix = options.keyPrefix ?? DEFAULT_PREFIX;
  }

  async store(entries: Entry[]): Promise<void> {
    if (entries.length === 0) return;

    // One command per key rather than per entry: a flush's entries share a few types, tags,
    // families and batches, so each index gets one ZADD with all its members.
    const values: string[] = [];
    const indexes = new Map<string, (string | number)[]>();
    const tagCounts = new Map<string, number>();
    const add = (key: string, score: number, member: string): void => {
      const scored = indexes.get(key);
      if (scored === undefined) indexes.set(key, [score, member]);
      else scored.push(score, member);
    };
    for (const entry of entries) {
      const member = lexMember(entry.createdAt.getTime(), entry.id);
      values.push(this.entryKey(entry.id), JSON.stringify(entry));
      values.push(this.metaKey(entry.id), JSON.stringify(withoutContent(entry)));
      add(this.indexKey(), 0, member);
      add(this.typeIndexKey(entry.type), 0, member);
      if (entry.familyHash !== null) add(this.familyIndexKey(entry.familyHash), 0, member);
      add(this.batchKey(entry.batchId), entry.sequence, entry.id);
      for (const tag of entry.tags) {
        add(this.tagIndexKey(tag), 0, member);
        tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
      }
    }
    const pipeline = this.redis.multi();
    pipeline.sadd(this.typesKey(), ...new Set(entries.map((entry) => entry.type)));
    for (const chunk of chunks(values, MAX_COMMAND_ARGS)) pipeline.mset(...chunk);
    for (const [key, scored] of indexes) {
      for (const chunk of chunks(scored, MAX_COMMAND_ARGS)) pipeline.zadd(key, ...chunk);
    }
    for (const [tag, count] of tagCounts) pipeline.hincrby(this.tagsKey(), tag, count);
    await pipeline.exec();
  }

  async find(id: string): Promise<EntryWithBatch | null> {
    const raw = await this.redis.get(this.entryKey(id));
    if (raw === null) return null;
    const entry = this.parseEntry(raw);
    if (entry === null) return null;
    return { ...entry, batch: await this.batch(entry.batchId) };
  }

  async batch(batchId: string): Promise<Entry[]> {
    const ids = await this.redis.zrange(this.batchKey(batchId), 0, -1);
    if (ids.length === 0) return [];
    const raws = await this.redis.mget(...ids.map((id) => this.entryKey(id)));
    const entries: Entry[] = [];
    for (const raw of raws) {
      if (raw === null) continue;
      const entry = this.parseEntry(raw);
      if (entry !== null) entries.push(entry);
    }
    return entries;
  }

  async tags(prefix?: string, query?: TagQuery): Promise<TagCount[]> {
    const hash = await this.redis.hgetall(this.tagsKey());
    const search = query?.search?.trim().toLowerCase();
    const result: TagCount[] = [];
    for (const [tag, rawCount] of Object.entries(hash)) {
      const count = Number(rawCount);
      if (count <= 0) continue;
      if (prefix !== undefined && !tag.startsWith(prefix)) continue;
      if (search && !tag.toLowerCase().includes(search)) continue;
      result.push({ tag, count });
    }
    // Count descending, ties by tag: the total order `offset` pages over.
    result.sort((a, b) => b.count - a.count || (a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : 0));
    if (query?.limit === undefined) return result;
    const offset = query.offset ?? 0;
    return result.slice(offset, offset + query.limit);
  }

  async clear(): Promise<void> {
    const pattern = `${this.prefix}*`;
    let cursor = '0';
    do {
      const [next, keys] = await this.redis.scan(cursor, 'MATCH', pattern, 'COUNT', SCAN_COUNT);
      cursor = next;
      if (keys.length > 0) await this.redis.del(...keys);
    } while (cursor !== '0');
  }

  /**
   * Newest-first keyset pagination via `ZRANGEBYLEX` over a single primary index.
   *
   * Members are `lexMember(createdAt, id)` = `<inv(createdAt)>:<id>`, so an ascending lex range
   * is newest-first by timestamp but ascending by id inside one millisecond, while the contract
   * orders ties by id DESCENDING. Pages are therefore read in whole-millisecond groups and each
   * group is re-sorted, which keeps the cursor a plain `(createdAt, id)` position shared with
   * every other provider.
   *
   * NOTE: the dashboard issues single-filter queries (type OR tag OR family OR
   * batch). When MULTIPLE filters are set we page the primary index and AND the
   * remaining predicates in app code (best-effort), refetching pages until the
   * limit is filled or the index is exhausted.
   */
  async get(query: EntryQuery): Promise<Page<Entry>> {
    // Batched hydration fast path: when explicit ids are requested we fetch them
    // directly by key in ONE MGET rather than scanning an index. This is the big
    // win for pulse hydration — N per-id reads collapse into a single round-trip.
    if (query.ids !== undefined) {
      return this.getByIds(query);
    }
    // A batch has its own index of ids, and holds one request's or job's entries.
    if (query.batchId !== undefined) {
      const ids = await this.redis.zrange(this.batchKey(query.batchId), 0, -1);
      return this.getByIds({ ...query, ids });
    }

    const limit =
      query.limit !== undefined && Number.isInteger(query.limit) && query.limit > 0
        ? query.limit
        : DEFAULT_LIMIT;

    const indexKey = this.primaryIndexKey(query);
    const max = this.maxBound(query);
    const needsPostFilter = this.needsPostFilter(query, indexKey);
    const cursor = query.cursor ? decodeCursor(query.cursor) : null;
    // A filter the index does not cover drops most of what is read: match on the content-less
    // copies, in pages larger than the caller's, and read content only for what the page returns.
    const hydrateAfter =
      needsPostFilter && query.search === undefined && query.omitContent !== true;
    const contentless = hydrateAfter || this.readsWithoutContent(query);
    const pageSize = needsPostFilter ? Math.max(limit + 1, FILTER_PAGE) : limit + 1;

    // The cursor's whole millisecond is re-read; its already-returned ids are skipped below.
    let min = this.minBound(query);
    if (cursor !== null) {
      const fromCursor = `[${invBound(cursor.createdAt)}`;
      if (min === '-' || fromCursor > min) min = fromCursor;
    }

    const kept: Entry[] = [];
    let groupInv: string | null = null;
    scan: while (true) {
      const members = await this.redis.zrangebylex(indexKey, min, max, 'LIMIT', 0, pageSize);
      if (members.length === 0) break;

      const entries = await this.readEntries(members.map(idFromMember), contentless);

      for (let i = 0; i < members.length; i++) {
        const member = members[i];
        if (member === undefined) continue;
        const inv = member.slice(0, member.indexOf(':'));
        // Stop only on a millisecond boundary, so the last group is complete before sorting.
        if (kept.length > limit && inv !== groupInv) break scan;
        groupInv = inv;
        min = `(${member}`;
        const entry = entries[i] ?? null;
        if (entry === null) continue;
        if (
          cursor !== null &&
          entry.createdAt.getTime() === cursor.createdAt &&
          entry.id >= cursor.id
        ) {
          continue;
        }
        if (needsPostFilter && !this.matchesSecondary(entry, query, indexKey)) continue;
        kept.push(entry);
      }

      if (members.length < pageSize) break;
    }

    kept.sort(newestFirst);
    const hasMore = kept.length > limit;
    let page = kept.slice(0, limit);
    const last = page.at(-1);
    if (hydrateAfter && page.length > 0) {
      const full = await this.readEntries(
        page.map((entry) => entry.id),
        false,
      );
      // Absent now: pruned between the two reads.
      page = full.filter((entry): entry is Entry => entry !== null);
    }
    // omitContent reads the content-less `m:<id>` copies; a `search` still needs
    // content to match against, so it reads the full entries and nulls content.
    const data = query.omitContent ? page.map((entry) => ({ ...entry, content: null })) : page;
    return {
      data,
      nextCursor: hasMore && last ? encodeCursor(last.createdAt.getTime(), last.id) : null,
    };
  }

  /**
   * Fetch a specific set of ids by key in ONE `MGET`, then AND any remaining
   * filters in app code. Missing ids (and unparseable blobs) are simply absent.
   * Empty ids ⇒ no rows. Results are sorted newest-first and capped at `limit`,
   * mirroring the index-scan path's ordering and projection (omitContent).
   */
  private async getByIds(query: EntryQuery): Promise<Page<Entry>> {
    const ids = query.ids ?? [];
    if (ids.length === 0) {
      return { data: [], nextCursor: null };
    }

    const entries: Entry[] = [];
    for (const entry of await this.readEntries(ids, this.readsWithoutContent(query))) {
      if (entry !== null && this.matchesIdPathFilters(entry, query)) {
        entries.push(entry);
      }
    }

    entries.sort(newestFirst);

    const limit =
      query.limit !== undefined && Number.isInteger(query.limit) && query.limit > 0
        ? query.limit
        : DEFAULT_LIMIT;
    const cursor = query.cursor ? decodeCursor(query.cursor) : null;
    const remaining =
      cursor === null
        ? entries
        : entries.filter(
            (entry) =>
              entry.createdAt.getTime() < cursor.createdAt ||
              (entry.createdAt.getTime() === cursor.createdAt && entry.id < cursor.id),
          );
    const page = remaining.slice(0, limit);
    const last = page.at(-1);
    const data = query.omitContent ? page.map((entry) => ({ ...entry, content: null })) : page;
    return {
      data,
      nextCursor:
        remaining.length > limit && last ? encodeCursor(last.createdAt.getTime(), last.id) : null,
    };
  }

  /** AND the non-id predicates for the ids fast path (no index to lean on here). */
  private matchesIdPathFilters(entry: Entry, query: EntryQuery): boolean {
    if (query.type !== undefined && entry.type !== query.type) return false;
    if (query.tag !== undefined && !entry.tags.includes(query.tag)) return false;
    if (query.familyHash !== undefined && entry.familyHash !== query.familyHash) return false;
    if (query.batchId !== undefined && entry.batchId !== query.batchId) return false;
    if (query.traceId !== undefined && entry.traceId !== query.traceId) return false;
    if (query.before !== undefined && entry.createdAt.getTime() >= query.before.getTime()) {
      return false;
    }
    if (query.after !== undefined && entry.createdAt.getTime() <= query.after.getTime()) {
      return false;
    }
    if (
      query.search !== undefined &&
      !JSON.stringify(entry.content).toLowerCase().includes(query.search.toLowerCase())
    ) {
      return false;
    }
    return true;
  }

  /** Mirror in-memory `update`: merge patch, keep `id` immutable; missing → no-op.
   *  Patches never touch createdAt/id in practice, so the indexes never drift. */
  async update(id: string, patch: Partial<Entry>): Promise<void> {
    const raw = await this.redis.get(this.entryKey(id));
    if (raw === null) return;
    const existing = this.parseEntry(raw);
    if (existing === null) return;
    const merged: Entry = { ...existing, ...patch, id: existing.id };
    await this.redis
      .multi()
      .set(this.entryKey(id), JSON.stringify(merged))
      .set(this.metaKey(id), JSON.stringify(withoutContent(merged)))
      .exec();
  }

  /**
   * Remove entries with `createdAt < olderThan`. Older = larger inv = lexically
   * greater, so the prune candidates are `ZRANGEBYLEX idx (<invBound(olderThan)> +`.
   *
   * Mirrors in-memory `prune`: when `keepLast` is set, the newest `keepLast` of
   * the to-be-pruned entries survive; the rest (and their index/tag bookkeeping)
   * are removed. Returns the number actually removed.
   */
  async prune(olderThan: Date, keepLast?: number): Promise<number> {
    return this.pruneWith(this.indexKey(), olderThan, keepLast, null);
  }

  async pruneScoped(input: PruneScope): Promise<number> {
    // Scope by SOURCE INDEX where possible: a single `type` scans that type's
    // own inv-ordered index (no false candidates, no per-entry type re-check).
    // `excludeTypes` has no precomputed index, so scan the primary index and
    // skip excluded types after loading each entry (we load it anyway to clean
    // up its secondary indexes). `keepLast` semantics match prune().
    if (input.type !== undefined) {
      return this.pruneWith(this.typeIndexKey(input.type), input.before, input.keepLast, null);
    }
    const excluded =
      input.excludeTypes !== undefined && input.excludeTypes.length > 0
        ? new Set(input.excludeTypes)
        : null;
    return this.pruneWith(this.indexKey(), input.before, input.keepLast, excluded);
  }

  /**
   * Shared prune core. Scans `sourceIndex` for members older than `olderThan`,
   * spares the newest `keepLast` of them, optionally drops members whose entry
   * `type` is in `excludeTypes`, and removes the survivors' rows plus every
   * secondary index reference in one pipeline. Returns the number removed.
   */
  private async pruneWith(
    sourceIndex: string,
    olderThan: Date,
    keepLast: number | undefined,
    excludeTypes: Set<string> | null,
  ): Promise<number> {
    // `createdAt < cutoff` ⟺ `createdAt <= cutoff - 1`: an inclusive bound on that
    // millisecond's prefix keeps entries stamped exactly at the cutoff.
    const boundary = `[${invBound(olderThan.getTime() - 1)}`;
    // Candidates are returned oldest-first (largest member first is `+`, but
    // ZRANGEBYLEX is ascending, so smaller inv→ first; within this range the
    // smallest member is the newest of the OLD entries).
    const candidates = await this.redis.zrangebylex(sourceIndex, boundary, '+');
    if (candidates.length === 0) return 0;

    // candidates ascending = newest-first among the old set. Keep the newest `keepLast`.
    const keep = keepLast !== undefined ? Math.max(0, keepLast) : 0;
    const toRemoveMembers = candidates.slice(keep);
    if (toRemoveMembers.length === 0) return 0;

    return (await this.removeMembers(sourceIndex, toRemoveMembers, excludeTypes)).removed;
  }

  /**
   * Deletes the given index members' entries and every secondary index
   * reference, in one pipeline, sparing any whose type is in `excludeTypes`.
   *
   * `skipped` is the count that were SPARED and therefore remain in the source
   * index. The batched pruner needs that number: a spared member does not move,
   * so the next page must start after it, or the scan re-reads the same spared
   * prefix forever.
   */
  private async removeMembers(
    sourceIndex: string,
    members: string[],
    excludeTypes: Set<string> | null,
  ): Promise<{ removed: number; skipped: number }> {
    const toRemoveMembers = members;
    const ids = toRemoveMembers.map(idFromMember);
    const entries = await this.readEntries(ids, true);

    const deletedKeys: string[] = [];
    const indexes = new Map<string, string[]>();
    const remove = (key: string, value: string): void => {
      const values = indexes.get(key);
      if (values === undefined) indexes.set(key, [value]);
      else values.push(value);
    };
    const tagDecrements = new Map<string, number>();
    const removedTypes = new Set<string>();
    let removed = 0;
    let skipped = 0;
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      const member = toRemoveMembers[i];
      if (id === undefined || member === undefined) continue;
      const entry = entries[i] ?? null;
      // excludeTypes carve-out: spare any entry whose type is excluded. A row
      // with no readable entry can't be type-checked, so it is removed (it is
      // already orphaned/old and would otherwise leak its index members).
      if (excludeTypes !== null && entry !== null && excludeTypes.has(entry.type)) {
        skipped++;
        continue;
      }
      removed++;
      deletedKeys.push(this.entryKey(id), this.metaKey(id));
      remove(this.indexKey(), member);
      // Without its entry only the index it was read from is known: left there, it would be read
      // again by every batch.
      if (entry === null && sourceIndex !== this.indexKey()) remove(sourceIndex, member);
      if (entry !== null) {
        remove(this.typeIndexKey(entry.type), member);
        removedTypes.add(entry.type);
        if (entry.familyHash !== null) remove(this.familyIndexKey(entry.familyHash), member);
        remove(this.batchKey(entry.batchId), id);
        for (const tag of entry.tags) {
          remove(this.tagIndexKey(tag), member);
          tagDecrements.set(tag, (tagDecrements.get(tag) ?? 0) + 1);
        }
      }
    }
    if (removed === 0) return { removed, skipped };
    // One command per key, as in `store`.
    const pipeline = this.redis.multi();
    for (const chunk of chunks(deletedKeys, MAX_COMMAND_ARGS)) pipeline.del(...chunk);
    for (const [key, values] of indexes) {
      for (const chunk of chunks(values, MAX_COMMAND_ARGS)) pipeline.zrem(key, ...chunk);
    }
    await pipeline.exec();
    await this.forgetEmptyTypes([...removedTypes]);
    if (tagDecrements.size > 0) {
      await this.redis.eval(
        DECREMENT_TAGS_LUA,
        1,
        this.tagsKey(),
        ...[...tagDecrements].flatMap(([tag, count]) => [tag, String(count)]),
      );
    }
    return { removed, skipped };
  }

  /**
   * Bounded, oldest-first sibling of {@link pruneScoped}.
   *
   * Scans an index from the OLD end (`ZREVRANGEBYLEX`, since members carry an inverted timestamp so
   * descending lex order is ascending time) and removes at most `limit` entries. "All types but
   * some" goes one type index at a time: over the primary index it would read every kept entry of
   * the excluded types first, and with enough of them never reach an entry it may delete.
   */
  async pruneScopedBatch(input: BoundedPruneScope): Promise<BoundedPruneResult> {
    if (input.type !== undefined || !input.excludeTypes?.length) {
      const index = input.type !== undefined ? this.typeIndexKey(input.type) : this.indexKey();
      return this.pruneOldestBatch(index, input.before, input.limit);
    }
    const excluded = new Set(input.excludeTypes);
    let deleted = 0;
    for (const type of startingAfter(await this.storedTypes(), this.lastPrunedType)) {
      if (excluded.has(type)) continue;
      const batch = await this.pruneOldestBatch(
        this.typeIndexKey(type),
        input.before,
        input.limit - deleted,
      );
      deleted += batch.deleted;
      if (batch.deleted === 0) await this.forgetEmptyTypes([type]);
      if (batch.hasMore) {
        this.lastPrunedType = type;
        return { deleted, hasMore: true };
      }
    }
    return { deleted, hasMore: false };
  }

  /** Removes the oldest `limit` members of one index that are older than `before`. */
  private async pruneOldestBatch(
    index: string,
    before: Date,
    limit: number,
  ): Promise<BoundedPruneResult> {
    const boundary = `[${invBound(before.getTime() - 1)}`;
    const page = await this.redis.zrevrangebylex(index, '+', boundary, 'LIMIT', 0, limit);
    if (page.length === 0) return { deleted: 0, hasMore: false };
    const { removed } = await this.removeMembers(index, page, null);
    return { deleted: removed, hasMore: page.length === limit };
  }

  /** Takes the types with no entries left out of the `types` set, so it does not grow for ever. */
  private async forgetEmptyTypes(types: string[]): Promise<void> {
    if (types.length === 0) return;
    await this.redis.eval(
      FORGET_EMPTY_TYPES_LUA,
      types.length + 1,
      this.typesKey(),
      ...types.map((type) => this.typeIndexKey(type)),
      ...types,
    );
  }

  /**
   * The entry types stored, from the `types` set each flush adds to. A store written by an older
   * version has entries whose type is not in it, so the type indexes are looked up once per process.
   */
  private async storedTypes(): Promise<string[]> {
    if (!this.typesBackfilled) {
      // SCAN sees the key as Redis holds it, with the connection's own `keyPrefix`.
      const own = `${this.redis.options?.keyPrefix ?? ''}${this.typeIndexKey('')}`;
      const pattern = `${own.replace(/[\\*?[\]]/g, '\\$&')}*`;
      const found = new Set<string>();
      let cursor = '0';
      do {
        const [next, keys] = await this.redis.scan(cursor, 'MATCH', pattern, 'COUNT', 1_000);
        cursor = next;
        for (const key of keys) found.add(key.slice(own.length));
      } while (cursor !== '0');
      if (found.size > 0) await this.redis.sadd(this.typesKey(), ...found);
      this.typesBackfilled = true;
    }
    return this.redis.smembers(this.typesKey());
  }

  async tryAcquireLease(
    key: string,
    owner: string,
    ttlMs: number,
    _nowMs: number,
  ): Promise<boolean> {
    // Redis owns the expiry (PX), so the caller's `nowMs` is unused here — which
    // also means this lease cannot be confused by clock skew between pods. The
    // parameter is still declared, so the signature matches the SPI exactly.
    const result = await this.redis.eval(
      ACQUIRE_LEASE_LUA,
      1,
      this.leaseKey(key),
      owner,
      String(ttlMs),
    );
    return result === 1;
  }

  async releaseLease(key: string, owner: string): Promise<void> {
    // Compare-and-delete, so a holder whose lease already expired and was
    // re-granted cannot delete the new holder's key.
    await this.redis.eval(RELEASE_LEASE_LUA, 1, this.leaseKey(key), owner);
  }

  private leaseKey(key: string): string {
    return `${this.prefix}lease:${key}`;
  }

  /** The host owns the injected connection, so closing it is its responsibility. */
  close(): void {
    // no-op
  }

  // ── RollupStore SPI ────────────────────────────────────────────────────────

  /**
   * Additively merge deltas into their rollup hashes. Each delta is applied by a
   * single atomic Lua script ({@link RECORD_ROLLUP_LUA}): count/sum and every
   * histogram cell accumulate via HINCRBY, `max` is a compare-and-set, and the
   * bucket registers in its per-metric index — all server-side, so concurrent
   * writers to the same (metric, bucket) can't lose each other's increments.
   * Deltas target independent buckets, so they run concurrently.
   */
  async recordRollups(deltas: RollupDelta[]): Promise<void> {
    if (deltas.length === 0) return;
    await Promise.all(
      deltas.map((delta) => {
        const cells = normalizeHistogram(delta.histogram);
        return this.redis.eval(
          RECORD_ROLLUP_LUA,
          2,
          this.rollupKey(delta.metric, delta.bucketStart),
          this.rollupIndexKey(delta.metric),
          String(delta.bucketStart),
          String(delta.count),
          String(delta.sum),
          String(delta.max),
          ...cells.map((cell) => String(cell)),
        );
      }),
    );
  }

  /**
   * Buckets for the given metrics whose bucketStart is in [fromBucket, toBucket]:
   * one pipeline of ZRANGEBYSCOREs over the per-metric indexes, then one pipeline
   * of HGETALLs over every bucket found. Empty metrics ⇒ [].
   */
  async queryRollups(
    metrics: string[],
    fromBucket: number,
    toBucket: number,
  ): Promise<RollupBucket[]> {
    if (metrics.length === 0) return [];

    const indexReads = this.redis.pipeline();
    for (const metric of metrics) {
      indexReads.zrangebyscore(this.rollupIndexKey(metric), fromBucket, toBucket);
    }
    const bucketsByMetric = pipelineResults<string[]>(await indexReads.exec());

    const keys: { metric: string; bucketStart: number }[] = [];
    metrics.forEach((metric, index) => {
      for (const bucketStartRaw of bucketsByMetric[index] ?? []) {
        keys.push({ metric, bucketStart: Number(bucketStartRaw) });
      }
    });
    if (keys.length === 0) return [];

    const hashReads = this.redis.pipeline();
    for (const { metric, bucketStart } of keys) {
      hashReads.hgetall(this.rollupKey(metric, bucketStart));
    }
    const hashes = pipelineResults<Record<string, string>>(await hashReads.exec());

    const result: RollupBucket[] = [];
    keys.forEach(({ metric, bucketStart }, index) => {
      const hash = hashes[index];
      if (hash === undefined || Object.keys(hash).length === 0) return;
      result.push({
        metric,
        bucketStart,
        count: Number(hash.count ?? 0),
        sum: Number(hash.sum ?? 0),
        max: Number(hash.max ?? 0),
        histogram: this.readHistogram(hash),
      });
    });
    return result;
  }

  /**
   * Entries for `ids`, in order, `null` where missing or unreadable. Without
   * content they come from the `m:<id>` copies, falling back to the full entry
   * for ids that have none.
   */
  private async readEntries(ids: string[], withoutContentOnly: boolean): Promise<(Entry | null)[]> {
    if (ids.length === 0) return [];
    if (!withoutContentOnly) {
      const raws = await this.redis.mget(...ids.map((id) => this.entryKey(id)));
      return raws.map((raw) => (raw === null ? null : this.parseEntry(raw)));
    }
    const metas = await this.redis.mget(...ids.map((id) => this.metaKey(id)));
    const entries = metas.map((raw) => (raw === null ? null : this.parseEntry(raw)));
    const missing: number[] = [];
    metas.forEach((raw, index) => {
      if (raw === null) missing.push(index);
    });
    if (missing.length > 0) {
      const raws = await this.redis.mget(
        ...missing.map((index) => this.entryKey(ids[index] ?? '')),
      );
      raws.forEach((raw, position) => {
        const index = missing[position];
        if (index !== undefined) entries[index] = raw === null ? null : this.parseEntry(raw);
      });
    }
    return entries.map((entry) => (entry === null ? null : { ...entry, content: null }));
  }

  /** Whether a read can skip content: asked to omit it, and no `search` matches on it. */
  private readsWithoutContent(query: EntryQuery): boolean {
    return query.omitContent === true && query.search === undefined;
  }

  /**
   * Resiliently parse a stored entry: bad JSON yields null (dropped by callers),
   * and `createdAt` is revived from its ISO string back into a Date.
   */
  private parseEntry(raw: string): Entry | null {
    const parsed = safeJsonParse<Record<string, unknown> | null>(raw, null);
    if (parsed === null || typeof parsed !== 'object') return null;
    const candidate = parsed as Omit<Partial<Entry>, 'createdAt'> & { createdAt?: unknown };
    if (typeof candidate.id !== 'string' || typeof candidate.batchId !== 'string') {
      return null;
    }
    const createdAt =
      typeof candidate.createdAt === 'string' || typeof candidate.createdAt === 'number'
        ? new Date(candidate.createdAt)
        : new Date(Number.NaN);
    return {
      id: candidate.id,
      batchId: candidate.batchId,
      type: typeof candidate.type === 'string' ? candidate.type : '',
      familyHash: typeof candidate.familyHash === 'string' ? candidate.familyHash : null,
      content: candidate.content ?? {},
      tags: Array.isArray(candidate.tags) ? candidate.tags : [],
      sequence: typeof candidate.sequence === 'number' ? candidate.sequence : 0,
      durationMs: typeof candidate.durationMs === 'number' ? candidate.durationMs : null,
      origin: isBatchOrigin(candidate.origin) ? candidate.origin : 'manual',
      instanceId: typeof candidate.instanceId === 'string' ? candidate.instanceId : '',
      traceId: typeof candidate.traceId === 'string' ? candidate.traceId : null,
      spanId: typeof candidate.spanId === 'string' ? candidate.spanId : null,
      createdAt,
    };
  }

  /** Single primary index for a query: family (the narrowest), else type, else tag, else global. */
  private primaryIndexKey(query: EntryQuery): string {
    if (query.familyHash !== undefined) return this.familyIndexKey(query.familyHash);
    if (query.type !== undefined) return this.typeIndexKey(query.type);
    if (query.tag !== undefined) return this.tagIndexKey(query.tag);
    return this.indexKey();
  }

  /**
   * Lower lex bound for the range when there is no cursor. `before` (createdAt <
   * beforeMs → older → larger inv → larger member) raises the MIN. Since createdAt
   * is integer ms, `createdAt < beforeMs` ⟺ `createdAt <= beforeMs - 1`, whose
   * smallest qualifying inv is `invBound(beforeMs - 1)`, so `[invBound(beforeMs-1)`
   * is an inclusive lower bound.
   */
  private minBound(query: EntryQuery): string {
    if (query.before !== undefined) {
      return `[${invBound(query.before.getTime() - 1)}`;
    }
    return '-';
  }

  /**
   * Upper lex bound. `after` (createdAt > afterMs → newer → smaller inv → smaller
   * member) lowers the MAX. A member at exactly afterMs is `invBound(afterMs):id`
   * which is `> invBound(afterMs)`, so `(invBound(afterMs)` (exclusive) excludes
   * everything `>= invBound(afterMs)`, keeping only strictly-newer entries.
   */
  private maxBound(query: EntryQuery): string {
    if (query.after !== undefined) {
      return `(${invBound(query.after.getTime())}`;
    }
    return '+';
  }

  /** Whether predicates beyond the chosen primary index must be applied in app code. */
  private needsPostFilter(query: EntryQuery, indexKey: string): boolean {
    const primaryHandlesType =
      query.type !== undefined && indexKey === this.typeIndexKey(query.type);
    const primaryHandlesTag = query.tag !== undefined && indexKey === this.tagIndexKey(query.tag);
    const primaryHandlesFamily =
      query.familyHash !== undefined && indexKey === this.familyIndexKey(query.familyHash);

    if (query.type !== undefined && !primaryHandlesType) return true;
    if (query.tag !== undefined && !primaryHandlesTag) return true;
    if (query.familyHash !== undefined && !primaryHandlesFamily) return true;
    if (query.batchId !== undefined) return true;
    if (query.traceId !== undefined) return true;
    if (query.search !== undefined) return true;
    return false;
  }

  /** Apply the secondary AND predicates not covered by the primary index. */
  private matchesSecondary(entry: Entry, query: EntryQuery, indexKey: string): boolean {
    if (
      query.type !== undefined &&
      indexKey !== this.typeIndexKey(query.type) &&
      entry.type !== query.type
    ) {
      return false;
    }
    if (
      query.tag !== undefined &&
      indexKey !== this.tagIndexKey(query.tag) &&
      !entry.tags.includes(query.tag)
    ) {
      return false;
    }
    if (
      query.familyHash !== undefined &&
      indexKey !== this.familyIndexKey(query.familyHash) &&
      entry.familyHash !== query.familyHash
    ) {
      return false;
    }
    if (query.batchId !== undefined && entry.batchId !== query.batchId) return false;
    if (query.traceId !== undefined && entry.traceId !== query.traceId) return false;
    if (
      query.search !== undefined &&
      !JSON.stringify(entry.content).toLowerCase().includes(query.search.toLowerCase())
    ) {
      return false;
    }
    return true;
  }

  private entryKey(id: string): string {
    return `${this.prefix}e:${id}`;
  }

  private metaKey(id: string): string {
    return `${this.prefix}m:${id}`;
  }

  private indexKey(): string {
    return `${this.prefix}idx`;
  }

  private typeIndexKey(type: string): string {
    return `${this.prefix}idx:type:${type}`;
  }

  private tagIndexKey(tag: string): string {
    return `${this.prefix}idx:tag:${tag}`;
  }

  private familyIndexKey(familyHash: string): string {
    return `${this.prefix}idx:family:${familyHash}`;
  }

  private batchKey(batchId: string): string {
    return `${this.prefix}batch:${batchId}`;
  }

  private typesKey(): string {
    return `${this.prefix}types`;
  }

  private tagsKey(): string {
    return `${this.prefix}tags`;
  }

  private rollupKey(metric: string, bucketStart: number): string {
    return `${this.prefix}r:${metric}:${bucketStart}`;
  }

  private rollupIndexKey(metric: string): string {
    return `${this.prefix}rz:${metric}`;
  }

  /**
   * Reconstruct a bucket's latency histogram from a rollup hash. Current writes
   * store one atomic counter per cell (`h0`..`h{N-1}`); pre-migration buckets
   * stored a single JSON `histogram` blob. Merge both so a bucket that straddles
   * the format change (legacy events in the blob, newer events in the cells)
   * reports the correct total. A given event is only ever recorded in one of the
   * two, so the merge never double-counts.
   */
  private readHistogram(hash: Record<string, string>): number[] {
    const cells = emptyHistogram();
    for (let i = 0; i < HISTOGRAM_BUCKET_COUNT; i += 1) {
      const raw = hash[`h${i}`];
      if (raw !== undefined) cells[i] = Number(raw);
    }
    return mergeHistograms(cells, this.parseHistogram(hash.histogram ?? null));
  }

  /**
   * Parses a stored histogram JSON field back into a number[]. Missing field
   * (legacy hash) and any malformed JSON yield null, which the caller normalizes
   * into an all-zeros array of the canonical length.
   */
  private parseHistogram(raw: string | null): number[] | null {
    if (raw === null) return null;
    const parsed = safeJsonParse<number[] | null>(raw, null);
    if (!Array.isArray(parsed)) return null;
    return parsed.map((value) => (typeof value === 'number' ? value : 0));
  }
}

/** `items` in slices of at most `size`. */
function* chunks<T>(items: T[], size: number): Generator<T[]> {
  for (let offset = 0; offset < items.length; offset += size) {
    yield items.slice(offset, offset + size);
  }
}

/** The entry as stored under `m:<id>`: every field but `content`. */
function withoutContent(entry: Entry): Omit<Entry, 'content'> {
  const { content: _content, ...rest } = entry;
  return rest;
}

/** Results of a pipeline, in command order; the first failed command rejects. */
function pipelineResults<T>(results: [Error | null, unknown][] | null): (T | undefined)[] {
  return (results ?? []).map(([error, value]) => {
    if (error !== null) throw error;
    return value as T;
  });
}

/** The contract's page order: `createdAt` descending, then `id` descending (code-unit order). */
function newestFirst(a: Entry, b: Entry): number {
  const delta = b.createdAt.getTime() - a.createdAt.getTime();
  if (delta !== 0) return delta;
  return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
}

/** `types` starting after `last`, so a type with a long backlog takes turns with the others. */
function startingAfter(types: string[], last: string | null): string[] {
  const sorted = [...types].sort();
  const from = last === null ? -1 : sorted.findIndex((type) => type > last);
  return from <= 0 ? sorted : [...sorted.slice(from), ...sorted.slice(0, from)];
}
