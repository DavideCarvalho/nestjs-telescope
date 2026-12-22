# @dudousxd/nestjs-telescope-drizzle

## 1.0.1

### Patch Changes

- [#232](https://github.com/DavideCarvalho/nestjs-telescope/pull/232) [`ad17686`](https://github.com/DavideCarvalho/nestjs-telescope/commit/ad1768649c2040547eb037143da95467728389ac) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Cheaper writes, pages and prunes on a large store.
  
  - Redis: a flush and a prune batch send one command per key instead of several per entry. Listing a batch reads its own index, and a list filtered on something its index does not cover matches on the content-less copies in larger pages. With `prune.perType` or `archive`, retention goes one type at a time, so a large backlog of a type kept longer can no longer keep it from reaching the entries that are due.
  - Drizzle, MikroORM and ClickHouse: a page further down the list starts at its cursor instead of walking every newer entry.
  - With `prune.perType` or `archive`, the types sharing the global window take turns in prune batches, so one type with a long backlog does not hold up the others (Redis, Drizzle, MikroORM).

## 1.0.0

### Major Changes

- [#220](https://github.com/DavideCarvalho/nestjs-telescope/pull/220) [`b90acd9`](https://github.com/DavideCarvalho/nestjs-telescope/commit/b90acd93e9ed27ab4825eb62cba6c50d3f7696dd) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Refresh dependencies to their latest versions and promote every package still at 0.x to 1.0.0.

## 0.1.0

### Minor Changes

- [#217](https://github.com/DavideCarvalho/nestjs-telescope/pull/217) [`3e4e232`](https://github.com/DavideCarvalho/nestjs-telescope/commit/3e4e2323186745e3418dea5f9e79e38a68b9de9d) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - New package: Drizzle ORM storage and query capture on PostgreSQL. `DrizzleStorageProvider` keeps entries, rollups and the prune lease in your own database through `drizzle-orm/node-postgres`, borrowing your pool through a Drizzle instance of its own (so Telescope's writes are never captured as queries), or opening a dedicated pool with your connection settings. It creates its tables at boot behind a fingerprint gate, or leaves them to drizzle-kit from the exported `pgTable` definitions, and implements the whole storage SPI: bounded batched pruning, leases, rollups merged in the database, SQL aggregation for Pulse and the timeseries, a `schema` option and the opt-in Overview indexes. `telescopeDrizzleLogger` records every query as a `query` entry correlated to its request or job.
