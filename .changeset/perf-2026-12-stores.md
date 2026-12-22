---
'@dudousxd/nestjs-telescope-redis': patch
'@dudousxd/nestjs-telescope-drizzle': patch
'@dudousxd/nestjs-telescope-mikro-orm': patch
'@dudousxd/nestjs-telescope-clickhouse': patch
---

Cheaper writes, pages and prunes on a large store.

- Redis: a flush and a prune batch send one command per key instead of several per entry. Listing a batch reads its own index, and a list filtered on something its index does not cover matches on the content-less copies in larger pages. With `prune.perType` or `archive`, retention goes one type at a time, so a large backlog of a type kept longer can no longer keep it from reaching the entries that are due.
- Drizzle, MikroORM and ClickHouse: a page further down the list starts at its cursor instead of walking every newer entry.
- With `prune.perType` or `archive`, the types sharing the global window take turns in prune batches, so one type with a long backlog does not hold up the others (Redis, Drizzle, MikroORM).
