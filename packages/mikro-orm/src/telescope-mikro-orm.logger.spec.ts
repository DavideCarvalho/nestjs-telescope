// packages/mikro-orm/src/telescope-mikro-orm.logger.spec.ts

import type { RecordInput } from '@dudousxd/nestjs-telescope';
import { setTelescopeRecordSink } from '@dudousxd/nestjs-telescope';
import type { LoggerOptions } from '@mikro-orm/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { telescopeMikroOrmLogger } from './telescope-mikro-orm.logger.js';

describe('telescopeMikroOrmLogger', () => {
  afterEach(() => {
    setTelescopeRecordSink(null);
  });

  it('records a query entry with sql, bindings, duration, familyHash, and slow tag', () => {
    const records: RecordInput[] = [];
    const record = (input: RecordInput) => records.push(input);
    // telescopeMikroOrmLogger returns a loggerFactory; construct one with a no-op writer.
    const logger = telescopeMikroOrmLogger(record, { slowMs: 100 })({ writer: () => undefined });

    // Drive the query-log hook with a structured context (shape per installed MikroORM v7.1.3).
    // DefaultLogger.logQuery takes { query: string } & LogContext where LogContext has
    // params?: readonly unknown[], took?: number, level?: 'info' | 'warning' | 'error'
    logger.logQuery({
      query: 'select * from author where id = ?',
      params: [42],
      took: 150,
      level: 'info',
    } as never);

    expect(records).toHaveLength(1);
    const entry = records[0]!;
    expect(entry.type).toBe('query');
    expect((entry.content as { sql: string }).sql).toContain('author');
    expect((entry.content as { bindings: unknown[] }).bindings).toEqual([42]);
    expect(entry.durationMs).toBe(150);
    expect(entry.familyHash).toBeTruthy();
    expect(entry.tags).toContain('slow'); // 150 >= 100
  });

  it('anchors the entry at the query start, not when it was logged', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(10_000);
      const records: RecordInput[] = [];
      const logger = telescopeMikroOrmLogger((input) => records.push(input))({
        writer: () => undefined,
      });
      logger.logQuery({ query: 'select 1', params: [], took: 40, level: 'info' } as never);
      expect(records[0]?.startedAt?.getTime()).toBe(9_960);
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not tag fast queries as slow', () => {
    const records: RecordInput[] = [];
    const logger = telescopeMikroOrmLogger((i) => records.push(i), { slowMs: 100 })({
      writer: () => undefined,
    });
    logger.logQuery({ query: 'select 1', params: [], took: 5, level: 'info' } as never);
    expect(records[0]?.tags ?? []).not.toContain('slow');
  });

  it('tees to the MikroORM writer by default when the query namespace is enabled', () => {
    const records: RecordInput[] = [];
    const writes: string[] = [];
    const logger = telescopeMikroOrmLogger((i) => records.push(i))({
      debugMode: ['query'],
      writer: (msg: string) => writes.push(msg),
    } as never);
    logger.logQuery({ query: 'select 1', params: [], took: 5, level: 'info' } as never);
    expect(records).toHaveLength(1); // recorded
    expect(writes.length).toBeGreaterThan(0); // and echoed to console writer
  });

  it('silent suppresses the MikroORM writer while still recording', () => {
    const records: RecordInput[] = [];
    const writes: string[] = [];
    const logger = telescopeMikroOrmLogger((i) => records.push(i), { silent: true })({
      debugMode: ['query'],
      writer: (msg: string) => writes.push(msg),
    } as never);
    logger.logQuery({ query: 'select 1', params: [], took: 5, level: 'info' } as never);
    expect(records).toHaveLength(1); // still captured for Telescope
    expect(writes).toHaveLength(0); // console output suppressed
  });

  it('with an omitted record fn and a bound global sink, records via telescopeRecord', () => {
    const records: RecordInput[] = [];
    setTelescopeRecordSink((input) => records.push(input));
    const logger = telescopeMikroOrmLogger()({ writer: () => undefined } as never);
    logger.logQuery({ query: 'select 1', params: [], took: 5, level: 'info' } as never);
    expect(records).toHaveLength(1);
    expect(records[0]?.type).toBe('query');
  });

  it('with an omitted record fn and no bound global sink, is a silent no-op', () => {
    const logger = telescopeMikroOrmLogger()({ writer: () => undefined } as never);
    expect(() =>
      logger.logQuery({ query: 'select 1', params: [], took: 5, level: 'info' } as never),
    ).not.toThrow();
  });

  it('an explicit record fn still wins even when a global sink is bound', () => {
    const explicitRecords: RecordInput[] = [];
    const globalRecords: RecordInput[] = [];
    setTelescopeRecordSink((input) => globalRecords.push(input));
    const logger = telescopeMikroOrmLogger((input) => explicitRecords.push(input))({
      writer: () => undefined,
    } as never);
    logger.logQuery({ query: 'select 1', params: [], took: 5, level: 'info' } as never);
    expect(explicitRecords).toHaveLength(1);
    expect(globalRecords).toHaveLength(0);
  });
});

describe('telescopeMikroOrmLogger options-first overload', () => {
  it('treats a non-function first argument as the options bag', () => {
    const captured: RecordInput[] = [];
    setTelescopeRecordSink((input) => captured.push(input));
    try {
      const factory = telescopeMikroOrmLogger({ slowMs: 0, silent: true });
      const logger = factory({ writer: () => {} } as unknown as LoggerOptions);
      logger.logQuery({ query: 'select 1', took: 5 } as never);
      expect(captured).toHaveLength(1);
      expect(captured[0]?.type).toBe('query');
    } finally {
      setTelescopeRecordSink(null);
    }
  });
});
