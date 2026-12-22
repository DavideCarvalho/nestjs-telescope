# @dudousxd/nestjs-telescope-mikro-orm

## 3.4.2

### Patch Changes

- [#232](https://github.com/DavideCarvalho/nestjs-telescope/pull/232) [`ad17686`](https://github.com/DavideCarvalho/nestjs-telescope/commit/ad1768649c2040547eb037143da95467728389ac) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Cheaper writes, pages and prunes on a large store.
  
  - Redis: a flush and a prune batch send one command per key instead of several per entry. Listing a batch reads its own index, and a list filtered on something its index does not cover matches on the content-less copies in larger pages. With `prune.perType` or `archive`, retention goes one type at a time, so a large backlog of a type kept longer can no longer keep it from reaching the entries that are due.
  - Drizzle, MikroORM and ClickHouse: a page further down the list starts at its cursor instead of walking every newer entry.
  - With `prune.perType` or `archive`, the types sharing the global window take turns in prune batches, so one type with a long backlog does not hold up the others (Redis, Drizzle, MikroORM).

## 3.4.1

### Patch Changes

- [#220](https://github.com/DavideCarvalho/nestjs-telescope/pull/220) [`b90acd9`](https://github.com/DavideCarvalho/nestjs-telescope/commit/b90acd93e9ed27ab4825eb62cba6c50d3f7696dd) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Refresh dependencies to their latest versions and promote every package still at 0.x to 1.0.0.

## 3.4.0

### Minor Changes

- [#216](https://github.com/DavideCarvalho/nestjs-telescope/pull/216) [`02ff597`](https://github.com/DavideCarvalho/nestjs-telescope/commit/02ff5979f7be4d4568c7e22e48996f94d9c6a745) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - "Slowest jobs" shows durable workflow steps, and its empty state tells the truth.

  - Pulse has a new `slowWork` list (with the `slowJobs` card): the slowest background work of the window by p95, with max, executions and failures, merging queue jobs (`job` entries, by family) and `@dudousxd/nestjs-durable` steps (`durable` entries whose family is `durable:step:<name>`, recorded by `@dudousxd/nestjs-durable-telescope` 0.13.0 and later), each labelled with its source. A failure is an entry tagged `failed`. `slowJobs` is unchanged.
  - The `families` aggregation takes an optional `countTag`, and each row then says how many of its entries carry it (`tagged`), so the failures come from the same `GROUP BY` (and a console view of one app keeps its store aggregation). SQLite, MikroORM (SQLite, PostgreSQL, MySQL), ClickHouse and the federated store implement it; the storage conformance suite checks it.
  - The Overview's "Slowest jobs" card lists both. With nothing to list it says "Not measured" only when neither `durable` nor a `job` watcher is on, and names both ways to turn one on; when durable is reporting it says no workflow step finished in the window, or that step timings need `@dudousxd/nestjs-durable-telescope` 0.13.0 when the window holds durable entries but no timed step.
  - `registerTenantWatchers()` / `getTenantWatchers()`: a control plane can name watchers it runs for its tenants (durable's watcher adds `durable`), and `GET meta` counts them on for every app in view.

## 3.3.0

### Minor Changes

- [#212](https://github.com/DavideCarvalho/nestjs-telescope/pull/212) [`0d13784`](https://github.com/DavideCarvalho/nestjs-telescope/commit/0d13784584244a2306710a92fc69536c647ae58a) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - A faster Overview, above all on a control plane.

  - `GET pulse` takes `cards=` (only those cards; the others come back empty and the reads they need are skipped) and `buckets=` (adds `timeseries`, the throughput over the window, from the read that counts it). `PulseService.getHealth(windowMs, { cards, buckets })`. The Overview makes one Pulse read with the cards it shows and its charts' 60 buckets, instead of a Pulse read plus a `GET timeseries` read of the same window.
  - A console view of one app (`?app=` on a control plane) or one organization now runs Pulse and the timeseries as the store's `GROUP BY`s for that tag, instead of scanning at most 50,000 entries of the window. Before, a busy app's 24-hour Overview covered only its newest entries (`truncated`); now it covers the whole window. On a 2.4M-row PostgreSQL table, a 1-hour `?app=` Overview went from about 490 ms to about 30 ms, a 24-hour one from about 2.2 s (truncated) to about 1.1 s (complete).
  - MikroORM: opt-in Overview indexes, `storage.createOverviewIndexes()` / `overviewIndexStatements(dialect)` (PostgreSQL builds them `CONCURRENTLY`, MySQL online), never at boot. The boot schema heal no longer drops indexes the entities do not declare, so they (and any index you added to `telescope_entries`) survive upgrades. On PostgreSQL 14+ the bucketed counts use `date_bin`.

## 3.2.0

### Minor Changes

- [#206](https://github.com/DavideCarvalho/nestjs-telescope/pull/206) [`247e2e5`](https://github.com/DavideCarvalho/nestjs-telescope/commit/247e2e5520e1e33dea4eee7ebb7944cdf9ba9633) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Scale: Pulse and the timeseries aggregate in the store, the App picker stops counting tags, and polling queries can be ignored.

  - New optional storage method `aggregate(request)`: a few `GROUP BY`s (counts by type and time bucket, slowest entries, per-family stats with nearest-rank p50/p99, per-batch query families, per-user load). The SQLite, MikroORM (SQLite, MySQL/MariaDB, PostgreSQL) and ClickHouse stores implement it, so Pulse and the timeseries no longer page up to 50 000 entries into Node and are no longer truncated. Stores without it (Redis, in-memory, tiered, third-party), a tenant-scoped console view, or a store whose aggregation throws keep the scan, with the same results.
  - `GET <path>/api/apps` lists the apps from an index fed by the ingest and reconciled every five minutes with the fleet's instance registry (`TelescopeKnownApps`), instead of counting the `app:` tags of the whole table on every request. Only without a registry (`fleet: false`), or while it is empty, does it count the `app:` tags of the newest 50 000 entries, through the new optional `TagQuery.recent` (SQLite and in-memory honour it; MikroORM caps its existing 10 000-row window with it; the tiered store reads the hot tier only). `tags()` without `recent` (the tag browser) is unchanged. A console scoped to organizations still reads them through its view.
  - `ignoreQueries`: drop queries (polling and other noise) before they are recorded, by substring, RegExp or `(sql, content) => boolean`. The N+1 detector keeps working on the queries that are recorded.
  - Testing: the conformance suite checks `aggregate` against the scan; `describeStorageAggregation` runs that part alone.

## 3.1.1

### Patch Changes

- [#196](https://github.com/DavideCarvalho/nestjs-telescope/pull/196) [`afa6a43`](https://github.com/DavideCarvalho/nestjs-telescope/commit/afa6a43a90020308a9e20ff611b81333e3b2c17e) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Accept `@dudousxd/nestjs-telescope` 5: the peer range adds `^5.0.0` (otel's becomes `^4.2.0 || ^5.0.0`, published as written rather than through `workspace:^`). Nothing else changes; the bullmq and sqs READMEs document the live jobs route's new `filter[state]` / `after` / `first` wire.

## 3.1.0

### Minor Changes

- [#193](https://github.com/DavideCarvalho/nestjs-telescope/pull/193) [`09fbd24`](https://github.com/DavideCarvalho/nestjs-telescope/commit/09fbd2419e1225dfb001dfebd9822fd2d49f5bc4) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - `schema` option: `new MikroOrmStorageProvider(orm, { schema: 'telescope' })` puts Telescope's tables in their own schema. PostgreSQL gets a schema written into every statement (never `search_path`), created at boot when missing and found by name in the catalog first. On MySQL / MariaDB the schema is a database that Telescope's own connection opens. The marker table, rollup upserts, advisory-lock names and the schema fingerprint are all per schema. SQLite refuses a `schema` at `init()`. Without `schema`, nothing changes.

## 3.0.0

### Major Changes

- [#188](https://github.com/DavideCarvalho/nestjs-telescope/pull/188) [`1242fd8`](https://github.com/DavideCarvalho/nestjs-telescope/commit/1242fd889bcdb43037b08ec781f04de1fa1a7440) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Require Node.js 24 or newer: `engines.node` is now `>=24` (was `>=20`). CI tests on Node 24 and 26. `@dudousxd/nestjs-telescope` depends on `better-sqlite3` 12.11.1 (was 11.10.0, which neither ships a prebuild for nor compiles on Node 26).

  Removed, with no replacement alias (see the docs' Upgrading page):

  - `@dudousxd/nestjs-telescope`: the `alerts.webhookUrl` option. Use `alerts.channels: [webhookChannel(url)]`, which sends the same payload. `alerts.channels` is now required.
  - `@dudousxd/nestjs-telescope-ui`: `BarChartCard`'s `onBarClick` prop (use `onSelect`), and the `chartTheme`, `tooltipContentStyle`, `tooltipLabelStyle`, `tooltipItemStyle` and `axisTickStyle` exports (`ChartContainer` and `ChartTooltipContent` style the charts). `TelescopeMeta`'s `tracesEnabled`, `ai`, `entryTypes`, `dashboards` and `profiling` are now required, as the server always sends them.

## 2.1.0

### Minor Changes

- [#185](https://github.com/DavideCarvalho/nestjs-telescope/pull/185) [`b91f0ca`](https://github.com/DavideCarvalho/nestjs-telescope/commit/b91f0caebd74b0027043a56c0cebdd7102696f49) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Telescope works with your app's OpenTelemetry SDK instead of running its own exporter.

  - New `telescopeSpanProcessor(options?)` (`@dudousxd/nestjs-telescope-otel/span-processor`, also on the main entry): add it to `NodeSDK({ spanProcessors })` and your app's spans become `span` entries in the request's trace waterfall. Spans a watcher already records are skipped with the driver spans under them: the HTTP server span (request middleware), SQL driver spans while the TypeORM/MikroORM logger or the Prisma watcher is on, ioredis/redis spans while the redis watcher is on, and the HTTP client span (undici or `http`) of a `fetch` or axios call the http-client watcher records (axios requests now run inside the watcher's scope through their adapter; other http calls, like the AWS SDK's, still come through). When sampling can drop a covering watcher's entries, the processor holds the call's span and records it only when the entry was dropped, so sampled-out SQL still shows in the waterfall. Telescope's own spans and requests to the dashboard are skipped too. Options: `ignore`, `maxSpansPerTrace` (200), `maxAttributes` (64), `maxAttributeLength` (2048). The subpath loads no OpenTelemetry package and no Nest, so it can be imported in the SDK bootstrap file.
  - Telescope's storage reads and writes run with OpenTelemetry tracing suppressed, so they no longer show up in the app's traces.
  - `TelescopeOtelExporter` no longer re-exports `span` entries (they came from the SDK).
  - core: new `span` entry type and `RecordInput.spanId`; the dashboard lists **Spans** when the processor is on.
  - core: the trace waterfall nests entries that name a parent span (`content.parentSpanId`) under the entry with that `spanId`, and falls back to time containment for the rest.
  - Every entry's `createdAt` is when its work started. The request middleware, the http-client watcher, the TypeORM/MikroORM/Prisma query watchers, the redis, BullMQ, schedule, mail and MikroORM flush/transaction watchers, the official channel watchers, the AI usage listener and CPU profiles pass `RecordInput.startedAt`, so the waterfall draws a request from offset 0 with its queries inside it. Redis and mail entries now carry `durationMs`. Observe reads `createdAt` as the start.
  - core: when many entries share a span id (every entry in a request carries the server span's id), the waterfall hangs children on the entry that owns the span (the `request` or `span` entry), and entries recorded inside a span nest under it.
  - mikro-orm: `created_at` has millisecond precision (`datetime(3)` on MySQL/MariaDB), so the waterfall no longer collapses a trace onto whole seconds. With the default `ensureSchema`, the schema revision bump re-runs `schema.update` on the next boot and alters the column (a table rebuild on MySQL). With `ensureSchema: false`, run `ALTER TABLE telescope_entries MODIFY created_at DATETIME(3) NOT NULL;`.

  **Breaking (otel):**

  - `TelescopeAiMetricsExporter` records on the global meter (`metrics.getMeter('telescope')`) and no longer runs a private OTLP `MeterProvider`. The `endpoint`, `path`, `headers`, `exportIntervalMs`, `timeoutMs` and `serviceName` options are removed and throw at boot: configure them on the SDK (`new NodeSDK({ serviceName, metricReaders: [new PeriodicExportingMetricReader({ exporter: new OTLPMetricExporter({ url, headers }), exportIntervalMillis })] })`). `flush()`, the second constructor argument and the `OtelMetricsSdk` type are removed; `{ meter }` passes a meter of your own.
  - The `@opentelemetry/sdk-metrics`, `@opentelemetry/exporter-metrics-otlp-http` and `@opentelemetry/resources` optional peers are dropped.

## 2.0.2

### Patch Changes

- [#183](https://github.com/DavideCarvalho/nestjs-telescope/pull/183) [`1a1d056`](https://github.com/DavideCarvalho/nestjs-telescope/commit/1a1d0560b680349d4e1ce142a61910ddebcb9ae2) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Works with `@dudousxd/nestjs-telescope` 3: the peer range is now `^2.0.1 || ^3.0.0`. Nothing else changes.

## 2.0.1

### Patch Changes

- [#179](https://github.com/DavideCarvalho/nestjs-telescope/pull/179) [`3f6437a`](https://github.com/DavideCarvalho/nestjs-telescope/commit/3f6437ae527264cc5acbbd4be7c0b9ab060cfdc9) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Republish the 2.0 release as 2.0.1. The 2.0.0 versions on npm are an old accidental build from 2026-06-05 (deprecated at the time), so `changeset publish` skipped them as "already published" and `^2.0.0` installs that June build. 2.0.1 is the real 2.0: the first-party NestJS integration and route protection release, with no further changes.

## 2.0.0

### Major Changes

- [#178](https://github.com/DavideCarvalho/nestjs-telescope/pull/178) [`3222eae`](https://github.com/DavideCarvalho/nestjs-telescope/commit/3222eae574429a9807784ba413e8f0e43c3d98d3) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Requires `@dudousxd/nestjs-telescope@2`: the `@dudousxd/nestjs-telescope` peer range moves from `^1` to `^2`. No API of this package changes. Core 2.0 protects the console's routes only with `decorators` / `routes: false` (`@nestjs/authentication` + `@nestjs/authorization`) and refuses to boot in production without them; queue mutations (bullmq, sqs) are switched on with `mutations: true` instead of `authorizeAction`. See core's changelog for the migration.

### Patch Changes

- Updated dependencies [[`3222eae`](https://github.com/DavideCarvalho/nestjs-telescope/commit/3222eae574429a9807784ba413e8f0e43c3d98d3), [`3222eae`](https://github.com/DavideCarvalho/nestjs-telescope/commit/3222eae574429a9807784ba413e8f0e43c3d98d3), [`3222eae`](https://github.com/DavideCarvalho/nestjs-telescope/commit/3222eae574429a9807784ba413e8f0e43c3d98d3)]:
  - @dudousxd/nestjs-telescope@2.0.0

## 1.15.3

### Patch Changes

- [#174](https://github.com/DavideCarvalho/nestjs-telescope/pull/174) [`8a61f3d`](https://github.com/DavideCarvalho/nestjs-telescope/commit/8a61f3d41366b79a28caa1b211989614b890bcba) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Cheaper dashboard reads and flushes, and rollups that no longer lose counts across pods.

  - Per-type stats scan without entry content (cache stats excepted) and read only the content they show: one row per query or exception family, and request status codes from the `status:` tag.
  - Exception alerts are evaluated in their own queue behind the flush, so a slow channel, geo lookup or AI diagnosis no longer delays the next flush; each family is checked once per flush, and the per-family cooldown map is bounded.
  - `/health` reuses its capture-cost measurement for a minute.
  - The in-memory store keeps entries sorted and reads a page from the newest end instead of copying and sorting everything per page.
  - Redis: rollup reads are two pipelined round trips; content-less reads use a content-free copy of each entry (`m:<id>`, falling back to the full entry for data written before it); `{ type, familyHash }` queries page the family index; tags with no entries left are removed from the tag counts.
  - MikroORM: rollups are written with one native upsert per chunk (MySQL/MariaDB, PostgreSQL, SQLite) that merges counts, max and histogram in the database, so concurrent pods never lose or reject each other's increments.
  - Parquet: listing an hour with many files is linear in the file count.
  - Query and log watchers compute the family hash / serialize the log message only when the recorder keeps the entry.

- [#171](https://github.com/DavideCarvalho/nestjs-telescope/pull/171) [`eeb1798`](https://github.com/DavideCarvalho/nestjs-telescope/commit/eeb1798ad13e6b40e6534b1b5141e0b437d462ea) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - The pruner's batches no longer read the whole retained backlog to find the rows they delete.

  The global cutoff (every type but the ones with their own retention) ran as one
  `created_at < ? AND type NOT IN (…) ORDER BY created_at` query. The planner walked the `created_at`
  index from the oldest row and stepped over every row of the excluded types, which are excluded
  because they are kept longer: next to 2.8M `durable` entries kept for 24 h, a batch of 1,000 rows
  took 10 s, so a cycle's batches ran back to back on the database. The batch now prunes one type at a
  time (the types found by index seeks), each as a range of a new `(type, created_at, id)` index, which
  the additive schema update adds on the next boot on every dialect. A type with nothing expired costs
  one index seek. Same rows deleted, oldest first within each type, one shared `limit` per batch.

- [#172](https://github.com/DavideCarvalho/nestjs-telescope/pull/172) [`833fab2`](https://github.com/DavideCarvalho/nestjs-telescope/commit/833fab2f54efaf41e5a8a4e6e5cf3e044bee17d6) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Flushes are written as plain multi-row INSERTs instead of going through the unit of work.

  `store()` created a managed entity per entry and ran `em.flush()`, which computes a change set per
  entity. Entries are write-once, so that work was not needed, and on a host recording a wide durable
  fan (80k entries in a 40k-step run) it cost more CPU than the INSERTs themselves. The batch is now
  inserted directly, in chunks of the ORM's `batchSize` so a large flush stays under every driver's
  bound-parameter limit. A flush that spans several chunks still runs in one transaction, so it is
  stored whole or not at all and the recorder's retry never collides with rows from a failed attempt.
  The same rows are written, for about half the CPU per flush.

## 1.15.2

### Patch Changes

- [#165](https://github.com/DavideCarvalho/nestjs-telescope/pull/165) [`6a1ecea`](https://github.com/DavideCarvalho/nestjs-telescope/commit/6a1ecea013ea550167c362b69fcc74f27ec1c749) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - `MikroOrmStorageProvider.tags()` honours the `TagQuery`: counts come back most used first with ties by tag, `search` matches anywhere in the tag, and `limit`/`offset` page over that order. It returned counts in first-seen order and ignored `search`, which the dashboard's tag picker does not re-apply. Found by the new storage conformance suite.

## 1.15.1

### Patch Changes

- [`80392f0`](https://github.com/DavideCarvalho/nestjs-telescope/commit/80392f0e4d038b50b5c8703275cfd91e3328064b) - Add NestJS 12 to the supported peer range.

  NestJS 12.0.1 shipped the framework as pure ESM and raised its floor to Node >= 20.19. Telescope's
  packages are already `"type": "module"`, so the ESM shift is a non-event here — nothing needed
  porting, and every watcher, storage provider and dashboard route behaves identically on 11 and 12.

  The declared peer ranges (`@nestjs/common`/`@nestjs/core` at `>=10.0.0`, `>=11.0.0` for the UI
  package, and the satellite peers `@nestjs/bullmq`, `@nestjs/cache-manager`, `@nestjs/event-emitter`,
  `@nestjs/schedule`) already admitted a 12.x resolution, so no range changed — what changed is that
  the claim is now tested. Every package's dev and test matrix moved to the 12.x line, along with the
  example app and the memory-soak harness, and the whole suite builds, typechecks and passes there.

  Moving the example app and the soak harness matters for more than tidiness: leaving them on
  `@nestjs/platform-express@11` left a second `@nestjs/platform-express` major in the workspace, and
  pnpm's peer resolution then produced two distinct `@nestjs/core@12` instances. `tsc` correctly
  rejected the resulting `ModuleRef` from one instance where the other was expected. That is a
  workspace resolution artifact rather than a NestJS 12 incompatibility, but it is exactly the shape
  of breakage a consumer sees when they upgrade half a dependency graph.

  No behaviour change — peer ranges only affect what a package manager warns about on install.

## 1.15.0

### Minor Changes

- [`8c68625`](https://github.com/DavideCarvalho/nestjs-telescope/commit/8c686250872dd4d5ba1691a5fa0ead90af3495c0) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Prune in bounded batches, and let a fleet prune once instead of once per pod.

  **Why `minor` and not `patch`:** this adds public API — `pruneScopedBatch`,
  `tryAcquireLease`/`releaseLease` on the storage contract, the `TelescopePruneLock`
  seam, and five `prune.*` options. **Why not `major`:** nothing existing breaks.
  Every new SPI method is optional, so a third-party provider compiles and runs
  unchanged (it just keeps the old unbounded delete and logs a one-time warning),
  and every new option is defaulted. The MikroORM adapter does add a
  `telescope_leases` table, created by the same additive, never-dropping
  `schema.update` that already manages `telescope_entries` — no migration to write,
  nothing dropped, and it is in `telescopeManagedTables()` so a host's own migration
  differ still skips it.

  **Bounded batched deletes.** The retention delete was one unbounded
  `DELETE ... WHERE created_at < ? AND type NOT IN (...)`. On a large table that
  predicate matches nearly every row, so the planner correctly picks a full scan —
  and that single statement holds row locks for the length of the scan. Measured on
  a shared MySQL store: 755,614 rows / 1.3 GB, **21 concurrent prune deletes, the
  oldest 63 minutes in**, with everything else writing to that database queued
  behind them, and the pruner still 25h44m behind its own 24h window. The pruner now
  issues a loop of short, individually-committed deletes, oldest first, tuned by
  `prune.batchSize` (1000), `prune.maxBatchesPerCycle` (50) and `prune.batchPauseMs`
  (50). Same rows deleted; locks released between batches. The ceiling matters as
  much as the batching: without it a badly-behind table turns one tick into an
  hour-long loop, which is the original failure spelled differently.

  This is expressed portably. `DELETE ... ORDER BY ... LIMIT` is MySQL/MariaDB-only —
  PostgreSQL has no `ORDER BY`/`LIMIT` on `DELETE`, SQLite needs a non-default
  compile flag, SQL Server spells it `DELETE TOP (n)` — so the bound is "select the
  oldest `limit` ids, then delete by primary key", which every driver renders, and
  which is the better plan anyway (the `created_at` index walk stops after `limit`
  matches and takes no row locks). `keepLast` scopes keep the unbounded path:
  "keep the newest N of the doomed rows" is a whole-set property a per-batch bound
  cannot express, so `keepLast` is absent from `BoundedPruneScope` by construction.

  **A prune lock, so N replicas do not do the same work N times.** The in-flight
  guard bounds one process; it cannot see the other seven pods. `prune.lock` adds a
  small advisory seam — acquire a named lease with a TTL, release it, or be told
  somebody else holds it — defaulting to a lease row in the database Telescope
  already writes to, so it needs no new dependency and works on every in-repo
  provider. A host that already runs a better primitive (a job engine's singleton
  mutex, a Redis lock) supplies its own `TelescopePruneLock`; the acquire result is a
  discriminated union, so an implementation cannot reach the lease without handling
  the refusal. The lock is advisory by design — two concurrent prunes delete the same
  rows and one wins, costing waste and never correctness — so the pruner **fails
  open**: a broken lock warns once and prunes anyway rather than letting retention
  silently stop while the table grows.

## 1.14.3

### Patch Changes

- [#59](https://github.com/DavideCarvalho/nestjs-telescope/pull/59) [`93f2b6d`](https://github.com/DavideCarvalho/nestjs-telescope/commit/93f2b6dd471ef26efb7024c724f174cee4f3543f) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Widen `MikroOrmStorageProviderOptions` to `Partial<Options>` (was the full `Options`). The provider's own `buildOrmOptions()` already treated the connection config as partial — it forwards `source` to `MikroORM.init()` (whose own signature is `Partial<Options>`) and always overrides `entities` — so passing the minimal `{ driver, dbName }` shown in the docs and every test always worked at runtime but was rejected by the type checker. No behavior change.

## 1.14.2

### Patch Changes

- [`3243d8c`](https://github.com/DavideCarvalho/nestjs-telescope/commit/3243d8c8f3196fc1fe8de0a79076b67a74b5b090) - Widen `telescope_entries.trace_id` to VARCHAR(64): an explicit `RecordInput.traceId` can be a 36-char UUID (e.g. a durable runId), which the previous length-32 column silently truncated on MySQL — making the `#/traces/:id` waterfall lookup match nothing (404). Existing tables are realigned by the additive `schema.update` on the next boot.

## 1.14.1

### Patch Changes

- [#39](https://github.com/DavideCarvalho/nestjs-telescope/pull/39) [`58f5d72`](https://github.com/DavideCarvalho/nestjs-telescope/commit/58f5d727244441c21f4db4ce2cc55609ac6dd11c) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - `telescopeMikroOrmLogger` accepts options as the first argument for the zero-config case — `telescopeMikroOrmLogger({ slowMs: 100 })` instead of `telescopeMikroOrmLogger(undefined, { slowMs: 100 })`.

## 1.14.0

### Minor Changes

- [#37](https://github.com/DavideCarvalho/nestjs-telescope/pull/37) [`3969c33`](https://github.com/DavideCarvalho/nestjs-telescope/commit/3969c338dd6c360fb08bb68e6b279f06cdf7ab77) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Add `telescopeManagedTables()`, returning the three tables
  (`telescope_entries`, `telescope_rollups`, `telescope_schema_meta`) the
  `MikroOrmStorageProvider` boot-manages. Consumers running their own MikroORM
  CLI migrations against a shared database previously had to hand-maintain a
  `/^telescope_/` regex (or an explicit list) in `skipTables` so a migration
  diff never tried to drop telescope's tables — including the boot fingerprint
  marker, which is easy to forget. `telescopeManagedTables()` derives the list
  straight from the entities' own `tableName` metadata (never a hardcoded
  parallel literal), so a future rename flows through automatically:

  ```ts
  import { telescopeManagedTables } from "@dudousxd/nestjs-telescope-mikro-orm";

  await MikroORM.init({
    // ...your entities/driver config
    schemaGenerator: { skipTables: telescopeManagedTables() },
  });
  ```

- [#37](https://github.com/DavideCarvalho/nestjs-telescope/pull/37) [`3969c33`](https://github.com/DavideCarvalho/nestjs-telescope/commit/3969c338dd6c360fb08bb68e6b279f06cdf7ab77) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Add a first-class deferred record sink, `telescopeRecord`/`setTelescopeRecordSink`
  (exported from core), mirroring `telescopeDump`'s pattern. It exists for
  boot-time integrations — most notably a MikroORM query logger — that need to
  emit Telescope entries before Nest DI has constructed `TelescopeService`:
  MikroORM builds (and can start calling) its logger at `MikroORM.init()`, well
  before `TelescopeModule` wires anything. `TelescopeService`'s constructor binds
  the global sink automatically and `onApplicationShutdown` clears it; calls made
  before binding (or after shutdown) are dropped, not buffered — there is no
  unbounded queue waiting to replay boot noise.

  This removes the need for host apps to hand-roll their own module-global
  bridge (`let telescopeRecord; export function setTelescopeRecord()` filled in
  from `onModuleInit`) just to wire the MikroORM logger before DI is ready.

  `telescopeMikroOrmLogger`'s `record` parameter is now optional. When omitted,
  the logger lazily resolves `telescopeRecord` from core at each `logQuery` call
  (not at construction), so binding order no longer matters:

  ```ts
  MikroORM.init({
    debug: ["query"],
    loggerFactory: telescopeMikroOrmLogger(),
  });
  ```

  An explicit `record` function, when passed, still takes precedence over the
  global sink.

## 1.13.0

### Minor Changes

- [`df101cb`](https://github.com/DavideCarvalho/nestjs-telescope/commit/df101cba5aa5402cb87425c567412b3a9503e3af) - Gate the boot-time schema reconciliation behind a metadata fingerprint so
  steady-state boots stop paying for a full-database introspection. The provider's
  `init()` previously ran `schema.update({ safe: true })` on every boot, which
  diffs the WHOLE database's `information_schema` against telescope's entities and
  emits zero DDL once the schema is settled — ~1.5–3s of round-trips on a remote
  DB, every time.

  `init()` now: ensures the database exists, maintains an idempotent
  `telescope_schema_meta` marker table (one row), and compares the stored
  fingerprint against one computed purely in memory from entity metadata (sorted
  tables/columns/indexes, plus the platform name, configured collation, and a
  hand-bump `SCHEMA_REVISION`). When they match it SKIPS `ensureDatabase`'s heavy
  sibling `schema.update` entirely. Only a fresh DB, an entity change, or a
  `SCHEMA_REVISION` bump invalidates the fingerprint and runs the additive
  `schema.update`, after which the marker is re-cached. The heal runs under a
  best-effort advisory lock (MySQL `GET_LOCK` / PostgreSQL `pg_advisory_lock`,
  no-op on SQLite) with a re-check so concurrent pods don't all introspect at
  once. Behavior is unchanged from the caller's view: fresh databases and CI still
  auto-create their schema with zero configuration.

## 1.12.0

### Minor Changes

- [#25](https://github.com/DavideCarvalho/nestjs-telescope/pull/25) [`b8b6dcd`](https://github.com/DavideCarvalho/nestjs-telescope/commit/b8b6dcd3bb2fc29d6c287b00d4d75c0a149a4b56) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Add a `silent` option to `telescopeMikroOrmLogger` so queries can be captured without spamming the console.

  MikroORM only calls the logger while `debug` is enabled, but `debug` also echoes every query to stdout — which makes local debugging painful once Telescope is wired in. Passing `{ silent: true }` swaps MikroORM's writer for a no-op so queries still flow into Telescope (correlated to the active ALS batch, slow-tagged, hashed for N+1) while nothing is printed:

  ```ts
  loggerFactory: telescopeMikroOrmLogger(
    (input) => telescope.record(input),
    { slowMs: 100, silent: true },
  ),
  ```

  `silent` defaults to `false`, preserving the previous tee-to-console behavior.

## 1.11.1

### Patch Changes

- [`ba64ffb`](https://github.com/DavideCarvalho/nestjs-telescope/commit/ba64ffb13437661f6cf6e2432608a6651210dce1) - Fix (redis): make rollup merges atomic via a per-bucket Lua script (`HINCRBY` count/sum/histogram cells + max CAS + `ZADD`), removing the read-modify-write race that could drop concurrent rollup writes; `readHistogram` still merges any legacy JSON blob.

  Fix (mikro-orm): honor empty-string entry-query filters (switched truthy checks to `!== undefined` for type/familyHash/batchId/tag), matching the in-memory/sqlite/redis providers.

  Internal refactors (behavior-preserving): drive `jobAction` off an `ACTION_METHOD` dispatch map, extract a module-level `parseWindowMs` (deduping 5 identical parsers), and move the request-replay subsystem out of the controller into `nest/request-replay.ts`.

## 1.11.0

### Minor Changes

- [#17](https://github.com/DavideCarvalho/nestjs-telescope/pull/17) [`76228a3`](https://github.com/DavideCarvalho/nestjs-telescope/commit/76228a3a33e4e6d649cd8343646472feff97ed16) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Ecosystem improvements across the telescope packages.

  - **Nested trace / batch waterfall view.** Traces and batches now render as a
    nested waterfall, showing child spans nested under their parents with relative
    offsets and durations so the critical path of a request is visible at a glance.
  - **Pulse-style outlier & rollup cards.** New overview cards surface the slowest
    endpoints, slowest queries, slowest jobs, and slowest outbound calls, plus
    load-by-user and CPU/memory history, in the spirit of Laravel Pulse rollups.
  - **Metric-threshold alert rules.** Alerts can now fire on metric thresholds
    (p95 / p99 latency, cache-hit ratio) in addition to existing rules, with
    shared-storage exception deduplication so the same exception is not alerted
    multiple times across replicas.
  - **Improved N+1 detection.** Detection now recognizes the 1+N loop pattern and
    is duration-weighted, reducing false positives and prioritizing the queries
    that actually cost time.
  - **On-demand CPU flamegraph profiling.** A strictly-opt-in `profiling` option
    (OFF by default) captures V8 CPU profiles via Node's `inspector`, aggregates
    them into a self/total frame tree, and persists them as `cpu_profile` entries
    correlated to their request batch. The dashboard gains a Profiles tab with a
    dependency-light flamegraph renderer, a hot-functions table, and an
    "arm next N requests" trigger. When profiling is disabled there is zero
    inspector usage and no request-path cost beyond a single boolean check.
  - **`TelescopeUiModule.forRootAsync`.** The UI module now mirrors
    `TelescopeModule.forRootAsync`, resolving dashboard options via DI.
  - **Realtime dashboards / SSE live-tail.** Dashboards update in realtime over an
    `@Sse` invalidation stream (falling back to polling) with a LIVE indicator.
  - **Packaging hygiene.** `sideEffects` is now declared on each publishable
    package to enable safe tree-shaking for downstream bundlers.
  - **Independent versioning.** The changeset `fixed` group was removed so packages
    version independently going forward.

### Patch Changes

- [#17](https://github.com/DavideCarvalho/nestjs-telescope/pull/17) [`76228a3`](https://github.com/DavideCarvalho/nestjs-telescope/commit/76228a3a33e4e6d649cd8343646472feff97ed16) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Packaging hygiene + `TelescopeUiModule.forRootAsync`.

  - `TelescopeUiModule` now exposes `forRootAsync({ imports, inject, useFactory, path })`, mirroring `TelescopeModule.forRootAsync`: dashboard options (`assetsDir`) are resolved via DI. As with the core module, the mount `path` is bound at module-build time and is passed statically on the config object (the static value also drives the serve-time asset-base rewrite, so it always matches the route).
  - Added `"sideEffects"` to each publishable package to enable safe tree-shaking for downstream bundlers:
    - `false` on the pure watcher / helper / provider packages (ai, bullmq, cache, events, logs, mail, mikro-orm, mikro-orm-watcher, otel, prisma, redis, redis-watcher, sqs, typeorm, testing) — their entrypoints only re-export classes/types with no module-load side effects.
    - `["./dist/schedule.watcher.js"]` on schedule, which carries a load-bearing bare `import 'reflect-metadata'`.
    - `["./dist/server/*.js", "**/*.css"]` on ui, whose server module/controller emit decorator metadata at load and whose bundled SPA ships CSS.
    - core is left unmarked (treated as side-effecting) because its decorator metadata emit spans many directories.

## 1.10.0

## 1.9.1

## 1.9.0

## 1.8.0

## 1.7.1

## 1.7.0

## 1.6.0

## 1.5.0

## 1.4.0

### Minor Changes

- [`3f72bc5`](https://github.com/DavideCarvalho/nestjs-telescope/commit/3f72bc55cf3a96fe6ea85b37a809b59531caa39a) - Per-type prune retention and an archive sink that exports entries before they are pruned.

  - `prune.perType` overrides the global `after` cutoff for specific entry types (e.g. `{ after: '5m', perType: { exception: '7d' } }`). Types without an override keep using the global cutoff, so omitting `perType` is exactly backward compatible. Per-type durations are validated at module init like `after`.
  - `archive` hands a type's doomed entries to a host-owned `sink` (S3, a data lake, cold storage) **before** the pruner deletes them, in bounded batches. A failing sink keeps the entries (retried next cycle) and never crashes the host or stops the pruner.
  - New optional `StorageProvider.pruneScoped(input)` method backs per-type deletes; it is implemented for every in-repo adapter (SQLite, MikroORM, Redis, in-memory). Third-party providers without it fall back to the global cutoff with a one-time warning.

## 1.3.0

## 1.2.1

## 1.2.0

## 1.1.0

### Patch Changes

- Updated dependencies [[`c2423f3`](https://github.com/DavideCarvalho/nestjs-telescope/commit/c2423f330be3f9b92c0dbf2348220bf8740dab86), [`d8173d4`](https://github.com/DavideCarvalho/nestjs-telescope/commit/d8173d4c5d362814aa0fcdb0bfb35fd353b3d1a8), [`d200d15`](https://github.com/DavideCarvalho/nestjs-telescope/commit/d200d158f927e6a67396e594b32bfd0a0b3424e4), [`953ae12`](https://github.com/DavideCarvalho/nestjs-telescope/commit/953ae12fd35e42df3b806d6bbec6b49e3e3c71fb), [`4ceb884`](https://github.com/DavideCarvalho/nestjs-telescope/commit/4ceb8846b7307cf522d841c909d7eaf7fcb1aa4e), [`15e3e90`](https://github.com/DavideCarvalho/nestjs-telescope/commit/15e3e903d82616966342feeb966fbd44ad6a2631)]:
  - @dudousxd/nestjs-telescope@2.0.0

## 1.0.0

### Minor Changes

- [`1dd4db0`](https://github.com/DavideCarvalho/nestjs-telescope/commit/1dd4db0f3cd46d04b35ac112343cfb424c2d3190) - Estimate latency percentiles (p50/p95/p99 in `/stats`) from a pre-aggregated
  latency histogram instead of scanning every raw entry in the window. Rollups now
  carry a fixed-size `histogram` (counts per `LATENCY_BOUNDARIES_MS` cell, plus an
  overflow cell) aggregated at flush time from `durationMs`. When the store is a
  `RollupStore`, `StatsService` queries the histogram rollups for the type+window,
  merges them element-wise, and calls `estimatePercentileFromHistogram`
  (bucket-resolution nearest-rank, O(buckets)); count/max/slow and the
  family/cache/status/exception breakdowns still derive from the raw scan, and
  stores without rollup support keep the exact raw-scan percentile path as a
  fallback.

  The histogram is persisted and merged additively by every `RollupStore`
  implementation (in-memory, core SQLite, MikroORM, Redis). Legacy rollup
  rows/hashes without a histogram are self-healed (new column/field) and read back
  as an all-zeros array of the canonical length — never NaN, never a crash.

- [`00e0539`](https://github.com/DavideCarvalho/nestjs-telescope/commit/00e05393b00047258622be093d0006af1999d300) - `MikroOrmStorageProvider` now implements the `RollupStore` SPI, so production
  MySQL deployments get rollup-backed timeseries automatically (the Recorder's
  ingest hook and the timeseries service both detect the provider via
  `isRollupStore`). Adds a `TelescopeRollup` entity mapping the `telescope_rollups`
  table (composite PK `(metric, bucket_start)` with additive `count`/`sum` and a
  running `max`), registered in the provider's owned ORM so `schema.update({ safe:
true })` self-heals it additively at boot — no migration. `recordRollups`
  accumulates per `(metric, bucketStart)` inside a transaction (read-modify-write,
  portable across MySQL/SQLite); `queryRollups` filters by metric set and an
  inclusive bucket range; `clear()` now also empties the rollups table.

- [`e14ac60`](https://github.com/DavideCarvalho/nestjs-telescope/commit/e14ac603551372fc3767c63a349c509582b5e6ab) - Add `MikroOrmStorageProvider`: persist Telescope entries to MySQL/SQLite through
  MikroORM with zero migration and zero manual table setup.

  The provider owns a **dedicated MikroORM scoped to a single `TelescopeEntry`** and
  **self-heals its schema at boot** (`schema.ensureDatabase()` +
  `schema.update({ safe: true })` — additive only: creates the table and adds
  missing columns, never drops). The scoped connection means the schema diff is
  structurally incapable of touching the host's other tables, and it avoids a
  self-capture loop with the query watcher's `loggerFactory`. Pass your existing
  `MikroORM` (its connection config is borrowed) or explicit connection options to
  run Telescope on a separate database. `ensureSchema: false` opts out.

  Core gains an optional `StorageProvider.init()` boot hook (awaited by
  `TelescopeModule` at startup) and now always calls `close()` after the final
  flush at shutdown — providers that borrow a host-owned resource must no-op
  `close()`. Features newest-first keyset pagination via an `$or` `(createdAt, id)`
  position and cross-driver tag filtering against a space-padded `tagsText` column.

- [`d507547`](https://github.com/DavideCarvalho/nestjs-telescope/commit/d507547df3c13e76e90b8a97c4e3e1d8aef25bd1) - Add OpenTelemetry trace linking. The new `@dudousxd/nestjs-telescope-otel`
  package implements core's `TraceContextProvider` SPI by reading the active
  OpenTelemetry span via `@opentelemetry/api` (`OtelTraceContextProvider`,
  optional peer, read-only — never creates or exports spans, degrades to `null`
  when no span/API is present). Core gains the `TraceContextProvider` SPI,
  `traceId`/`spanId` on each `Entry`, and a `meta.traceLink` template so the UI
  can deep-link entries to a trace backend; the MikroORM storage provider adds the
  corresponding trace columns so the ids survive persistence. The Redis storage
  provider now reconstructs `traceId`/`spanId` when reading entries back, and the
  dashboard shows a Trace row in the entry detail with a clickable deep-link when
  `traceLink` is configured.

### Patch Changes

- [`090cd1f`](https://github.com/DavideCarvalho/nestjs-telescope/commit/090cd1ff871dbe46c1c877a26f90496550b5304c) - Dashboard insights, charts, and trace grouping. Core gains a `StatsService` +
  `GET /stats` endpoint with per-type analytics (latency p50/p95/p99, query-family
  breakdown, cache hit/miss ratio, request status breakdown) and an `EntryQuery.traceId`
  filter across all storages. The schedule watcher now tags scheduled runs with a stable
  `schedule` tag. The dashboard adds a per-type insights header with Recharts cards, cache
  hit/miss badges, a working Schedule view (job entries tagged `schedule`), and a
  `#/traces/:traceId` page that groups every entry sharing an OpenTelemetry trace.

- [`6a4d8d5`](https://github.com/DavideCarvalho/nestjs-telescope/commit/6a4d8d56321d3840fe64e646130ccfdafcfb1bdd) - Batch pulse two-pass hydration into ONE query. `EntryQuery` gains an optional
  `ids?: string[]` filter: when set, only entries whose `id` is in the set are
  returned (ANDed with every other filter; an empty array returns no rows). Each
  storage applies it natively — SQLite via `id IN (...)`, MikroORM via
  `id: { $in }`, in-memory via a membership `Set`, and Redis via a single `MGET`
  of the entry keys (the big win — it skips the index scan entirely). The pulse
  service now hydrates the displayed rows (top-N slowest + exception reps + N+1
  reps) with one batched `get({ ids })` instead of N per-id `find()` round-trips,
  cutting pulse latency against a remote store. Pulse output shape is unchanged.

- [`c4222b1`](https://github.com/DavideCarvalho/nestjs-telescope/commit/c4222b16ef4c0fc9c61694eb67033f03369ff24e) - Speed up the `/pulse` and `/timeseries` analytics endpoints by aggregating over
  a content-less projection instead of reading every entry's heavy `content` JSON
  blob.

  `EntryQuery` gains an `omitContent?: boolean` flag. When set, `get()` returns
  entries with `content: null` and the provider skips reading/parsing the content
  column where its driver allows:

  - **mikro-orm**: projects every persisted column EXCEPT `content` via MikroORM's
    `fields` option, so the blob never leaves the database (the main win on MySQL).
  - **sqlite**: SELECTs the content-less column list and skips JSON parsing.
  - **in-memory**: returns shallow copies with `content` nulled.
  - **redis**: stores the whole entry as one blob, so it must read it anyway —
    `omitContent` nulls `content` after parse (correct, but no projection benefit).

  `timeseries` now scans content-less (bucketing only needs `createdAt`/`type`).
  `pulse` runs two passes: pass 1 aggregates the whole window content-less
  (counts, slowest candidates, exception families, N+1 hotspots); pass 2 hydrates
  `content` for ONLY the few displayed rows (top-N slowest, one representative per
  reported exception family, one per reported N+1 family) via targeted `find`s.
  The pulse output shape is unchanged.

  At ~10k entries with large content blobs this drops pulse and timeseries from
  several seconds to a fraction of a second.

- Updated dependencies [[`73b50ad`](https://github.com/DavideCarvalho/nestjs-telescope/commit/73b50ad00193127271fdec36ad080d2858045922), [`9126bb0`](https://github.com/DavideCarvalho/nestjs-telescope/commit/9126bb04777cdaec6af3b0a1c5fe6f91d055ce82), [`1f00e62`](https://github.com/DavideCarvalho/nestjs-telescope/commit/1f00e62c8e60482b64251813680a5f866ef1619a), [`090cd1f`](https://github.com/DavideCarvalho/nestjs-telescope/commit/090cd1ff871dbe46c1c877a26f90496550b5304c), [`b7326b3`](https://github.com/DavideCarvalho/nestjs-telescope/commit/b7326b33d8d55b5f1ac5de4256f5e1980278699e), [`bfc0e26`](https://github.com/DavideCarvalho/nestjs-telescope/commit/bfc0e268388b5563d05c24e4de6ff99c74d1201a), [`7797a2a`](https://github.com/DavideCarvalho/nestjs-telescope/commit/7797a2a1554aff49bb59f5ca1b204974a7e04a41), [`6817fe6`](https://github.com/DavideCarvalho/nestjs-telescope/commit/6817fe62775b1ff847fdb1038d3298e7709569e0), [`20ceb87`](https://github.com/DavideCarvalho/nestjs-telescope/commit/20ceb878cd4495dfbc7a3c71d882ae216a633757), [`1dd4db0`](https://github.com/DavideCarvalho/nestjs-telescope/commit/1dd4db0f3cd46d04b35ac112343cfb424c2d3190), [`a9f517c`](https://github.com/DavideCarvalho/nestjs-telescope/commit/a9f517c076461aef55cfb90d072ec38427ace91b), [`9d8eb65`](https://github.com/DavideCarvalho/nestjs-telescope/commit/9d8eb6562a7584801d5aa8b74491091f0fade5f9), [`418f1f0`](https://github.com/DavideCarvalho/nestjs-telescope/commit/418f1f0421948b40b25f845441a716fa4c6655c2), [`e76980d`](https://github.com/DavideCarvalho/nestjs-telescope/commit/e76980ddd7ee740f1b337a422a98ca98d97a007e), [`80c8f97`](https://github.com/DavideCarvalho/nestjs-telescope/commit/80c8f9769c8ab9ee724635086740910bc4d44ea3), [`e14ac60`](https://github.com/DavideCarvalho/nestjs-telescope/commit/e14ac603551372fc3767c63a349c509582b5e6ab), [`6fa0946`](https://github.com/DavideCarvalho/nestjs-telescope/commit/6fa0946f5543868704864af2e32793eb448ac827), [`d507547`](https://github.com/DavideCarvalho/nestjs-telescope/commit/d507547df3c13e76e90b8a97c4e3e1d8aef25bd1), [`affd07e`](https://github.com/DavideCarvalho/nestjs-telescope/commit/affd07e4cb9ee85cfabaabed424833e8c638d04a), [`6a4d8d5`](https://github.com/DavideCarvalho/nestjs-telescope/commit/6a4d8d56321d3840fe64e646130ccfdafcfb1bdd), [`c1f1ec9`](https://github.com/DavideCarvalho/nestjs-telescope/commit/c1f1ec903d470d6b884924e2713de305b61b7481), [`cad6dae`](https://github.com/DavideCarvalho/nestjs-telescope/commit/cad6dae0dba4f22e476d78c23ce2f74f7f6848e4), [`c8596c8`](https://github.com/DavideCarvalho/nestjs-telescope/commit/c8596c85712880cb235e8cce059a1d93d339e9bd), [`c4222b1`](https://github.com/DavideCarvalho/nestjs-telescope/commit/c4222b16ef4c0fc9c61694eb67033f03369ff24e), [`de29d2f`](https://github.com/DavideCarvalho/nestjs-telescope/commit/de29d2f519b1f25bc702c9dcc737d99b4751c8c9), [`10a3bc2`](https://github.com/DavideCarvalho/nestjs-telescope/commit/10a3bc224f6e0b1a237e1e7631acad70493b4c12), [`abde392`](https://github.com/DavideCarvalho/nestjs-telescope/commit/abde39264effb31b0524cc4fa89a335276c8dccb), [`8ff32a2`](https://github.com/DavideCarvalho/nestjs-telescope/commit/8ff32a2cc95775224eea3377460d91674dfda47f), [`5f2eddd`](https://github.com/DavideCarvalho/nestjs-telescope/commit/5f2eddd0ed5d72bf1de323b45870d7ddcaf64349), [`b14a201`](https://github.com/DavideCarvalho/nestjs-telescope/commit/b14a20175eae3d3017e8cbc068d367a03f634175), [`a90ef56`](https://github.com/DavideCarvalho/nestjs-telescope/commit/a90ef569ba12484bece07d8de2045e13ff2ff528), [`593bcc8`](https://github.com/DavideCarvalho/nestjs-telescope/commit/593bcc85ad6558040c62ba66bd1e5e0cbe5a6ac7), [`7b6636b`](https://github.com/DavideCarvalho/nestjs-telescope/commit/7b6636b54438427cd53ea0cbedd186b77d807169), [`e64f35a`](https://github.com/DavideCarvalho/nestjs-telescope/commit/e64f35a1bb7cae15b2ef24404888463d04f81eef), [`4892ef6`](https://github.com/DavideCarvalho/nestjs-telescope/commit/4892ef61e45e5486d34c7ec82764e6767fe8233d)]:
  - @dudousxd/nestjs-telescope@1.0.0
