import type { RollupDelta } from '@dudousxd/nestjs-telescope';
import {
  type Entry,
  emptyHistogram,
  incrementHistogram,
  isRollupStore,
} from '@dudousxd/nestjs-telescope';

/** A histogram with a single sample in the cell for `durationMs`. */
function histogramAt(durationMs: number): number[] {
  const histogram = emptyHistogram();
  incrementHistogram(histogram, durationMs);
  return histogram;
}

function rollupDelta(overrides: Partial<RollupDelta> = {}): RollupDelta {
  return {
    metric: 'request',
    bucketStart: 60_000,
    count: 1,
    sum: 10,
    max: 10,
    histogram: histogramAt(10),
    ...overrides,
  };
}

import type { Redis } from 'ioredis';
import RedisMock from 'ioredis-mock';
import { beforeEach, describe, expect, it } from 'vitest';
import { RedisStorageProvider } from './redis-storage-provider.js';

function entry(over: Partial<Entry>): Entry {
  return {
    id: 'id',
    batchId: 'b',
    type: 'request',
    familyHash: null,
    content: {},
    tags: [],
    sequence: 0,
    durationMs: null,
    origin: 'http',
    instanceId: 'i',
    traceId: null,
    spanId: null,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    ...over,
  };
}

describe('RedisStorageProvider', () => {
  let store: RedisStorageProvider;
  let redis: Redis;

  beforeEach(async () => {
    // ioredis-mock instances share one in-process datastore, so flush before
    // each test to keep them isolated (fresh store per test).
    redis = new RedisMock() as unknown as Redis;
    await redis.flushall();
    store = new RedisStorageProvider(redis);
  });

  it('stores and finds an entry with its batch (createdAt revived as a Date)', async () => {
    await store.store([
      entry({ id: '1', batchId: 'b', sequence: 0 }),
      entry({ id: '2', batchId: 'b', type: 'query', sequence: 1 }),
    ]);

    const found = await store.find('1');
    expect(found?.id).toBe('1');
    expect(found?.createdAt).toBeInstanceOf(Date);
    expect(found?.createdAt.toISOString()).toBe('2026-01-01T00:00:00.000Z');
    expect(found?.batch.map((event) => event.id)).toEqual(['1', '2']);
  });

  it('omitContent nulls content after parse (no projection benefit on redis)', async () => {
    await store.store([
      entry({ id: '1', type: 'query', durationMs: 9, content: { sql: 'select 1' } }),
    ]);
    const { data } = await store.get({ omitContent: true });
    expect(data).toHaveLength(1);
    expect(data[0]!.content).toBeNull();
    expect(data[0]!.id).toBe('1');
    expect(data[0]!.durationMs).toBe(9);
  });

  it('round-trips traceId/spanId through store → find', async () => {
    await store.store([
      entry({ id: 'traced', batchId: 'tb', traceId: 't', spanId: 's' }),
      entry({ id: 'untraced', batchId: 'ub', traceId: null, spanId: null }),
    ]);

    const traced = await store.find('traced');
    expect(traced?.traceId).toBe('t');
    expect(traced?.spanId).toBe('s');

    const untraced = await store.find('untraced');
    expect(untraced?.traceId).toBeNull();
    expect(untraced?.spanId).toBeNull();
  });

  it('returns null for a missing entry', async () => {
    expect(await store.find('nope')).toBeNull();
  });

  it('returns a batch ordered by sequence', async () => {
    await store.store([
      entry({ id: 'c', batchId: 'x', sequence: 2 }),
      entry({ id: 'a', batchId: 'x', sequence: 0 }),
      entry({ id: 'b', batchId: 'x', sequence: 1 }),
    ]);

    const batch = await store.batch('x');
    expect(batch.map((event) => event.id)).toEqual(['a', 'b', 'c']);
    expect(batch.every((event) => event.createdAt instanceof Date)).toBe(true);
  });

  it('counts tags and filters by prefix', async () => {
    await store.store([
      entry({ id: '1', tags: ['queue:default', 'status:200'] }),
      entry({ id: '2', tags: ['queue:default'] }),
      entry({ id: '3', tags: ['queue:emails'] }),
    ]);

    const all = await store.tags();
    expect(new Map(all.map((tagCount) => [tagCount.tag, tagCount.count]))).toEqual(
      new Map([
        ['queue:default', 2],
        ['status:200', 1],
        ['queue:emails', 1],
      ]),
    );

    const queueOnly = await store.tags('queue:');
    expect(new Map(queueOnly.map((tagCount) => [tagCount.tag, tagCount.count]))).toEqual(
      new Map([
        ['queue:default', 2],
        ['queue:emails', 1],
      ]),
    );
  });

  it('clears all data', async () => {
    await store.store([entry({ id: '1', tags: ['x'] })]);
    expect(await store.find('1')).not.toBeNull();

    await store.clear();

    expect(await store.find('1')).toBeNull();
    expect(await store.batch('b')).toEqual([]);
    expect(await store.tags()).toEqual([]);
  });

  it('paginates newest-first via cursor with no dupes (120 entries, limit 50)', async () => {
    const base = Date.parse('2026-01-01T00:00:00Z');
    const entries = Array.from({ length: 120 }, (_, i) =>
      entry({ id: `e${i}`, batchId: `b${i}`, createdAt: new Date(base + i * 1000) }),
    );
    await store.store(entries);

    const collected: Entry[] = [];
    const pageSizes: number[] = [];
    let cursor: string | null | undefined;
    let pages = 0;
    do {
      const page = await store.get({ limit: 50, ...(cursor ? { cursor } : {}) });
      pageSizes.push(page.data.length);
      collected.push(...page.data);
      cursor = page.nextCursor;
      pages++;
      expect(pages).toBeLessThanOrEqual(10);
    } while (cursor !== null);

    expect(pages).toBe(3);
    expect(pageSizes).toEqual([50, 50, 20]);
    expect(collected).toHaveLength(120);

    // No duplicate ids.
    expect(new Set(collected.map((e) => e.id)).size).toBe(120);

    // Newest-first: createdAt strictly descending across the whole concatenation.
    for (let i = 1; i < collected.length; i++) {
      expect(collected[i - 1]!.createdAt.getTime()).toBeGreaterThan(
        collected[i]!.createdAt.getTime(),
      );
    }
    // Newest entry first, oldest last.
    expect(collected[0]!.id).toBe('e119');
    expect(collected.at(-1)?.id).toBe('e0');
  });

  it('filters by type', async () => {
    const base = Date.parse('2026-01-01T00:00:00Z');
    await store.store([
      entry({ id: '1', type: 'query', createdAt: new Date(base + 1000) }),
      entry({ id: '2', type: 'request', createdAt: new Date(base + 2000) }),
      entry({ id: '3', type: 'query', createdAt: new Date(base + 3000) }),
      entry({ id: '4', type: 'request', createdAt: new Date(base + 4000) }),
    ]);

    const page = await store.get({ type: 'query' });
    expect(page.data.map((e) => e.id)).toEqual(['3', '1']);
    expect(page.data.every((e) => e.type === 'query')).toBe(true);
  });

  it('fetches an ids set in one MGET (AND with type; empty/absent ids)', async () => {
    const base = Date.parse('2026-01-01T00:00:00Z');
    await store.store([
      entry({ id: 'a', batchId: 'ba', type: 'query', createdAt: new Date(base + 1000) }),
      entry({ id: 'b', batchId: 'bb', type: 'request', createdAt: new Date(base + 2000) }),
      entry({ id: 'c', batchId: 'bc', type: 'query', createdAt: new Date(base + 3000) }),
    ]);

    // Exactly the requested ids, with content, newest-first.
    const byIds = await store.get({ ids: ['a', 'c'] });
    expect(byIds.data.map((e) => e.id)).toEqual(['c', 'a']);
    expect(byIds.data.every((e) => e.content !== null)).toBe(true);

    // ANDs with another filter.
    const byIdsAndType = await store.get({ ids: ['a', 'b', 'c'], type: 'query' });
    expect(byIdsAndType.data.map((e) => e.id)).toEqual(['c', 'a']);

    // An id not present is simply absent.
    const withMissing = await store.get({ ids: ['a', 'missing'] });
    expect(withMissing.data.map((e) => e.id)).toEqual(['a']);

    // Empty array returns no entries.
    expect((await store.get({ ids: [] })).data).toEqual([]);
  });

  it('free-text searches content (case-insensitive substring), ANDing with type', async () => {
    const base = Date.parse('2026-01-01T00:00:00Z');
    await store.store([
      entry({
        id: 'req',
        batchId: 'br',
        type: 'request',
        content: { uri: '/api/orders' },
        createdAt: new Date(base + 1000),
      }),
      entry({
        id: 'sql',
        batchId: 'bs',
        type: 'query',
        content: { sql: 'select * from users' },
        createdAt: new Date(base + 2000),
      }),
      entry({
        id: 'cache',
        batchId: 'bc',
        type: 'cache',
        content: { key: 'kpi.json' },
        createdAt: new Date(base + 3000),
      }),
    ]);

    expect((await store.get({ search: 'orders' })).data.map((e) => e.id)).toEqual(['req']);
    expect((await store.get({ search: 'ORDERS' })).data.map((e) => e.id)).toEqual(['req']);
    expect((await store.get({ search: 'nope' })).data).toEqual([]);
    expect((await store.get({ type: 'query', search: 'users' })).data.map((e) => e.id)).toEqual([
      'sql',
    ]);
    expect((await store.get({ type: 'request', search: 'users' })).data).toEqual([]);
  });

  it('filters by traceId, excluding other traces and null', async () => {
    const base = Date.parse('2026-01-01T00:00:00Z');
    await store.store([
      entry({ id: 'a1', batchId: 'ba1', traceId: 'trace-A', createdAt: new Date(base + 1000) }),
      entry({ id: 'a2', batchId: 'ba2', traceId: 'trace-A', createdAt: new Date(base + 2000) }),
      entry({ id: 'b1', batchId: 'bb1', traceId: 'trace-B', createdAt: new Date(base + 3000) }),
      entry({ id: 'none', batchId: 'bn', traceId: null, createdAt: new Date(base + 4000) }),
    ]);

    const page = await store.get({ traceId: 'trace-A' });
    expect(page.data.map((e) => e.id).sort()).toEqual(['a1', 'a2']);
  });

  it('windows by before/after', async () => {
    const base = Date.parse('2026-01-01T00:00:00Z');
    // ids 0..9 at base + i*1000
    await store.store(
      Array.from({ length: 10 }, (_, i) =>
        entry({ id: `e${i}`, batchId: `b${i}`, createdAt: new Date(base + i * 1000) }),
      ),
    );

    const boundary = new Date(base + 5000); // e5

    const after = await store.get({ after: boundary });
    expect(after.data.map((e) => e.id)).toEqual(['e9', 'e8', 'e7', 'e6']);
    expect(after.data.every((e) => e.createdAt.getTime() > boundary.getTime())).toBe(true);

    const before = await store.get({ before: boundary });
    expect(before.data.map((e) => e.id)).toEqual(['e4', 'e3', 'e2', 'e1', 'e0']);
    expect(before.data.every((e) => e.createdAt.getTime() < boundary.getTime())).toBe(true);
  });

  it('updates a field while keeping id immutable', async () => {
    await store.store([entry({ id: '1', durationMs: null })]);

    await store.update('1', { durationMs: 42, id: 'hacked' });

    const found = await store.find('1');
    expect(found?.id).toBe('1');
    expect(found?.durationMs).toBe(42);
    expect(await store.find('hacked')).toBeNull();
  });

  it('update is a no-op for a missing entry', async () => {
    await store.update('nope', { durationMs: 1 });
    expect(await store.find('nope')).toBeNull();
  });

  it('prunes entries older than the cutoff and decrements tag counts', async () => {
    const base = Date.parse('2026-01-01T00:00:00Z');
    await store.store([
      entry({ id: 'old1', tags: ['a'], createdAt: new Date(base) }),
      entry({ id: 'old2', tags: ['a', 'b'], createdAt: new Date(base + 1000) }),
      entry({ id: 'new1', tags: ['a'], createdAt: new Date(base + 10_000) }),
    ]);

    const cutoff = new Date(base + 5000);
    const removed = await store.prune(cutoff);

    expect(removed).toBe(2);
    expect(await store.find('old1')).toBeNull();
    expect(await store.find('old2')).toBeNull();
    expect(await store.find('new1')).not.toBeNull();

    const tagCounts = new Map((await store.tags()).map((t) => [t.tag, t.count]));
    expect(tagCounts.get('a')).toBe(1); // only new1 remains
    expect(tagCounts.get('b')).toBeUndefined(); // dropped to 0

    const page = await store.get({});
    expect(page.data.map((e) => e.id)).toEqual(['new1']);
  });

  it('prune keepLast retains the newest N of the pruned set', async () => {
    const base = Date.parse('2026-01-01T00:00:00Z');
    await store.store([
      entry({ id: 'o0', createdAt: new Date(base) }),
      entry({ id: 'o1', createdAt: new Date(base + 1000) }),
      entry({ id: 'o2', createdAt: new Date(base + 2000) }),
      entry({ id: 'o3', createdAt: new Date(base + 3000) }),
      entry({ id: 'fresh', createdAt: new Date(base + 100_000) }),
    ]);

    const cutoff = new Date(base + 50_000); // o0..o3 are old, fresh survives
    const removed = await store.prune(cutoff, 2);

    // 4 old, keep newest 2 (o3, o2), remove 2 (o1, o0).
    expect(removed).toBe(2);
    expect(await store.find('o0')).toBeNull();
    expect(await store.find('o1')).toBeNull();
    expect(await store.find('o2')).not.toBeNull();
    expect(await store.find('o3')).not.toBeNull();
    expect(await store.find('fresh')).not.toBeNull();

    const page = await store.get({});
    expect(page.data.map((e) => e.id)).toEqual(['fresh', 'o3', 'o2']);
  });

  describe('pruneScoped', () => {
    const base = Date.parse('2026-01-01T00:00:00Z');
    const cutoff = new Date(base + 5000);

    async function seed(): Promise<void> {
      await store.store([
        entry({ id: 'req-old', type: 'request', createdAt: new Date(base) }),
        entry({ id: 'req-new', type: 'request', createdAt: new Date(base + 10_000) }),
        entry({ id: 'exc-old', type: 'exception', createdAt: new Date(base) }),
        entry({ id: 'job-old', type: 'job', createdAt: new Date(base) }),
      ]);
    }

    it('prunes ONLY the named type via its per-type index', async () => {
      await seed();
      const removed = await store.pruneScoped({ before: cutoff, type: 'exception' });
      expect(removed).toBe(1);
      expect(await store.find('exc-old')).toBeNull();
      expect(await store.find('req-old')).not.toBeNull();
      expect(await store.find('job-old')).not.toBeNull();
    });

    it('excludeTypes prunes every old entry except the carved-out type', async () => {
      await seed();
      const removed = await store.pruneScoped({ before: cutoff, excludeTypes: ['exception'] });
      expect(removed).toBe(2); // req-old + job-old
      expect(await store.find('exc-old')).not.toBeNull();
      expect(await store.find('req-old')).toBeNull();
      expect(await store.find('job-old')).toBeNull();
      expect(await store.find('req-new')).not.toBeNull();
    });

    it('keepLast spares the newest N of a single scoped type', async () => {
      await store.store([
        entry({ id: 'e0', type: 'exception', createdAt: new Date(base) }),
        entry({ id: 'e1', type: 'exception', createdAt: new Date(base + 1000) }),
        entry({ id: 'e2', type: 'exception', createdAt: new Date(base + 2000) }),
      ]);
      const removed = await store.pruneScoped({ before: cutoff, type: 'exception', keepLast: 1 });
      expect(removed).toBe(2);
      expect(await store.find('e2')).not.toBeNull();
      expect(await store.find('e1')).toBeNull();
      expect(await store.find('e0')).toBeNull();
    });
  });

  describe('pruneScopedBatch', () => {
    const base = Date.parse('2026-01-01T00:00:00Z');
    const cutoff = new Date(base + 100_000);

    async function seedOld(count: number, type = 'request'): Promise<void> {
      await store.store(
        Array.from({ length: count }, (_unused, index) =>
          entry({ id: `e${index}`, type, createdAt: new Date(base + index * 1_000) }),
        ),
      );
    }

    it('deletes at most `limit` entries, oldest first, and reports that more remain', async () => {
      await seedOld(5);
      expect(await store.pruneScopedBatch({ before: cutoff, limit: 2 })).toEqual({
        deleted: 2,
        hasMore: true,
      });
      // Oldest-first: e0/e1 went, the newest of the doomed set survive.
      expect(await store.find('e0')).toBeNull();
      expect(await store.find('e1')).toBeNull();
      expect(await store.find('e2')).not.toBeNull();
    });

    it('reports hasMore false once the scope is drained', async () => {
      await seedOld(2);
      expect(await store.pruneScopedBatch({ before: cutoff, limit: 10 })).toEqual({
        deleted: 2,
        hasMore: false,
      });
    });

    it('advances past excluded types instead of re-reading them every batch', async () => {
      // The excluded entries are the OLDEST, so a scan that did not advance its
      // offset past them would return the same spared members forever.
      await store.store([
        entry({ id: 'exc-0', type: 'exception', createdAt: new Date(base) }),
        entry({ id: 'exc-1', type: 'exception', createdAt: new Date(base + 1_000) }),
        entry({ id: 'req-0', type: 'request', createdAt: new Date(base + 2_000) }),
        entry({ id: 'req-1', type: 'request', createdAt: new Date(base + 3_000) }),
      ]);
      expect(
        await store.pruneScopedBatch({ before: cutoff, excludeTypes: ['exception'], limit: 1 }),
      ).toEqual({ deleted: 1, hasMore: true });
      expect(await store.find('req-0')).toBeNull();
      expect(await store.find('exc-0')).not.toBeNull();

      const second = await store.pruneScopedBatch({
        before: cutoff,
        excludeTypes: ['exception'],
        limit: 1,
      });
      expect(second.deleted).toBe(1);
      expect(await store.find('req-1')).toBeNull();
      expect(await store.find('exc-1')).not.toBeNull();
    });

    it('a loop of bounded batches deletes exactly what one unbounded prune would', async () => {
      await seedOld(7);
      let deleted = 0;
      for (;;) {
        const result = await store.pruneScopedBatch({ before: cutoff, limit: 3 });
        deleted += result.deleted;
        if (!result.hasMore) break;
      }
      expect(deleted).toBe(7);
      expect((await store.get({})).data).toHaveLength(0);
    });
  });

  describe('lease SPI', () => {
    it('grants to one owner, refuses another, and re-grants after release', async () => {
      expect(await store.tryAcquireLease('telescope:prune', 'pod-a', 60_000, Date.now())).toBe(
        true,
      );
      expect(await store.tryAcquireLease('telescope:prune', 'pod-b', 60_000, Date.now())).toBe(
        false,
      );
      // Re-entrant for the same owner, so a restart is not locked out by itself.
      expect(await store.tryAcquireLease('telescope:prune', 'pod-a', 60_000, Date.now())).toBe(
        true,
      );

      await store.releaseLease('telescope:prune', 'pod-a');
      expect(await store.tryAcquireLease('telescope:prune', 'pod-b', 60_000, Date.now())).toBe(
        true,
      );
    });

    it('ignores a release from an owner that does not hold the lease', async () => {
      await store.tryAcquireLease('telescope:prune', 'pod-a', 60_000, Date.now());
      await store.releaseLease('telescope:prune', 'pod-b');
      expect(await store.tryAcquireLease('telescope:prune', 'pod-c', 60_000, Date.now())).toBe(
        false,
      );
    });
  });

  describe('RollupStore SPI', () => {
    it('is detected as a RollupStore (both methods present)', () => {
      expect(isRollupStore(store)).toBe(true);
    });

    it('records then queries rollups (round-trip) incl. histogram', async () => {
      await store.recordRollups([
        rollupDelta({ metric: 'request', count: 2, sum: 30, max: 20, histogram: histogramAt(20) }),
        rollupDelta({ metric: 'query', count: 1, sum: 5, max: 5, histogram: histogramAt(5) }),
      ]);

      const buckets = await store.queryRollups(['request', 'query'], 0, 120_000);
      const byMetric = new Map(buckets.map((b) => [b.metric, b]));
      expect(byMetric.get('request')).toEqual({
        metric: 'request',
        bucketStart: 60_000,
        count: 2,
        sum: 30,
        max: 20,
        histogram: histogramAt(20),
      });
      expect(byMetric.get('query')).toEqual({
        metric: 'query',
        bucketStart: 60_000,
        count: 1,
        sum: 5,
        max: 5,
        histogram: histogramAt(5),
      });
    });

    it('accumulates count/sum, keeps the running max, and merges histograms (additive contract)', async () => {
      await store.recordRollups([
        rollupDelta({ count: 2, sum: 30, max: 20, histogram: histogramAt(20) }),
      ]);
      // Second delta for the SAME (metric, bucket): count/sum add, max is the
      // running max, histograms merge element-wise.
      await store.recordRollups([
        rollupDelta({ count: 3, sum: 12, max: 8, histogram: histogramAt(8) }),
      ]);

      const expectedHistogram = emptyHistogram();
      incrementHistogram(expectedHistogram, 20);
      incrementHistogram(expectedHistogram, 8);

      const [bucket] = await store.queryRollups(['request'], 0, 120_000);
      expect(bucket).toEqual({
        metric: 'request',
        bucketStart: 60_000,
        count: 5, // 2 + 3
        sum: 42, // 30 + 12
        max: 20, // max(20, 8)
        histogram: expectedHistogram,
      });
    });

    it('raises the running max when a later delta is larger', async () => {
      await store.recordRollups([
        rollupDelta({ count: 1, sum: 5, max: 5, histogram: histogramAt(5) }),
      ]);
      await store.recordRollups([
        rollupDelta({ count: 1, sum: 99, max: 99, histogram: histogramAt(99) }),
      ]);

      const [bucket] = await store.queryRollups(['request'], 0, 120_000);
      expect(bucket?.max).toBe(99);
    });

    it('filters by metric set and bucket range; empty metrics ⇒ []', async () => {
      await store.recordRollups([
        rollupDelta({ metric: 'request', bucketStart: 60_000, count: 1, sum: 1, max: 1 }),
        rollupDelta({ metric: 'request', bucketStart: 120_000, count: 1, sum: 1, max: 1 }),
        rollupDelta({ metric: 'request', bucketStart: 180_000, count: 1, sum: 1, max: 1 }),
        rollupDelta({ metric: 'query', bucketStart: 120_000, count: 1, sum: 1, max: 1 }),
      ]);

      // Range excludes 60_000 and 180_000; metric set excludes 'query'.
      const buckets = await store.queryRollups(['request'], 100_000, 150_000);
      expect(buckets.map((b) => b.bucketStart)).toEqual([120_000]);
      expect(buckets.every((b) => b.metric === 'request')).toBe(true);

      // Both metrics in range.
      const both = await store.queryRollups(['request', 'query'], 100_000, 150_000);
      expect(new Set(both.map((b) => b.metric))).toEqual(new Set(['request', 'query']));

      // Empty metrics short-circuits.
      expect(await store.queryRollups([], 0, 1_000_000)).toEqual([]);
    });

    it('empty deltas is a no-op', async () => {
      await store.recordRollups([]);
      expect(await store.queryRollups(['request'], 0, 1_000_000)).toEqual([]);
    });

    it('clear() empties rollups too', async () => {
      await store.recordRollups([rollupDelta({ count: 1, sum: 1, max: 1 })]);
      expect(await store.queryRollups(['request'], 0, 1_000_000)).toHaveLength(1);

      await store.clear();

      expect(await store.queryRollups(['request'], 0, 1_000_000)).toEqual([]);
    });

    it('reads a legacy rollup hash (no histogram field) back as an all-zeros histogram', async () => {
      // Simulate a pre-histogram rollup hash written directly: only count/sum/max
      // fields, registered in the per-metric index. The query must hydrate a
      // zero-array histogram of the canonical length — never NaN, never a crash.
      const key = 'telescope:r:request:60000';
      await redis.hset(key, 'count', '4', 'sum', '40', 'max', '10');
      await redis.zadd('telescope:rz:request', 60_000, '60000');

      const [bucket] = await store.queryRollups(['request'], 0, 120_000);
      expect(bucket).toEqual({
        metric: 'request',
        bucketStart: 60_000,
        count: 4,
        sum: 40,
        max: 10,
        histogram: emptyHistogram(),
      });

      // A subsequent record merges a real histogram onto the legacy zero base.
      await store.recordRollups([
        rollupDelta({ count: 1, sum: 5, max: 5, histogram: histogramAt(5) }),
      ]);
      const [merged] = await store.queryRollups(['request'], 0, 120_000);
      expect(merged?.count).toBe(5);
      expect(merged?.histogram).toEqual(histogramAt(5));
    });

    it('merges a legacy JSON histogram blob with newly-recorded cell counts', async () => {
      // A pre-migration bucket stored its histogram as one JSON field. New writes
      // accumulate per-cell counters instead; a read must merge both so a bucket
      // straddling the format change reports the full total (no double counting:
      // each event lives in exactly one of the two representations).
      const key = 'telescope:r:request:60000';
      await redis.hset(
        key,
        'count',
        '2',
        'sum',
        '20',
        'max',
        '20',
        'histogram',
        JSON.stringify(histogramAt(20)),
      );
      await redis.zadd('telescope:rz:request', 60_000, '60000');

      await store.recordRollups([
        rollupDelta({ count: 1, sum: 5, max: 5, histogram: histogramAt(5) }),
      ]);

      const expected = emptyHistogram();
      incrementHistogram(expected, 20); // legacy JSON blob
      incrementHistogram(expected, 5); // newly-recorded cell
      const [bucket] = await store.queryRollups(['request'], 0, 120_000);
      expect(bucket?.count).toBe(3);
      expect(bucket?.histogram).toEqual(expected);
    });

    it('does not lose concurrent increments to the same bucket (atomic merge)', async () => {
      // Regression: the old client-side HGET→merge→HSET lost updates when
      // concurrent writers to the same (metric, bucket) interleaved at their
      // awaits. Each delta is now a single atomic Lua script, so every increment
      // must survive. Fire many at once and assert nothing was dropped.
      const concurrency = 50;
      await Promise.all(
        Array.from({ length: concurrency }, () =>
          store.recordRollups([
            rollupDelta({ count: 1, sum: 10, max: 10, histogram: histogramAt(10) }),
          ]),
        ),
      );

      const expected = emptyHistogram();
      for (let i = 0; i < concurrency; i += 1) incrementHistogram(expected, 10);
      const [bucket] = await store.queryRollups(['request'], 0, 120_000);
      expect(bucket?.count).toBe(concurrency);
      expect(bucket?.sum).toBe(10 * concurrency);
      expect(bucket?.histogram).toEqual(expected);
    });
  });

  it('prunes past a kept type, including types written by an older version', async () => {
    const at = (ms: number) => new Date(Date.UTC(2026, 0, 1) + ms);
    await store.store([
      ...Array.from({ length: 50 }, (_, i) =>
        entry({ id: `kept-${i}`, type: 'durable', createdAt: at(i) }),
      ),
      entry({ id: 'due', type: 'query', createdAt: at(100) }),
      entry({ id: 'due-too', type: 'cache', createdAt: at(101) }),
    ]);
    // An older version kept no `types` set; a new process has to find the types itself.
    await redis.del('telescope:types');
    const upgraded = new RedisStorageProvider(redis);
    const scope = { before: at(1_000), excludeTypes: ['durable'], limit: 1 };
    expect(await upgraded.pruneScopedBatch(scope)).toEqual({ deleted: 1, hasMore: true });
    expect(await upgraded.pruneScopedBatch(scope)).toEqual({ deleted: 1, hasMore: true });
    expect(await upgraded.pruneScopedBatch(scope)).toEqual({ deleted: 0, hasMore: false });
    expect((await upgraded.get({ limit: 100 })).data).toHaveLength(50);
  });

  it('filters across index pages and returns content for the page only', async () => {
    const base = Date.UTC(2026, 0, 1);
    await store.store(
      Array.from({ length: 1_300 }, (_, i) =>
        entry({
          id: `e${String(i).padStart(4, '0')}`,
          type: 'query',
          tags: i % 400 === 0 ? ['rare'] : ['common'],
          content: { n: i },
          createdAt: new Date(base + i),
        }),
      ),
    );
    const first = await store.get({ type: 'query', tag: 'rare', limit: 3 });
    expect(first.data.map((e) => e.content)).toEqual([{ n: 1_200 }, { n: 800 }, { n: 400 }]);
    const cursor = first.nextCursor as string;
    const second = await store.get({ type: 'query', tag: 'rare', limit: 3, cursor });
    expect(second.data.map((e) => e.content)).toEqual([{ n: 0 }]);
    expect(second.nextCursor).toBeNull();
  });

  it('takes turns between types, clears orphaned members and forgets empty types', async () => {
    const at = (ms: number) => new Date(Date.UTC(2026, 0, 1) + ms);
    await store.store([
      entry({ id: 'kept', type: 'durable', createdAt: at(0) }),
      ...Array.from({ length: 5 }, (_, i) =>
        entry({ id: `cache-${i}`, type: 'cache', createdAt: at(i) }),
      ),
      entry({ id: 'query-0', type: 'query', createdAt: at(1) }),
    ]);
    // An entry gone without its index members.
    await redis.del('telescope:e:cache-0', 'telescope:m:cache-0');
    const scope = { before: at(1_000), excludeTypes: ['durable'], limit: 2 };
    await store.pruneScopedBatch(scope);
    await store.pruneScopedBatch(scope);
    // The backlog of `cache` did not keep `query` waiting.
    expect(await store.find('query-0')).toBeNull();
    while ((await store.pruneScopedBatch(scope)).hasMore);
    expect(await redis.zcard('telescope:idx:type:cache')).toBe(0);
    expect(await redis.smembers('telescope:types')).toEqual(['durable']);
    expect(await store.find('kept')).not.toBeNull();
  });

  it('forgets an emptied type on every prune path', async () => {
    const types = async () => (await redis.smembers('telescope:types')).sort();
    await store.store([
      entry({ id: 'a', type: 'cache' }),
      entry({ id: 'b', type: 'query' }),
      entry({ id: 'c', type: 'request' }),
    ]);
    expect(await types()).toEqual(['cache', 'query', 'request']);
    const before = new Date('2026-02-01T00:00:00Z');
    await store.pruneScopedBatch({ before, type: 'cache', limit: 10 });
    expect(await types()).toEqual(['query', 'request']);
    await store.pruneScoped({ before, type: 'query' });
    expect(await types()).toEqual(['request']);
    await store.pruneScopedBatch({ before, limit: 10 });
    expect(await types()).toEqual([]);
  });
});
