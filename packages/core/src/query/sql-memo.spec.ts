import { describe, expect, it, vi } from 'vitest';
import { memoizeBySql } from './sql-memo.js';

describe('memoizeBySql', () => {
  it('computes once per statement, false results included', () => {
    const compute = vi.fn((sql: string) => sql.includes('noise'));
    const memo = memoizeBySql(compute);
    expect([memo('select 1'), memo('select 1'), memo('noise'), memo('noise')]).toEqual([
      false,
      false,
      true,
      true,
    ]);
    expect(compute).toHaveBeenCalledTimes(2);
  });

  it('stays correct past its bounds: many statements, and very long ones', () => {
    const memo = memoizeBySql((sql) => `h:${sql.length}`);
    for (let index = 0; index < 5_000; index++) {
      const sql = `select ${index}`;
      expect(memo(sql)).toBe(`h:${sql.length}`);
    }
    const long = 'x'.repeat(10_000);
    expect(memo(long)).toBe('h:10000');
    expect(memo(long)).toBe('h:10000');
  });
});
