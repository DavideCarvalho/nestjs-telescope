// packages/core/src/recorder/recorder.spec.ts
import { describe, expect, it, vi } from 'vitest';
import { createBatch } from '../context/batch.js';
import { TelescopeContext } from '../context/telescope-context.js';
import type { Entry, RecordInput } from '../entry/entry.js';
import { InMemoryStorageProvider } from '../storage/in-memory-storage-provider.js';
import type { StorageProvider } from '../storage/storage-provider.js';
import { Recorder } from './recorder.js';

function makeRecorder(over: Partial<ConstructorParameters<typeof Recorder>[0]> = {}) {
  const storage = new InMemoryStorageProvider();
  const context = new TelescopeContext();
  let counter = 0;
  const recorder = new Recorder({
    storage,
    context,
    instanceId: 'pod-1',
    taggers: [],
    redact: {},
    sampling: {},
    bufferSize: 100,
    now: () => 1_000,
    random: () => 0,
    // Default to an instant backoff so the bounded store-retry never parks a
    // real timer in tests. Individual cases override `delay` to drive timing.
    delay: () => Promise.resolve(),
    idFactory: () => `id-${counter++}`,
    ...over,
  });
  return { recorder, storage, context };
}

/** A StorageProvider whose store() resolves only when you call resolve(). */
function makeDeferredStorage(): {
  storage: StorageProvider;
  resolve: () => void;
  storeCallCount: () => number;
} {
  let callCount = 0;
  let resolveFn: (() => void) | null = null;
  const storage: StorageProvider = {
    store: (_entries: Entry[]): Promise<void> => {
      callCount += 1;
      return new Promise<void>((resolve) => {
        resolveFn = resolve;
      });
    },
    update: () => Promise.resolve(),
    find: () => Promise.resolve(null),
    get: () => Promise.resolve({ data: [], nextCursor: null }),
    batch: () => Promise.resolve([]),
    tags: () => Promise.resolve([]),
    prune: () => Promise.resolve(0),
    clear: () => Promise.resolve(),
  };
  return {
    storage,
    resolve: () => resolveFn?.(),
    storeCallCount: () => callCount,
  };
}

