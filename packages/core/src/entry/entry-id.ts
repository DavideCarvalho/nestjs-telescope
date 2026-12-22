// packages/core/src/entry/entry-id.ts
//
// UUIDv7 for entry and batch ids, one per captured entry on the host's request path. Same layout and
// ordering as `uuid`'s `v7()` (a 32-bit sequence seeded at random each millisecond and incremented
// within it, so ids sort in the order they were made), but the random bytes are drawn from the
// system a pool at a time: one syscall per id was the most expensive step of recording an entry.
import { randomFillSync } from 'node:crypto';

/** Random bytes one id uses: 4 seed the sequence, 6 fill its tail. */
const BYTES_PER_ID = 10;
const pool = new Uint8Array(BYTES_PER_ID * 512);
let offset = pool.length;

const HEX = Array.from({ length: 256 }, (_, byte) => byte.toString(16).padStart(2, '0'));
const hex = (byte: number): string => HEX[byte & 0xff] as string;

let lastMs = Number.NEGATIVE_INFINITY;
let sequence = 0;

/** The next id. `now` is a seam for tests. */
export function entryId(now: number = Date.now()): string {
  if (offset === pool.length) {
    randomFillSync(pool);
    offset = 0;
  }
  const at = offset;
  offset += BYTES_PER_ID;
  const random = (index: number): number => pool[at + index] as number;
  if (now > lastMs) {
    lastMs = now;
    // The top bit starts at 0, so a millisecond's ids cannot run out of sequence.
    sequence = ((random(0) & 0x7f) << 24) | (random(1) << 16) | (random(2) << 8) | random(3);
  } else {
    sequence = (sequence + 1) | 0;
    if (sequence === 0) lastMs += 1;
  }
  // 48 bits of time: more than a bitwise operator holds, so the high 16 are split off first.
  const high = Math.floor(lastMs / 0x1_0000_0000);
  const low = lastMs >>> 0;
  return `${hex(high >>> 8)}${hex(high)}${hex(low >>> 24)}${hex(low >>> 16)}-${hex(low >>> 8)}${hex(low)}-${hex(0x70 | (sequence >>> 28))}${hex(sequence >>> 20)}-${hex(0x80 | ((sequence >>> 14) & 0x3f))}${hex(sequence >>> 6)}-${hex(((sequence << 2) & 0xfc) | (random(4) & 0x03))}${hex(random(5))}${hex(random(6))}${hex(random(7))}${hex(random(8))}${hex(random(9))}`;
}
