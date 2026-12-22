# @dudousxd/nestjs-telescope-clickhouse

## 2.2.2

### Patch Changes

- [#232](https://github.com/DavideCarvalho/nestjs-telescope/pull/232) [`ad17686`](https://github.com/DavideCarvalho/nestjs-telescope/commit/ad1768649c2040547eb037143da95467728389ac) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Cheaper writes, pages and prunes on a large store.
  
  - Redis: a flush and a prune batch send one command per key instead of several per entry. Listing a batch reads its own index, and a list filtered on something its index does not cover matches on the content-less copies in larger pages. With `prune.perType` or `archive`, retention goes one type at a time, so a large backlog of a type kept longer can no longer keep it from reaching the entries that are due.
  - Drizzle, MikroORM and ClickHouse: a page further down the list starts at its cursor instead of walking every newer entry.
  - With `prune.perType` or `archive`, the types sharing the global window take turns in prune batches, so one type with a long backlog does not hold up the others (Redis, Drizzle, MikroORM).

## 2.2.1

### Patch Changes

- [#220](https://github.com/DavideCarvalho/nestjs-telescope/pull/220) [`b90acd9`](https://github.com/DavideCarvalho/nestjs-telescope/commit/b90acd93e9ed27ab4825eb62cba6c50d3f7696dd) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Refresh dependencies to their latest versions and promote every package still at 0.x to 1.0.0.

## 2.2.0

### Minor Changes

- [#216](https://github.com/DavideCarvalho/nestjs-telescope/pull/216) [`02ff597`](https://github.com/DavideCarvalho/nestjs-telescope/commit/02ff5979f7be4d4568c7e22e48996f94d9c6a745) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - "Slowest jobs" shows durable workflow steps, and its empty state tells the truth.

  - Pulse has a new `slowWork` list (with the `slowJobs` card): the slowest background work of the window by p95, with max, executions and failures, merging queue jobs (`job` entries, by family) and `@dudousxd/nestjs-durable` steps (`durable` entries whose family is `durable:step:<name>`, recorded by `@dudousxd/nestjs-durable-telescope` 0.13.0 and later), each labelled with its source. A failure is an entry tagged `failed`. `slowJobs` is unchanged.
  - The `families` aggregation takes an optional `countTag`, and each row then says how many of its entries carry it (`tagged`), so the failures come from the same `GROUP BY` (and a console view of one app keeps its store aggregation). SQLite, MikroORM (SQLite, PostgreSQL, MySQL), ClickHouse and the federated store implement it; the storage conformance suite checks it.
  - The Overview's "Slowest jobs" card lists both. With nothing to list it says "Not measured" only when neither `durable` nor a `job` watcher is on, and names both ways to turn one on; when durable is reporting it says no workflow step finished in the window, or that step timings need `@dudousxd/nestjs-durable-telescope` 0.13.0 when the window holds durable entries but no timed step.
  - `registerTenantWatchers()` / `getTenantWatchers()`: a control plane can name watchers it runs for its tenants (durable's watcher adds `durable`), and `GET meta` counts them on for every app in view.

## 2.1.0

### Minor Changes

- [#206](https://github.com/DavideCarvalho/nestjs-telescope/pull/206) [`247e2e5`](https://github.com/DavideCarvalho/nestjs-telescope/commit/247e2e5520e1e33dea4eee7ebb7944cdf9ba9633) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Scale: Pulse and the timeseries aggregate in the store, the App picker stops counting tags, and polling queries can be ignored.

  - New optional storage method `aggregate(request)`: a few `GROUP BY`s (counts by type and time bucket, slowest entries, per-family stats with nearest-rank p50/p99, per-batch query families, per-user load). The SQLite, MikroORM (SQLite, MySQL/MariaDB, PostgreSQL) and ClickHouse stores implement it, so Pulse and the timeseries no longer page up to 50 000 entries into Node and are no longer truncated. Stores without it (Redis, in-memory, tiered, third-party), a tenant-scoped console view, or a store whose aggregation throws keep the scan, with the same results.
  - `GET <path>/api/apps` lists the apps from an index fed by the ingest and reconciled every five minutes with the fleet's instance registry (`TelescopeKnownApps`), instead of counting the `app:` tags of the whole table on every request. Only without a registry (`fleet: false`), or while it is empty, does it count the `app:` tags of the newest 50 000 entries, through the new optional `TagQuery.recent` (SQLite and in-memory honour it; MikroORM caps its existing 10 000-row window with it; the tiered store reads the hot tier only). `tags()` without `recent` (the tag browser) is unchanged. A console scoped to organizations still reads them through its view.
  - `ignoreQueries`: drop queries (polling and other noise) before they are recorded, by substring, RegExp or `(sql, content) => boolean`. The N+1 detector keeps working on the queries that are recorded.
  - Testing: the conformance suite checks `aggregate` against the scan; `describeStorageAggregation` runs that part alone.

## 2.0.1

### Patch Changes

- [#196](https://github.com/DavideCarvalho/nestjs-telescope/pull/196) [`afa6a43`](https://github.com/DavideCarvalho/nestjs-telescope/commit/afa6a43a90020308a9e20ff611b81333e3b2c17e) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Accept `@dudousxd/nestjs-telescope` 5: the peer range adds `^5.0.0` (otel's becomes `^4.2.0 || ^5.0.0`, published as written rather than through `workspace:^`). Nothing else changes; the bullmq and sqs READMEs document the live jobs route's new `filter[state]` / `after` / `first` wire.

## 2.0.0

### Major Changes

- [#188](https://github.com/DavideCarvalho/nestjs-telescope/pull/188) [`1242fd8`](https://github.com/DavideCarvalho/nestjs-telescope/commit/1242fd889bcdb43037b08ec781f04de1fa1a7440) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Require Node.js 24 or newer: `engines.node` is now `>=24` (was `>=20`). CI tests on Node 24 and 26. `@dudousxd/nestjs-telescope` depends on `better-sqlite3` 12.11.1 (was 11.10.0, which neither ships a prebuild for nor compiles on Node 26).

  Removed, with no replacement alias (see the docs' Upgrading page):

  - `@dudousxd/nestjs-telescope`: the `alerts.webhookUrl` option. Use `alerts.channels: [webhookChannel(url)]`, which sends the same payload. `alerts.channels` is now required.
  - `@dudousxd/nestjs-telescope-ui`: `BarChartCard`'s `onBarClick` prop (use `onSelect`), and the `chartTheme`, `tooltipContentStyle`, `tooltipLabelStyle`, `tooltipItemStyle` and `axisTickStyle` exports (`ChartContainer` and `ChartTooltipContent` style the charts). `TelescopeMeta`'s `tracesEnabled`, `ai`, `entryTypes`, `dashboards` and `profiling` are now required, as the server always sends them.

## 1.0.1

### Patch Changes

- [#183](https://github.com/DavideCarvalho/nestjs-telescope/pull/183) [`1a1d056`](https://github.com/DavideCarvalho/nestjs-telescope/commit/1a1d0560b680349d4e1ce142a61910ddebcb9ae2) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Works with `@dudousxd/nestjs-telescope` 3: the peer range is now `^2.0.1 || ^3.0.0`. Nothing else changes.

## 1.0.0

### Patch Changes

- Updated dependencies [[`3222eae`](https://github.com/DavideCarvalho/nestjs-telescope/commit/3222eae574429a9807784ba413e8f0e43c3d98d3), [`3222eae`](https://github.com/DavideCarvalho/nestjs-telescope/commit/3222eae574429a9807784ba413e8f0e43c3d98d3), [`3222eae`](https://github.com/DavideCarvalho/nestjs-telescope/commit/3222eae574429a9807784ba413e8f0e43c3d98d3)]:
  - @dudousxd/nestjs-telescope@2.0.0

## 0.1.0

### Minor Changes

- [#165](https://github.com/DavideCarvalho/nestjs-telescope/pull/165) [`6a1ecea`](https://github.com/DavideCarvalho/nestjs-telescope/commit/6a1ecea013ea550167c362b69fcc74f27ec1c749) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Add `@dudousxd/nestjs-telescope-clickhouse`: Telescope storage on ClickHouse, for high volume and long retention

  Entries live in a `ReplacingMergeTree(version, is_deleted)` partitioned by day and ordered by `(type, created_at, id)`, with bloom-filter skip indexes on `id`, `batch_id`, `trace_id`, `family_hash` and `tags`. Retention is the table's TTL, generated per type from a `retention` option and re-applied with `ALTER TABLE … MODIFY TTL` at boot only when it changed, so there is no pruner: the `prune*` methods are no-ops that report 0 and no lease is needed. Inserts use `async_insert` with `wait_for_async_insert`, `update()` writes a new row version read back through `FINAL`, and dashboard timeseries come from a `SummingMergeTree` rollup table. Talks to the HTTP interface via `@clickhouse/client`, self-hosted or ClickHouse Cloud, with its own client or one the host owns. Shared new-exception dedup (`markFamilySeen`) runs on a `KeeperMap` table in strict mode: a new family is claimed by an insert only one replica can win, and an expired one by a version-checked update whose claim token is read back, so exactly one caller per window gets `true`. On a server without Keeper the provider warns once at boot and leaves the method out, and the alert dedups per pod as on any store without it. Passes the shared storage conformance suite against a real server with embedded Keeper.