describe('Recorder', () => {
  it('enriches an input into an entry with batch id, sequence, instance id', async () => {
    const { recorder, storage, context } = makeRecorder();
    await context.run(
      createBatch(
        'http',
        () => 'batch-1',
        () => 1_000,
      ),
      async () => {
        recorder.record({ type: 'request', content: { statusCode: 200 } });
      },
    );
    await recorder.flush();

    const page = await storage.get({});
    expect(page.data).toHaveLength(1);
    const entry = page.data[0]!;
    expect(entry.batchId).toBe('batch-1');
    expect(entry.sequence).toBe(0);
    expect(entry.instanceId).toBe('pod-1');
    expect(entry.origin).toBe('http');
    expect(entry.createdAt).toEqual(new Date(1_000));
  });

  it('redacts content and applies taggers before storing', async () => {
    const { recorder, storage } = makeRecorder({
      taggers: [(e) => [`type:${e.type}`]],
    });
    recorder.record({ type: 'request', content: { password: 'secret', statusCode: 200 } });
    await recorder.flush();

    const entry = (await storage.get({})).data[0]!;
    expect((entry.content as any).password).toBe('[REDACTED]');
    expect(entry.tags).toContain('type:request');
  });

  it('gives entries outside any batch a synthetic batch id', async () => {
    const { recorder, storage } = makeRecorder();
    recorder.record({ type: 'exception', content: {} });
    await recorder.flush();
    expect((await storage.get({})).data[0]!.batchId).toBe('id-0');
  });

  it('drops by sampling rate without blocking', async () => {
    const { recorder, storage } = makeRecorder({ sampling: { query: 0 }, random: () => 0.5 });
    recorder.record({ type: 'query', content: {} });
    await recorder.flush();
    expect((await storage.get({})).data).toHaveLength(0);
  });

  it('drops oldest and counts when the buffer overflows', async () => {
    const { recorder, storage } = makeRecorder({ bufferSize: 2 });
    recorder.record({ type: 'request', content: { n: 1 } });
    recorder.record({ type: 'request', content: { n: 2 } });
    recorder.record({ type: 'request', content: { n: 3 } });
    expect(recorder.droppedCount).toBe(1);
    await recorder.flush();
    const stored = (await storage.get({})).data.map((e) => (e.content as any).n).sort();
    expect(stored).toEqual([2, 3]);
  });

  it('flush is a no-op when the buffer is empty', async () => {
    const { recorder } = makeRecorder();
    await expect(recorder.flush()).resolves.toBeUndefined();
  });

  describe('onFlushStored hook', () => {
    it('fires with the just-stored entries after a successful flush', async () => {
      const seen: Entry[][] = [];
      const { recorder } = makeRecorder({
        onFlushStored: (entries) => {
          seen.push(entries);
        },
      });
      recorder.record({ type: 'exception', content: {} });
      await recorder.flush();
      expect(seen).toHaveLength(1);
      expect(seen[0]).toHaveLength(1);
      expect(seen[0]?.[0]?.type).toBe('exception');
    });

    it('does NOT fire when the batch fails to store', async () => {
      // NOTE: `InMemoryStorageProvider`'s methods live on the class prototype,
      // so `{ ...base, store: ... }` would silently drop everything but `store`
      // (a plain spread only copies OWN enumerable properties). Bind the real
      // instance's methods explicitly so `failing` is a genuine StorageProvider
      // with only `store` overridden.
      const base = new InMemoryStorageProvider();
      const failing: StorageProvider = {
        store: () => Promise.reject(new Error('down')),
        update: base.update.bind(base),
        find: base.find.bind(base),
        get: base.get.bind(base),
        batch: base.batch.bind(base),
        tags: base.tags.bind(base),
        prune: base.prune.bind(base),
        clear: base.clear.bind(base),
      };
      const onFlushStored = vi.fn();
      const { recorder } = makeRecorder({
        storage: failing,
        onFlushStored,
        delay: () => Promise.resolve(),
      });
      recorder.record({ type: 'exception', content: {} });
      await recorder.flush();
      expect(onFlushStored).not.toHaveBeenCalled();
    });

    it('swallows a throwing hook so the flush never breaks the host', async () => {
      const { recorder } = makeRecorder({
        onFlushStored: () => {
          throw new Error('hook boom');
        },
      });
      recorder.record({ type: 'exception', content: {} });
      await expect(recorder.flush()).resolves.toBeUndefined();
    });
  });

  // ── NEW TESTS ─────────────────────────────────────────────────────────────

  it('serializes concurrent flush() calls: store is invoked only once while in-flight', async () => {
    const { storage, resolve, storeCallCount } = makeDeferredStorage();
    const { recorder } = makeRecorder({ storage });

    recorder.record({ type: 'request', content: { n: 1 } });

    const p1 = recorder.flush();
    const p2 = recorder.flush(); // second call while first is in-flight

    // store must have been called exactly once so far
    expect(storeCallCount()).toBe(1);

    resolve(); // unblock the in-flight store
    await Promise.all([p1, p2]);

    // still only one store call
    expect(storeCallCount()).toBe(1);
  });

  // ── Flush retry with bounded backoff ──────────────────────────────────────

  describe('flush retry', () => {
    it('retries once after a store failure and stores on the second attempt; counts retriedFlushes', async () => {
      let attempt = 0;
      const failingThenOk: StorageProvider = {
        store: () => {
          attempt += 1;
          return attempt === 1 ? Promise.reject(new Error('transient')) : Promise.resolve();
        },
        update: () => Promise.resolve(),
        find: () => Promise.resolve(null),
        get: () => Promise.resolve({ data: [], nextCursor: null }),
        batch: () => Promise.resolve([]),
        tags: () => Promise.resolve([]),
        prune: () => Promise.resolve(0),
        clear: () => Promise.resolve(),
      };
      const delay = vi.fn(() => Promise.resolve());
      const { recorder } = makeRecorder({ storage: failingThenOk, delay });

      recorder.record({ type: 'request', content: { n: 1 } });
      await recorder.flush();

      // store() called exactly twice (fail, then succeed), with one backoff.
      expect(attempt).toBe(2);
      expect(delay).toHaveBeenCalledTimes(1);
      // The batch persisted, so nothing was dropped.
      expect(recorder.storeFailedDropped).toBe(0);
      expect(recorder.droppedCount).toBe(0);
      expect(recorder.getSelfMetrics().retriedFlushes).toBe(1);
    });

    it('honors the configured retryDelayMs as the backoff', async () => {
      let attempt = 0;
      const failingThenOk: StorageProvider = {
        store: () => {
          attempt += 1;
          return attempt === 1 ? Promise.reject(new Error('transient')) : Promise.resolve();
        },
        update: () => Promise.resolve(),
        find: () => Promise.resolve(null),
        get: () => Promise.resolve({ data: [], nextCursor: null }),
        batch: () => Promise.resolve([]),
        tags: () => Promise.resolve([]),
        prune: () => Promise.resolve(0),
        clear: () => Promise.resolve(),
      };
      const delay = vi.fn(() => Promise.resolve());
      const { recorder } = makeRecorder({ storage: failingThenOk, delay, retryDelayMs: 250 });

      recorder.record({ type: 'request', content: {} });
      await recorder.flush();

      expect(delay).toHaveBeenCalledWith(250);
    });

    it('drops and counts after the retry also fails (two failures total)', async () => {
      let attempt = 0;
      const onDrop = vi.fn();
      const alwaysFailing: StorageProvider = {
        store: () => {
          attempt += 1;
          return Promise.reject(new Error('disk full'));
        },
        update: () => Promise.resolve(),
        find: () => Promise.resolve(null),
        get: () => Promise.resolve({ data: [], nextCursor: null }),
        batch: () => Promise.resolve([]),
        tags: () => Promise.resolve([]),
        prune: () => Promise.resolve(0),
        clear: () => Promise.resolve(),
      };
      const delay = vi.fn(() => Promise.resolve());
      const { recorder } = makeRecorder({ storage: alwaysFailing, delay, onDrop });

      recorder.record({ type: 'request', content: {} });
      recorder.record({ type: 'request', content: {} });
      await recorder.flush();

      // Two store attempts (initial + one retry), then drop the whole batch.
      expect(attempt).toBe(2);
      expect(recorder.getSelfMetrics().retriedFlushes).toBe(1);
      expect(recorder.storeFailedDropped).toBe(2);
      expect(recorder.droppedCount).toBe(2);
      expect(onDrop).toHaveBeenCalledWith(2, 'store-failed');
    });

    it('does not pile up flushes during a retry: the ring keeps absorbing and a concurrent flush() shares the in-flight promise', async () => {
      let storeCalls = 0;
      // A mutable ref cell (not a bare `let`): a `let` reassigned from inside the
      // `delay` closure below and then read at the bottom of this test collapses
      // to `never` under TS's control-flow analysis (a closure-narrowing quirk —
      // TS tries to track the reassignment across the closure boundary and gets
      // it wrong). Boxing it in an object sidesteps that entirely.
      const retryGate: { release: (() => void) | null } = { release: null };
      // First store rejects; the backoff delay is gated on retryGate.release() so
      // we can drive records into the ring WHILE the single flush is mid-retry.
      const failingThenOk: StorageProvider = {
        store: () => {
          storeCalls += 1;
          return storeCalls === 1 ? Promise.reject(new Error('transient')) : Promise.resolve();
        },
        update: () => Promise.resolve(),
        find: () => Promise.resolve(null),
        get: () => Promise.resolve({ data: [], nextCursor: null }),
        batch: () => Promise.resolve([]),
        tags: () => Promise.resolve([]),
        prune: () => Promise.resolve(0),
        clear: () => Promise.resolve(),
      };
      // Resolves once the flush has reached the backoff (i.e. first store failed).
      let signalDelayReached: (() => void) | null = null;
      const delayReached = new Promise<void>((resolve) => {
        signalDelayReached = resolve;
      });
      const delay = (): Promise<void> =>
        new Promise<void>((resolve) => {
          retryGate.release = () => resolve();
          signalDelayReached?.();
        });
      const { recorder } = makeRecorder({ storage: failingThenOk, delay });

      recorder.record({ type: 'request', content: { n: 1 } });
      const flushPromise = recorder.flush();

      // Wait until the flush is parked inside the backoff after its first failure.
      await delayReached;

      // A second flush() must NOT start a new store — it shares the in-flight one.
      const concurrent = recorder.flush();
      // The ring keeps absorbing new records meanwhile.
      recorder.record({ type: 'request', content: { n: 2 } });
      expect(storeCalls).toBe(1);

      retryGate.release?.(); // let the retry proceed (and succeed)
      await Promise.all([flushPromise, concurrent]);

      // Exactly initial + retry = 2 store calls for the single batch; no pileup.
      expect(storeCalls).toBe(2);
      expect(recorder.getSelfMetrics().retriedFlushes).toBe(1);
      // The record that arrived during the retry is still buffered for next flush.
      expect(recorder.getSelfMetrics().bufferUsed).toBe(1);
    });
  });

  it('overflowDropped and storeFailedDropped track separate buckets; droppedCount is their sum', async () => {
    // overflow: bufferSize 2, push 3 entries
    const { recorder: r1 } = makeRecorder({ bufferSize: 2 });
    r1.record({ type: 'request', content: {} });
    r1.record({ type: 'request', content: {} });
    r1.record({ type: 'request', content: {} });
    expect(r1.overflowDropped).toBe(1);
    expect(r1.storeFailedDropped).toBe(0);
    expect(r1.droppedCount).toBe(1);

    // store-failure: rejecting storage
    const failingStorage: StorageProvider = {
      store: () => Promise.reject(new Error('disk full')),
      update: () => Promise.resolve(),
      find: () => Promise.resolve(null),
      get: () => Promise.resolve({ data: [], nextCursor: null }),
      batch: () => Promise.resolve([]),
      tags: () => Promise.resolve([]),
      prune: () => Promise.resolve(0),
      clear: () => Promise.resolve(),
    };
    const { recorder: r2 } = makeRecorder({ storage: failingStorage });
    r2.record({ type: 'request', content: {} });
    r2.record({ type: 'request', content: {} });
    await r2.flush(); // drains 2 entries, store rejects → storeFailedDropped += 2
    expect(r2.overflowDropped).toBe(0);
    expect(r2.storeFailedDropped).toBe(2);
    expect(r2.droppedCount).toBe(2);
  });

  it('calls onDrop with reason "overflow" when buffer overflows', () => {
    const onDrop = vi.fn();
    const { recorder } = makeRecorder({ bufferSize: 2, onDrop });
    recorder.record({ type: 'request', content: { n: 1 } });
    recorder.record({ type: 'request', content: { n: 2 } });
    recorder.record({ type: 'request', content: { n: 3 } }); // triggers overflow
    expect(onDrop).toHaveBeenCalledWith(1, 'overflow');
  });

  it('calls onDrop with reason "store-failed" when storage rejects', async () => {
    const onDrop = vi.fn();
    const failingStorage: StorageProvider = {
      store: () => Promise.reject(new Error('boom')),
      update: () => Promise.resolve(),
      find: () => Promise.resolve(null),
      get: () => Promise.resolve({ data: [], nextCursor: null }),
      batch: () => Promise.resolve([]),
      tags: () => Promise.resolve([]),
      prune: () => Promise.resolve(0),
      clear: () => Promise.resolve(),
    };
    const { recorder } = makeRecorder({ storage: failingStorage, onDrop });
    recorder.record({ type: 'request', content: {} });
    await recorder.flush();
    expect(onDrop).toHaveBeenCalledWith(1, 'store-failed');
  });

  it('a faulty onDrop hook does not break the Recorder', async () => {
    const onDrop = () => {
      throw new Error('hook error');
    };
    const { recorder, storage } = makeRecorder({ bufferSize: 1, onDrop });
    // overflow to trigger onDrop
    recorder.record({ type: 'request', content: { n: 1 } });
    recorder.record({ type: 'request', content: { n: 2 } });
    // flush should still work and store the surviving entry
    await expect(recorder.flush()).resolves.toBeUndefined();
    const stored = await storage.get({});
    expect(stored.data).toHaveLength(1);
  });

  it('uses startedAt as createdAt when provided', async () => {
    const explicitDate = new Date('2024-01-15T10:30:00.000Z');
    const { recorder, storage } = makeRecorder({ now: () => 9_999_999 });
    recorder.record({ type: 'request', content: {}, startedAt: explicitDate });
    await recorder.flush();
    const entry = (await storage.get({})).data[0]!;
    expect(entry.createdAt).toEqual(explicitDate);
  });

  it('falls back to now() for createdAt when startedAt is absent', async () => {
    const { recorder, storage } = makeRecorder({ now: () => 1_000 });
    recorder.record({ type: 'request', content: {} });
    await recorder.flush();
    const entry = (await storage.get({})).data[0]!;
    expect(entry.createdAt).toEqual(new Date(1_000));
  });

  // ── Default sampling fallback ─────────────────────────────────────────────

  it('drops an entry of any type when sampling default is 0 and no per-type rate exists', async () => {
    const { recorder, storage } = makeRecorder({
      sampling: { default: 0 },
      random: () => 0.5,
    });
    recorder.record({ type: 'request', content: {} });
    await recorder.flush();
    expect((await storage.get({})).data).toHaveLength(0);
  });

  it('keeps a query entry when per-type rate is 1 even though default is 0', async () => {
    const { recorder, storage } = makeRecorder({
      sampling: { query: 1, default: 0 },
      random: () => 0.5,
    });
    recorder.record({ type: 'query', content: {} });
    await recorder.flush();
    expect((await storage.get({})).data).toHaveLength(1);
  });

  // ── Tail-sampling (per-type rule objects) ─────────────────────────────────

  describe('tail-sampling', () => {
    it('a bare per-type number behaves exactly as before: rate 0 drops, rate 1 keeps', async () => {
      // rate 0 → drop regardless of randomness
      const dropped = makeRecorder({ sampling: { cache: 0 }, random: () => 0 });
      dropped.recorder.record({ type: 'cache', content: { hit: true } });
      await dropped.recorder.flush();
      expect((await dropped.storage.get({})).data).toHaveLength(0);

      // rate 1 → keep regardless of randomness
      const kept = makeRecorder({ sampling: { cache: 1 }, random: () => 0.99 });
      kept.recorder.record({ type: 'cache', content: { hit: true } });
      await kept.recorder.flush();
      expect((await kept.storage.get({})).data).toHaveLength(1);
    });

    it('applies the object rule rate: random under rate keeps, at/over rate drops', async () => {
      // random 0.05 < 0.1 → keep
      const kept = makeRecorder({
        sampling: { cache: { rate: 0.1 } },
        random: () => 0.05,
      });
      kept.recorder.record({ type: 'cache', content: { hit: true } });
      await kept.recorder.flush();
      expect((await kept.storage.get({})).data).toHaveLength(1);

      // random 0.5 ≥ 0.1 → drop
      const dropped = makeRecorder({
        sampling: { cache: { rate: 0.1 } },
        random: () => 0.5,
      });
      dropped.recorder.record({ type: 'cache', content: { hit: true } });
      await dropped.recorder.flush();
      expect((await dropped.storage.get({})).data).toHaveLength(0);
    });

    it('keepErrors keeps a failed entry even at rate 0 (content.failed)', async () => {
      const { recorder, storage } = makeRecorder({
        sampling: { cache: { rate: 0, keepErrors: true } },
        random: () => 0, // would otherwise be dropped at rate 0
      });
      recorder.record({ type: 'cache', content: { failed: true } });
      await recorder.flush();
      expect((await storage.get({})).data).toHaveLength(1);
    });

    it('keepErrors keeps an entry whose content.statusCode >= 500 at rate 0', async () => {
      const { recorder, storage } = makeRecorder({
        sampling: { request: { rate: 0, keepErrors: true } },
        random: () => 0,
      });
      recorder.record({ type: 'request', content: { statusCode: 503 } });
      await recorder.flush();
      expect((await storage.get({})).data).toHaveLength(1);
    });

    it('keepErrors keeps an entry tagged "failed" at rate 0', async () => {
      const { recorder, storage } = makeRecorder({
        sampling: { query: { rate: 0, keepErrors: true } },
        random: () => 0,
      });
      recorder.record({ type: 'query', content: { sql: 'SELECT 1' }, tags: ['failed'] });
      await recorder.flush();
      expect((await storage.get({})).data).toHaveLength(1);
    });

    it('keepSlowMs keeps a slow entry at rate 0 but lets a fast one be sampled out', async () => {
      // slow entry (durationMs >= keepSlowMs) is kept despite rate 0
      const slow = makeRecorder({
        sampling: { cache: { rate: 0, keepSlowMs: 500 } },
        random: () => 0,
      });
      slow.recorder.record({ type: 'cache', content: { hit: true }, durationMs: 750 });
      await slow.recorder.flush();
      expect((await slow.storage.get({})).data).toHaveLength(1);

      // fast & ok entry at rate 0 is dropped
      const fast = makeRecorder({
        sampling: { cache: { rate: 0, keepSlowMs: 500 } },
        random: () => 0,
      });
      fast.recorder.record({ type: 'cache', content: { hit: true }, durationMs: 5 });
      await fast.recorder.flush();
      expect((await fast.storage.get({})).data).toHaveLength(0);
    });

    it('a fast, non-error entry over the rate threshold is sampled out under a rule', async () => {
      const { recorder, storage } = makeRecorder({
        sampling: { cache: { rate: 0.1, keepErrors: true, keepSlowMs: 500 } },
        random: () => 0.9, // over rate, not an error, not slow → drop
      });
      recorder.record({ type: 'cache', content: { hit: true }, durationMs: 10 });
      await recorder.flush();
      expect((await storage.get({})).data).toHaveLength(0);
    });
  });

  // ── Filter hook ───────────────────────────────────────────────────────────

  it('filter hook: stores a request entry but excludes a query entry; droppedCount stays 0 for the excluded one', async () => {
    const { recorder, storage } = makeRecorder({
      filter: (entry) => entry.type !== 'query',
    });

    recorder.record({ type: 'request', content: { path: '/' } });
    recorder.record({ type: 'query', content: { sql: 'SELECT 1' } });
    await recorder.flush();

    const stored = (await storage.get({})).data;
    expect(stored).toHaveLength(1);
    expect(stored[0]!.type).toBe('request');

    // Intentional exclusion must NOT increment any drop counter.
    expect(recorder.droppedCount).toBe(0);
  });

  // ── Self-metrics ──────────────────────────────────────────────────────────

  describe('self-metrics', () => {
    it('reports buffer capacity, used, and high-water as records land and flush', async () => {
      const { recorder } = makeRecorder({ bufferSize: 8 });
      const initial = recorder.getSelfMetrics();
      expect(initial.bufferSize).toBe(8);
      expect(initial.bufferUsed).toBe(0);
      expect(initial.bufferHighWater).toBe(0);
      expect(initial.recorded).toBe(0);

      recorder.record({ type: 'request', content: { n: 1 } });
      recorder.record({ type: 'request', content: { n: 2 } });
      recorder.record({ type: 'request', content: { n: 3 } });

      const afterRecords = recorder.getSelfMetrics();
      expect(afterRecords.recorded).toBe(3);
      expect(afterRecords.bufferUsed).toBe(3);
      expect(afterRecords.bufferHighWater).toBe(3);

      await recorder.flush();
      const afterFlush = recorder.getSelfMetrics();
      // High-water persists even though the ring is now empty.
      expect(afterFlush.bufferUsed).toBe(0);
      expect(afterFlush.bufferHighWater).toBe(3);
      // recorded is cumulative, not reset by flush.
      expect(afterFlush.recorded).toBe(3);
    });

    it('counts a flush and the entries it drained, with deterministic timings', async () => {
      let clock = 1_000;
      const { recorder } = makeRecorder({ now: () => clock });
      recorder.record({ type: 'request', content: {} });
      recorder.record({ type: 'request', content: {} });

      // Advance the clock by 5ms across the flush window.
      const flushPromise = recorder.flush();
      clock = 1_005;
      await flushPromise;

      const metrics = recorder.getSelfMetrics();
      expect(metrics.flushes).toBe(1);
      expect(metrics.flushedEntries).toBe(2);
      expect(metrics.lastFlushMs).toBe(5);
      expect(metrics.maxFlushMs).toBe(5);
      expect(metrics.totalFlushMs).toBe(5);
    });

    it('does not count an empty flush as a flush', async () => {
      const { recorder } = makeRecorder();
      await recorder.flush();
      const metrics = recorder.getSelfMetrics();
      expect(metrics.flushes).toBe(0);
      expect(metrics.flushedEntries).toBe(0);
      expect(metrics.lastFlushMs).toBeNull();
      expect(metrics.maxFlushMs).toBeNull();
      expect(metrics.totalFlushMs).toBe(0);
    });

    it('tracks max flush duration across multiple flushes', async () => {
      let clock = 0;
      const { recorder } = makeRecorder({ now: () => clock });

      recorder.record({ type: 'request', content: {} });
      let flushPromise = recorder.flush();
      clock = 3;
      await flushPromise;

      clock = 100;
      recorder.record({ type: 'request', content: {} });
      flushPromise = recorder.flush();
      clock = 110;
      await flushPromise;

      const metrics = recorder.getSelfMetrics();
      expect(metrics.flushes).toBe(2);
      expect(metrics.lastFlushMs).toBe(10);
      expect(metrics.maxFlushMs).toBe(10);
      expect(metrics.totalFlushMs).toBe(13);
    });

    it('mirrors the drop buckets', async () => {
      const failingStorage: StorageProvider = {
        store: () => Promise.reject(new Error('disk full')),
        update: () => Promise.resolve(),
        find: () => Promise.resolve(null),
        get: () => Promise.resolve({ data: [], nextCursor: null }),
        batch: () => Promise.resolve([]),
        tags: () => Promise.resolve([]),
        prune: () => Promise.resolve(0),
        clear: () => Promise.resolve(),
      };
      const { recorder } = makeRecorder({ storage: failingStorage, bufferSize: 2 });
      recorder.record({ type: 'request', content: {} });
      recorder.record({ type: 'request', content: {} });
      recorder.record({ type: 'request', content: {} }); // overflow → 1
      await recorder.flush(); // store rejects → storeFailedDropped += 2

      const metrics = recorder.getSelfMetrics();
      expect(metrics.overflowDropped).toBe(1);
      expect(metrics.storeFailedDropped).toBe(2);
      expect(metrics.droppedCount).toBe(3);
    });

    it('benchmarkRecordCost returns a positive mean and does not enqueue', () => {
      const { recorder } = makeRecorder();
      const meanNanos = recorder.benchmarkRecordCost(100);
      expect(meanNanos).toBeGreaterThan(0);
      // The benchmark must not pollute the live buffer.
      expect(recorder.getSelfMetrics().recorded).toBe(0);
      expect(recorder.getSelfMetrics().bufferUsed).toBe(0);
    });

    it('benchmarkRecordCost returns 0 for non-positive iterations', () => {
      const { recorder } = makeRecorder();
      expect(recorder.benchmarkRecordCost(0)).toBe(0);
      expect(recorder.benchmarkRecordCost(-5)).toBe(0);
    });

    it('counts entries whose content was truncated by a redaction bound', async () => {
      const { recorder } = makeRecorder();
      // A normal entry: nothing truncated.
      recorder.record({ type: 'request', content: { ok: 1 } });
      expect(recorder.getSelfMetrics().truncatedCount).toBe(0);

      // A fat entry whose string field blows past the default maxStringLength.
      recorder.record({ type: 'request', content: { blob: 'x'.repeat(20_000) } });
      expect(recorder.getSelfMetrics().truncatedCount).toBe(1);

      // A second fat entry increments again.
      recorder.record({ type: 'request', content: { blob: 'y'.repeat(20_000) } });
      expect(recorder.getSelfMetrics().truncatedCount).toBe(2);

      await recorder.flush();
      // Cumulative — not reset by flush.
      expect(recorder.getSelfMetrics().truncatedCount).toBe(2);
    });
  });

  // ── Ring-buffer slot hygiene (incident fix) ────────────────────────────────

  describe('drain slot hygiene', () => {
    it('nulls drained slots so fat entries do not linger in the ring after a flush', async () => {
      const { recorder } = makeRecorder({ bufferSize: 4 });
      recorder.record({ type: 'request', content: { n: 1 } });
      recorder.record({ type: 'request', content: { n: 2 } });
      recorder.record({ type: 'request', content: { n: 3 } });
      // Before the flush, three slots hold entries.
      expect(recorder.retainedSlotCount).toBe(3);

      await recorder.flush();

      // After the flush the ring retains nothing — no stale references linger.
      expect(recorder.retainedSlotCount).toBe(0);
      expect(recorder.getSelfMetrics().bufferUsed).toBe(0);
    });

    it('keeps retainedSlotCount equal to live entries across interleaved record/flush', async () => {
      const { recorder } = makeRecorder({ bufferSize: 4 });
      recorder.record({ type: 'request', content: { n: 1 } });
      recorder.record({ type: 'request', content: { n: 2 } });
      await recorder.flush();
      // New records after a flush reuse the (now-nulled) slots cleanly.
      recorder.record({ type: 'request', content: { n: 3 } });
      expect(recorder.retainedSlotCount).toBe(1);
      expect(recorder.getSelfMetrics().bufferUsed).toBe(1);
    });
  });

  // ── Trace context enrichment ──────────────────────────────────────────────

  describe('trace context enrichment', () => {
    it('stamps traceId/spanId from the provider when current() returns a context', async () => {
      const traceId = 'a'.repeat(32);
      const spanId = 'b'.repeat(16);
      const { recorder, storage } = makeRecorder({
        traceContext: { current: () => ({ traceId, spanId }) },
      });
      recorder.record({ type: 'request', content: {} });
      await recorder.flush();
      const entry = (await storage.get({})).data[0]!;
      expect(entry.traceId).toBe(traceId);
      expect(entry.spanId).toBe(spanId);
    });

    it('stamps null/null when no provider is configured', async () => {
      const { recorder, storage } = makeRecorder();
      recorder.record({ type: 'request', content: {} });
      await recorder.flush();
      const entry = (await storage.get({})).data[0]!;
      expect(entry.traceId).toBeNull();
      expect(entry.spanId).toBeNull();
    });

    it('stamps null/null when current() returns null', async () => {
      const { recorder, storage } = makeRecorder({
        traceContext: { current: () => null },
      });
      recorder.record({ type: 'request', content: {} });
      await recorder.flush();
      const entry = (await storage.get({})).data[0]!;
      expect(entry.traceId).toBeNull();
      expect(entry.spanId).toBeNull();
    });

    it('records the entry with null ids when current() throws (defensive read)', async () => {
      const { recorder, storage } = makeRecorder({
        traceContext: {
          current: () => {
            throw new Error('provider exploded');
          },
        },
      });
      recorder.record({ type: 'request', content: {} });
      await recorder.flush();
      const stored = (await storage.get({})).data;
      // The enrich-level try/catch keeps the entry instead of dropping it.
      expect(stored).toHaveLength(1);
      expect(stored[0]!.traceId).toBeNull();
      expect(stored[0]!.spanId).toBeNull();
    });
  });

  // ── Explicit RecordInput.traceId (span integrations) ──────────────────────

  describe('explicit RecordInput.traceId', () => {
    it('lands on the entry when no ambient trace context is configured', async () => {
      const { recorder, storage } = makeRecorder();
      recorder.record({ type: 'diagnostic', content: {}, traceId: 'explicit-trace-1' });
      await recorder.flush();
      const entry = (await storage.get({})).data[0]!;
      expect(entry.traceId).toBe('explicit-trace-1');
    });

    it('wins over the ambient OTel traceContext (explicit beats OTel)', async () => {
      const otelTraceId = 'a'.repeat(32);
      const { recorder, storage } = makeRecorder({
        traceContext: { current: () => ({ traceId: otelTraceId, spanId: 'b'.repeat(16) }) },
      });
      recorder.record({ type: 'diagnostic', content: {}, traceId: 'explicit-trace-2' });
      await recorder.flush();
      const entry = (await storage.get({})).data[0]!;
      expect(entry.traceId).toBe('explicit-trace-2');
    });

    it('wins over the contextAccessor fallback traceId', async () => {
      const { recorder, storage } = makeRecorder({
        contextAccessor: {
          traceId: () => 'ctx-trace-should-be-ignored',
          tenantId: () => undefined,
          userRef: () => undefined,
          get: () => undefined,
        },
      });
      recorder.record({ type: 'diagnostic', content: {}, traceId: 'explicit-trace-3' });
      await recorder.flush();
      const entry = (await storage.get({})).data[0]!;
      expect(entry.traceId).toBe('explicit-trace-3');
    });

    it('leaves ambient behaviour unchanged when traceId is absent from the input', async () => {
      const otelTraceId = 'c'.repeat(32);
      const { recorder, storage } = makeRecorder({
        traceContext: { current: () => ({ traceId: otelTraceId, spanId: 'd'.repeat(16) }) },
      });
      recorder.record({ type: 'request', content: {} });
      await recorder.flush();
      const entry = (await storage.get({})).data[0]!;
      expect(entry.traceId).toBe(otelTraceId);
    });
  });

  // ── nestjs-context enrichment (soft-detected, secondary to OTel) ───────────

  describe('nestjs-context enrichment', () => {
    /** A structural ContextAccessor double (no nestjs-context import). */
    function fakeAccessor(over: {
      traceId?: string | undefined;
      tenantId?: string | undefined;
      userRef?: { type: string; id: string | number } | undefined;
    }) {
      return {
        traceId: () => over.traceId,
        tenantId: () => over.tenantId,
        userRef: () => over.userRef,
        get: () => undefined,
      };
    }

    it('falls back to the context traceId + adds user/tenant tags when no OTel id', async () => {
      const ctxTraceId = 'ctx-trace-123';
      const { recorder, storage } = makeRecorder({
        contextAccessor: fakeAccessor({
          traceId: ctxTraceId,
          tenantId: 'acme',
          userRef: { type: 'User', id: 42 },
        }),
      });
      recorder.record({ type: 'request', content: {} });
      await recorder.flush();
      const entry = (await storage.get({})).data[0]!;
      expect(entry.traceId).toBe(ctxTraceId);
      expect(entry.tags).toContain('user:User#42');
      expect(entry.tags).toContain('tenant:acme');
    });

    it('does NOT clobber an existing OTel traceId (OTel precedence)', async () => {
      const otelTraceId = 'a'.repeat(32);
      const spanId = 'b'.repeat(16);
      const { recorder, storage } = makeRecorder({
        traceContext: { current: () => ({ traceId: otelTraceId, spanId }) },
        contextAccessor: fakeAccessor({
          traceId: 'ctx-trace-should-be-ignored',
          tenantId: 'acme',
          userRef: { type: 'User', id: 7 },
        }),
      });
      recorder.record({ type: 'request', content: {} });
      await recorder.flush();
      const entry = (await storage.get({})).data[0]!;
      // OTel wins for traceId; context only contributes user/tenant tags here.
      expect(entry.traceId).toBe(otelTraceId);
      expect(entry.spanId).toBe(spanId);
      expect(entry.tags).toContain('user:User#7');
      expect(entry.tags).toContain('tenant:acme');
    });

    it('adds no tags and leaves traceId null when the accessor yields nothing', async () => {
      const { recorder, storage } = makeRecorder({
        contextAccessor: fakeAccessor({
          traceId: undefined,
          tenantId: undefined,
          userRef: undefined,
        }),
      });
      recorder.record({ type: 'request', content: {} });
      await recorder.flush();
      const entry = (await storage.get({})).data[0]!;
      expect(entry.traceId).toBeNull();
      expect(entry.tags.some((t) => t.startsWith('user:'))).toBe(false);
      expect(entry.tags.some((t) => t.startsWith('tenant:'))).toBe(false);
    });

    it('degrades silently when accessor methods throw (never breaks record)', async () => {
      const { recorder, storage } = makeRecorder({
        contextAccessor: {
          traceId: () => {
            throw new Error('boom');
          },
          tenantId: () => {
            throw new Error('boom');
          },
          userRef: () => {
            throw new Error('boom');
          },
          get: () => undefined,
        },
      });
      recorder.record({ type: 'request', content: {} });
      await recorder.flush();
      const stored = (await storage.get({})).data;
      expect(stored).toHaveLength(1);
      expect(stored[0]!.traceId).toBeNull();
      expect(stored[0]!.tags.some((t) => t.startsWith('user:'))).toBe(false);
    });
  });

  // ── tenancy (organizations as tenants) ───────────────────────────────────────

  describe('tenancy', () => {
    type Filter =
      | { mode: 'system' | 'all' | 'tenantless' }
      | { mode: 'tenant'; tenant: { id: string; kind: string; source: string } };

    function tenancyAccessor(enabled: boolean, filter: Filter, tenantId?: string) {
      const seenKinds: (string[] | undefined)[] = [];
      return {
        seenKinds,
        accessor: {
          traceId: () => undefined,
          tenantId: () => tenantId,
          userRef: () => undefined,
          get: () => undefined,
          tenancy: () => ({ enabled }),
          tenantFilter: (options?: { kinds?: string[] }) => {
            seenKinds.push(options?.kinds);
            return filter;
          },
        },
      };
    }

    async function tagsOf(options: Parameters<typeof makeRecorder>[0]): Promise<string[]> {
      const { recorder, storage } = makeRecorder(options);
      recorder.record({ type: 'request', content: {} });
      await recorder.flush();
      return (await storage.get({})).data[0]!.tags;
    }

    const org = { mode: 'tenant', tenant: { id: 'org_1', kind: 'organization', source: 'app' } };

    it('on: tags the context tenant from the tenant filter', async () => {
      const { accessor } = tenancyAccessor(true, org as Filter, 'legacy');
      expect(await tagsOf({ contextAccessor: accessor })).toEqual(['tenant:org_1']);
    });

    it('on: `tenant:*` inside allTenants, no tag without a tenant', async () => {
      expect(
        await tagsOf({ contextAccessor: tenancyAccessor(true, { mode: 'all' }).accessor }),
      ).toEqual(['tenant:*']);
      expect(
        await tagsOf({
          contextAccessor: tenancyAccessor(true, { mode: 'tenantless' }, 'stale').accessor,
        }),
      ).toEqual([]);
    });

    it('on: `tag` renames the prefix and `kinds` reaches the filter', async () => {
      const { accessor, seenKinds } = tenancyAccessor(true, org as Filter);
      expect(
        await tagsOf({
          contextAccessor: accessor,
          tenancy: { kinds: ['organization'], tag: 'org' },
        }),
      ).toEqual(['org:org_1']);
      expect(seenKinds[0]).toEqual(['organization']);
    });

    it('on: one tag per level of the chain, root first (context >= 2.1)', async () => {
      const unit = { id: 'unit_3', kind: 'unit', source: 'app' };
      const clinic = { id: 'clinic_1', kind: 'clinic', source: 'app' };
      const chained = {
        mode: 'tenant',
        tenant: { ...unit, chain: [clinic, unit] },
        chain: [clinic, unit],
      };
      const { accessor } = tenancyAccessor(true, chained as unknown as Filter);
      expect(await tagsOf({ contextAccessor: accessor })).toEqual([
        'tenant:clinic_1',
        'tenant:unit_3',
      ]);
    });

    it('on: never asks the context for a required tenant when recording', async () => {
      const seen: unknown[] = [];
      const accessor = {
        ...tenancyAccessor(true, { mode: 'tenantless' }).accessor,
        tenancy: () => ({ enabled: true, required: true }),
        tenantFilter: (options?: { required?: boolean }) => {
          seen.push(options?.required);
          if (options?.required !== false) throw new Error('E_TENANT_REQUIRED');
          return { mode: 'tenantless' as const };
        },
      };
      expect(await tagsOf({ contextAccessor: accessor, tenancy: { required: true } })).toEqual([]);
      expect(seen).toEqual([false]);
    });

    it('off (context or `tenancy: false`): the plain tenantId tag, as before', async () => {
      const off = tenancyAccessor(false, org as Filter, 'acme').accessor;
      expect(await tagsOf({ contextAccessor: off })).toEqual(['tenant:acme']);
      const on = tenancyAccessor(true, org as Filter, 'acme').accessor;
      expect(await tagsOf({ contextAccessor: on, tenancy: false })).toEqual(['tenant:acme']);
    });
  });

  // ── onRecorded hook ────────────────────────────────────────────────────────

  describe('onRecorded hook', () => {
    it('fires for every record() with the raw input, before sampling', () => {
      const seen: RecordInput[] = [];
      const { recorder } = makeRecorder({
        sampling: { query: 0 }, // sample OUT every query
        onRecorded: (input) => seen.push(input),
      });
      recorder.record({ type: 'query', content: { sql: 'select 1', bindings: [], took: 1 } });
      // Sampling dropped it from storage, but the metrics tap still saw it.
      expect(seen).toHaveLength(1);
      expect(seen[0]!.type).toBe('query');
    });

    it('fires even while paused (so counts stay complete under overload)', () => {
      const seen: RecordInput[] = [];
      const { recorder } = makeRecorder({ onRecorded: (input) => seen.push(input) });
      recorder.pause();
      recorder.record({ type: 'request', content: { method: 'GET', statusCode: 200 } });
      expect(seen).toHaveLength(1);
      expect(recorder.overflowDropped).toBe(1); // still dropped from storage
    });

    it('swallows a throwing hook without counting a drop or breaking record()', () => {
      const { recorder } = makeRecorder({
        onRecorded: () => {
          throw new Error('hook boom');
        },
      });
      expect(() => recorder.record({ type: 'log', content: { message: 'x' } })).not.toThrow();
      expect(recorder.droppedCount).toBe(0); // hook error is isolated, not a record-error
    });
  });

  describe('onSampled hook', () => {
    it('reports whether sampling kept each entry, and nothing while paused', () => {
      const seen: Array<[string, boolean]> = [];
      const { recorder } = makeRecorder({
        sampling: { query: 0 },
        onSampled: (input, kept) => seen.push([input.type, kept]),
      });
      recorder.record({ type: 'query', content: { sql: 'select 1', bindings: [], took: 1 } });
      recorder.record({ type: 'redis', content: { command: 'GET', args: [], durationMs: 1 } });
      recorder.pause();
      recorder.record({ type: 'query', content: { sql: 'select 2', bindings: [], took: 1 } });
      expect(seen).toEqual([
        ['query', false],
        ['redis', true],
      ]);
    });

    it('swallows a throwing hook', () => {
      const { recorder } = makeRecorder({
        onSampled: () => {
          throw new Error('hook boom');
        },
      });
      expect(() => recorder.record({ type: 'log', content: { message: 'x' } })).not.toThrow();
      expect(recorder.droppedCount).toBe(0);
    });
  });
});

