---
'@dudousxd/nestjs-telescope': patch
---

Telescope costs the app less, and shutdown keeps what was recorded.

- `enabled: false` leaves requests alone: no request middleware, no batch, no exception interceptor and no global record sinks. With `forRootAsync` or `telescopeRequestCapture()`, which learn `enabled` after the routes are built, the middleware returns at once.
- Entry and batch ids are still UUIDv7, with their random bytes drawn in blocks instead of one system call per id. `uuid` is no longer a dependency.
- The family hash and the text rules of `ignoreQueries` are computed once per SQL text (bounded), not once per execution.
- Shutdown stores entries recorded while a flush was running, which were lost before, and waits for a pending retry. Entries the store refuses are counted in `droppedCount` and logged. A tenant's remote store likewise holds the process until its entries are sent, or counted as dropped, within `shutdownTimeoutMs`.
- A batch for the control plane is serialized once, not once to measure it and again for each send.
- SQLite: listing one family reads a page instead of sorting the whole family (`ix_te_family_created` replaces `ix_te_family` when the database is opened), and a prune batch no longer walks the entries of types kept longer.
