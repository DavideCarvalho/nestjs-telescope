import { validate, version } from 'uuid';
import { describe, expect, it } from 'vitest';
import { entryId } from './entry-id.js';

describe('entryId', () => {
  it('makes unique version 7 UUIDs that sort in the order they were made', () => {
    const ids = Array.from({ length: 20_000 }, () => entryId());
    expect(ids.every((id) => validate(id) && version(id) === 7)).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort()).toEqual(ids);
  });

  it('carries the time in its first 48 bits, and never goes back when the clock does', () => {
    const at = Date.now() + 60_000;
    const first = entryId(at);
    expect(Number.parseInt(first.replaceAll('-', '').slice(0, 12), 16)).toBe(at);
    expect(entryId(at - 30_000) > first).toBe(true);
    expect(entryId(at + 1) > first).toBe(true);
  });
});