describe('Recorder.close', () => {
  it('stores what was recorded while a flush was running', async () => {
    const deferred = makeDeferredStorage();
    const { recorder } = makeRecorder({ storage: deferred.storage });
    recorder.record({ type: 'query', content: { n: 1 } });
    void recorder.flush();
    recorder.record({ type: 'query', content: { n: 2 } });

    const closed = recorder.close();
    deferred.resolve();
    await vi.waitFor(() => expect(deferred.storeCallCount()).toBe(2));
    deferred.resolve();

    expect(await closed).toBe(0);
    expect(recorder.getSelfMetrics()).toMatchObject({ flushedEntries: 2, bufferUsed: 0 });
  });

  it('counts and reports entries the store refuses', async () => {
    const onDrop = vi.fn();
    const { recorder, storage } = makeRecorder({ onDrop });
    vi.spyOn(storage, 'store').mockRejectedValue(new Error('down'));
    recorder.record({ type: 'query', content: {} });
    recorder.record({ type: 'query', content: {} });
    expect(await recorder.close()).toBe(2);
    expect(recorder.storeFailedDropped).toBe(2);
    expect(onDrop).toHaveBeenCalledWith(2, 'store-failed');
  });

  it('gives up on a source that never stops recording, counting what is left', async () => {
    const { recorder, storage } = makeRecorder();
    const store = storage.store.bind(storage);
    vi.spyOn(storage, 'store').mockImplementation(async (entries) => {
      recorder.record({ type: 'query', content: {} });
      await store(entries);
    });
    recorder.record({ type: 'query', content: {} });
    expect(await recorder.close()).toBe(1);
    expect(recorder.getSelfMetrics().bufferUsed).toBe(0);
  });
});

describe('secrets never reach the store', () => {
  const SECRET = 'hunter2-do-not-store';

  async function storedJson(
    inputs: RecordInput[],
    over: Partial<ConstructorParameters<typeof Recorder>[0]> = {},
  ): Promise<string> {
    const batches: string[] = [];
    const { recorder, storage } = makeRecorder(over);
    vi.spyOn(storage, 'store').mockImplementation(async (entries) => {
      batches.push(JSON.stringify(entries));
    });
    for (const input of inputs) recorder.record(input);
    await recorder.close();
    return batches.join('\n');
  }

  it('nested in objects and arrays, whatever the case of the key', async () => {
    const json = await storedJson([
      {
        type: 'request',
        content: {
          headers: { Authorization: SECRET, COOKIE: SECRET, 'x-api-key': SECRET },
          payload: { users: [{ profile: { Password: SECRET, name: 'Ada' } }], token: [SECRET] },
          user: { refresh_token: { value: SECRET } },
        },
      },
    ]);
    expect(json).toContain('Ada');
    expect(json).toContain('[REDACTED]');
    expect(json).not.toContain(SECRET);
  });

  it('when a bound clips the content before, at or after the secret', async () => {
    const wide = Object.fromEntries(
      Array.from({ length: 400 }, (_, i) => [`k${i}`, 'x'.repeat(60)]),
    );
    const deep = { a: { b: { c: { d: { e: { f: { g: { password: SECRET } } } } } } } };
    const json = await storedJson(
      [
        { type: 'request', content: { password: SECRET, ...wide } },
        { type: 'request', content: { ...wide, password: SECRET } },
        {
          type: 'request',
          content: { list: Array.from({ length: 300 }, () => ({ token: SECRET })) },
        },
        { type: 'request', content: deep },
        { type: 'request', content: { password: SECRET.repeat(1_000) } },
        { type: 'exception', content: { stack: 'x'.repeat(30_000), secret: SECRET } },
      ],
      { redact: { perType: { exception: { maxContentBytes: 65_536 } } } },
    );
    expect(json).toContain('[Truncated: size]');
    expect(json).not.toContain(SECRET);
  });

  it('on every entry of every chunk, with configured keys and paths and per-type bounds', async () => {
    const inputs = Array.from(
      { length: 90 },
      (_, index): RecordInput => ({
        type: index % 2 === 0 ? 'exception' : 'query',
        content: { index, body: { ssn: SECRET }, PIN: SECRET, nested: [{ pin: SECRET }] },
      }),
    );
    const json = await storedJson(inputs, {
      flushBatchSize: 7,
      redact: { keys: ['pin'], paths: ['body.ssn'], perType: { exception: { maxDepth: 12 } } },
    });
    expect(json.split('\n').length).toBe(13);
    expect(json).toContain('"index":89');
    expect(json).not.toContain(SECRET);
  });

  it('nor a retried batch', async () => {
    const seen: string[] = [];
    const { recorder, storage } = makeRecorder();
    vi.spyOn(storage, 'store')
      .mockImplementationOnce(async (entries) => {
        seen.push(JSON.stringify(entries));
        throw new Error('down');
      })
      .mockImplementation(async (entries) => {
        seen.push(JSON.stringify(entries));
      });
    recorder.record({ type: 'request', content: { body: { client_secret: SECRET } } });
    await recorder.flush();
    expect(seen).toHaveLength(2);
    expect(seen.join()).not.toContain(SECRET);
  });
});
