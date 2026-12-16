# @dudousxd/nestjs-telescope-bullmq

## 3.2.1

### Patch Changes

- [#220](https://github.com/DavideCarvalho/nestjs-telescope/pull/220) [`b90acd9`](https://github.com/DavideCarvalho/nestjs-telescope/commit/b90acd93e9ed27ab4825eb62cba6c50d3f7696dd) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Refresh dependencies to their latest versions and promote every package still at 0.x to 1.0.0.

## 3.2.0

### Minor Changes

- [#208](https://github.com/DavideCarvalho/nestjs-telescope/pull/208) [`c2da018`](https://github.com/DavideCarvalho/nestjs-telescope/commit/c2da0185348301b322c9904ee824dea7fb196e01) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Workers in the fleet. Every heartbeat carries a `role`: `web` for a process serving HTTP (`NestFactory.create`), a worker's name for one without an HTTP server (`createApplicationContext`, a microservice). A worker reports once it has run `fleet.workerAfter` (`30s`), so a short command never becomes an instance, and is named after what marked it (`markFleetWorker('name')`; the BullMQ watcher marks `bullmq`) or `worker`; `fleet.role` names it and reports at once, and `fleet.report: ['web']` keeps workers out. Workers go through the same lifecycle (`ready`, `draining` on shutdown or SIGTERM/SIGINT, `gone`), run their health checks without an HTTP route, and send no `url`.

  The fleet view gains `role` on instances, restart loops and `self`, and `roles` (counts per role, `web` first) per app; readiness reports the role. Restart loops are counted per host and role. `instances-up` counts web instances (an app with only workers counts its workers) and takes `role` (a worker's name, or `'*'`); the `instances` check state follows the same rule. A heartbeat without a role (an older tenant) is `web`; an older control plane ignores the field. The Fleet page shows a Role column and a role filter.

## 3.1.0

### Minor Changes

- [#204](https://github.com/DavideCarvalho/nestjs-telescope/pull/204) [`fc6c857`](https://github.com/DavideCarvalho/nestjs-telescope/commit/fc6c857c7443c825f5403493dff9ddae60d70e9a) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - With a core that has tracing across apps (`propagation`), a job added inside a trace carries it in its own `opts.telemetry.metadata` and the worker runs it in that trace, in whichever app it lives; the job entry names the dispatching span (`content.parentSpanId`). A queue with BullMQ `telemetry`, or a job that already carries a trace, is left alone. Inert with an older core.

## 3.0.1

### Patch Changes

- [#196](https://github.com/DavideCarvalho/nestjs-telescope/pull/196) [`afa6a43`](https://github.com/DavideCarvalho/nestjs-telescope/commit/afa6a43a90020308a9e20ff611b81333e3b2c17e) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Accept `@dudousxd/nestjs-telescope` 5: the peer range adds `^5.0.0` (otel's becomes `^4.2.0 || ^5.0.0`, published as written rather than through `workspace:^`). Nothing else changes; the bullmq and sqs READMEs document the live jobs route's new `filter[state]` / `after` / `first` wire.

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

## 1.13.1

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

## 1.13.0

### Minor Changes

- [#87](https://github.com/DavideCarvalho/nestjs-telescope/pull/87) [`643534b`](https://github.com/DavideCarvalho/nestjs-telescope/commit/643534b8bc980e78ce8f13614a9d534d67c72da7) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Fix a silent, total instrumentation failure: BullMQ jobs and `@nestjs/schedule` runs were never captured in a real app.

  Both watchers instrumented by replacing a method on the provider **prototype** during `register()`, which the registrar runs at `onApplicationBootstrap`. By then both frameworks have already captured the handler they will call forever — `@nestjs/bullmq` binds `instance['process']` at `BullRegistrar.onModuleInit`, and `ScheduleExplorer` closes over `instance[key]` at its own `onModuleInit`. Measured against real infrastructure: a real BullMQ worker processing a job produced **zero** telescope entries, and a real `@Cron` firing every second for ten seconds produced **zero**. Not just the exception — the `job`/`schedule` entry and the whole batch (trace) for that unit of work never happened. Importing Telescope before `ScheduleModule`, as the docs advised, did not change it.

  Both now instrument at a seam the framework actually calls, installed when the watcher is **constructed** — before `NestFactory.create`, and therefore before either explorer:

  - **BullMQ** hooks `ProcessorDecoratorService.decorate`, the framework's own processor-wrapping extension point, which sits on both the static branch (decorated once at `onModuleInit`) and the request-scoped branch (decorated per job). If the installed `@nestjs/bullmq` predates that seam, or the host replaced the provider, the watcher warns at boot with the version and falls back to re-pointing `worker.processFn`.
  - **`@nestjs/schedule`** hooks `ScheduleExplorer.wrapFunctionInTryCatchBlocks`, the last point at which the raw handler is still in the framework's hands — so Telescope sees the throw before the framework's own try/catch swallows it, and the decorators' `SCHEDULER_*` metadata (which decides whether a task is scheduled at all) is untouched.

  Each run now opens its own `queue`/`schedule` batch, entries recorded inside inherit its traceId, and a throw produces an `exception` entry in the same batch. Telescope failures still cannot change the host's behaviour: the handler always runs, its result and its throw pass through unchanged, and recording failures are swallowed.

  Tests now use the real trigger: a real BullMQ worker draining a real queue against a real Redis (`REDIS_URL`, else a throwaway docker container), and a real `@Cron`/`@Interval` fired by `ScheduleModule` itself. `bullmq-job.watcher.integration.spec.ts` also stops passing `connection: { url: REDIS_URL }` — ioredis has no such option, so it had been silently connecting to `localhost:6379`.

  No API change: the watchers are constructed and passed exactly as before, and the import-ordering advice for `ScheduleModule` is no longer needed.

## 1.12.0

### Minor Changes

- [#86](https://github.com/DavideCarvalho/nestjs-telescope/pull/86) [`0f27572`](https://github.com/DavideCarvalho/nestjs-telescope/commit/0f27572c68e66e10b8f8aefabf4c2cf7f8c77f2f) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Let a throw outside the Nest pipeline become a real `exception` entry.

  An `exception` entry had exactly one door: `TelescopeExceptionInterceptor`, a `NestInterceptor`. An
  interceptor runs on the Nest execution pipeline and nowhere else, so a BullMQ job body, a `@Cron`
  callback, a durable workflow step, an `@OnEvent` listener — every unit of work that a watcher already
  gives a batch — could throw and produce no exception at all. The failure survived as a
  `failureReason` string on that unit's own `job` entry: no family, so no `new-exception` alert, no AI
  diagnosis, and nothing in the exceptions view. A nightly cron that had been throwing for a week was
  visible only to whoever happened to open that one entry.

  The fix is not "let each watcher build an exception entry too". Three things have to stay identical
  across every door or the dashboard splits into parallel realities — the family hash, the 4xx
  control-flow policy, and the entry shape — so the decision and the record were extracted into one
  place that the interceptor, the service and every watcher call into.

  - **`exception-capture.ts`** (new, exported) holds `isExpectedHttpControlFlow`,
    `toExceptionRecordInput` and `captureException`. The interceptor now delegates to it and keeps its
    behaviour byte-for-byte; an e2e over a real HTTP app pins the family hash, the 403 skip and the
    `captureHttp4xx` escape hatch so the extraction cannot drift.
  - **`WatcherContext.recordException(error, details?)`** is the watcher-facing door, backed by the new
    `TelescopeService.recordException`. It records into whatever batch is active, so the exception
    correlates to the job or run it came from — one trace, not two. `details` carries the `context` and
    `tags` a watcher knows and a stack does not (which queue, which job id, which task), because off
    the request path there is no sibling `request` entry to read that from.
  - **The 4xx skip now covers every door.** Hosts re-use `NotFoundException` in services that both a
    controller and a worker call; without this a retrying queue could open a new family, page on-call
    and burn a diagnosis through the back door the front door was hardened against after exactly that
    incident.
  - **`TelescopeCrashCapture`** (the process-level `unhandledRejection`/`uncaughtException` hook) now
    builds its entry with the shared `toExceptionRecordInput` instead of its own copy, so a crash and a
    route throw of the same error stay one family by construction rather than by two functions agreeing.
    It deliberately does NOT go through the 4xx skip: a 4xx is expected control flow only while
    something is handling it, and a `NotFoundException` that reached `unhandledRejection` is a bug
    whatever its status says.
  - **BullMQ and schedule watchers** hand their caught error over before re-throwing it. Recording can
    never change the host's control flow: the original error still propagates untouched, and a failure
    inside the capture path is swallowed and logged (the `safeRecord` precedent), guarded both by
    `captureException` and by the watchers' own try/catch.

  Additive: `recordException` is declared optional on `WatcherContext` so hand-rolled contexts — the
  fixtures every watcher package keeps in its specs — still type-check against the new core. Core
  always supplies it. Out-of-repo watchers (`@dudousxd/nestjs-durable-telescope` and friends) opt in
  with a single `ctx.recordException?.(error, { context })` in the catch block they already have.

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

## 1.3.0

## 1.2.1

## 1.2.0

## 1.1.0

### Patch Changes

- Updated dependencies [[`c2423f3`](https://github.com/DavideCarvalho/nestjs-telescope/commit/c2423f330be3f9b92c0dbf2348220bf8740dab86), [`d8173d4`](https://github.com/DavideCarvalho/nestjs-telescope/commit/d8173d4c5d362814aa0fcdb0bfb35fd353b3d1a8), [`d200d15`](https://github.com/DavideCarvalho/nestjs-telescope/commit/d200d158f927e6a67396e594b32bfd0a0b3424e4), [`953ae12`](https://github.com/DavideCarvalho/nestjs-telescope/commit/953ae12fd35e42df3b806d6bbec6b49e3e3c71fb), [`4ceb884`](https://github.com/DavideCarvalho/nestjs-telescope/commit/4ceb8846b7307cf522d841c909d7eaf7fcb1aa4e), [`15e3e90`](https://github.com/DavideCarvalho/nestjs-telescope/commit/15e3e903d82616966342feeb966fbd44ad6a2631)]:
  - @dudousxd/nestjs-telescope@2.0.0

## 1.0.0

### Minor Changes

- [`73b50ad`](https://github.com/DavideCarvalho/nestjs-telescope/commit/73b50ad00193127271fdec36ad080d2858045922) - Add the BullMQ job watcher (`@dudousxd/nestjs-telescope-bullmq`). It discovers
  `@nestjs/bullmq` `WorkerHost` processors and wraps each job in a `'queue'` batch,
  capturing job outcome/duration/attempts and correlating the queries and
  exceptions a job emits to that job. Core now imports `DiscoveryModule` so
  discovery-based watchers can resolve `DiscoveryService`, and the canonical
  `JobContent` gains `id` and `maxAttempts`.

- [`a9f517c`](https://github.com/DavideCarvalho/nestjs-telescope/commit/a9f517c076461aef55cfb90d072ec38427ace91b) - Add gated queue **mutation** endpoints on top of the live-queue reads. The core
  controller now exposes `POST /telescope/api/queues/live/:driver/:queue/jobs/:id/:action`
  (`retry` / `remove` / `promote`) and `POST .../actions/:action` (`retry-all`,
  `redrive`), each carrying `:action` so a single `TelescopeActionGuard` authorizes
  them uniformly.

  Mutations are **default-deny**: they run behind a new `authorizeAction` option
  _in addition to_ the read `authorizer`, and the guard fails closed. Without an
  `authorizeAction` callback every mutation returns `403` — even for callers the
  read authorizer already trusts. `authorizeAction(ctx, { driver, queue, action,
jobId?, state? })` opts in; returning falsy or throwing denies.

  `BullMqQueueManager` implements `retry` / `remove` / `promote` / `retryAll`
  against the real BullMQ `Job.retry()` / `Job.remove()` / `Job.promote()` and
  `Queue.retryJobs()` APIs (`retryAll` returns the pre-action count for the state).
  `redrive` remains SQS-only and returns `405` on the bullmq driver.

- [`9d8eb65`](https://github.com/DavideCarvalho/nestjs-telescope/commit/9d8eb6562a7584801d5aa8b74491091f0fade5f9) - Let operators **enqueue (send) a new job/message** onto a queue from the dashboard.

  Core adds an optional `enqueue?(queue, payload, opts, ctx)` method to the
  `QueueManager` SPI and a new `POST /telescope/api/queues/live/:driver/:queue/enqueue`
  route. Unlike the other mutations it carries a JSON body (`{ name?, payload }`),
  so it lives on its own path rather than under `:action` — but it flows through the
  same default-deny `TelescopeActionGuard` as `retry` / `remove` / `redrive`: the
  guard recovers the `enqueue` action from the request path, so without an
  `authorizeAction` callback it returns `403`. The route returns `400` when the
  payload is absent and `404` when the driver is unknown or doesn't implement
  `enqueue`. `enqueue` is added to `QUEUE_ACTIONS` and advertised in the
  `/queues/live` `actionsByDriver` capabilities when a manager implements it.

  `BullMqQueueManager` implements `enqueue` via the real `Queue.add(name, data)`
  (defaulting the name to `manual`), returning the new job id.

  The UI gains an "Send message" form on the queue console — shown only when the
  selected driver advertises `enqueue` and mutations are enabled. It parses the
  payload textarea as JSON (invalid JSON surfaces inline without calling the API),
  posts via a new `queueEnqueue` client method, and on success confirms and
  refreshes the queue counts/jobs. A `403` surfaces inline as "Not authorized".

- [`418f1f0`](https://github.com/DavideCarvalho/nestjs-telescope/commit/418f1f0421948b40b25f845441a716fa4c6655c2) - Add a driver-agnostic live-queue read layer. Core gains the `QueueManager` SPI
  (`QueueManager`, `QueueManagerContext`, `QueueManagerRegistry`) and its DTO types
  (`QueueState`, `QueueCounts`, `QueueSummary`, `QueueJob`, `QueueJobDetail`,
  `JobPage`), wired through a `queueManagers` option on `TelescopeModule.forRoot`
  and surfaced as read endpoints under the existing authorizer:
  `GET /telescope/api/queues/live`, `…/live/:driver/:queue/counts`,
  `…/live/:driver/:queue/jobs?state=`, and `…/live/:driver/:queue/jobs/:id`.

  `@dudousxd/nestjs-telescope-bullmq` adds `BullMqQueueManager`, which discovers
  `@nestjs/bullmq` `Queue` instances via `DiscoveryService` (duck-typed, optional
  explicit allow-list) and reads them through the BullMQ `Queue` API to report
  live counts, the jobs in each list, and per-job detail. Job payloads are passed
  through core redaction before leaving the server. Reads only this phase — queue
  actions (retry/remove/promote/redrive) land in Phase 2.

- [`de29d2f`](https://github.com/DavideCarvalho/nestjs-telescope/commit/de29d2f519b1f25bc702c9dcc737d99b4751c8c9) - Add Horizon-style queue metrics. A new `GET /telescope/api/queues?window=1h`
  endpoint aggregates captured `job` entries into per-queue throughput, runtime
  and wait-time percentiles, and failure rate (`QueueMetricsService` +
  `aggregateQueueMetrics`). The BullMQ watcher now captures `waitMs`
  (`processedOn − enqueue`) on each job, and the canonical `JobContent` gains a
  `waitMs` field. `durationToMs` is extracted as a shared, exported util.

### Patch Changes

- Updated dependencies [[`73b50ad`](https://github.com/DavideCarvalho/nestjs-telescope/commit/73b50ad00193127271fdec36ad080d2858045922), [`9126bb0`](https://github.com/DavideCarvalho/nestjs-telescope/commit/9126bb04777cdaec6af3b0a1c5fe6f91d055ce82), [`1f00e62`](https://github.com/DavideCarvalho/nestjs-telescope/commit/1f00e62c8e60482b64251813680a5f866ef1619a), [`090cd1f`](https://github.com/DavideCarvalho/nestjs-telescope/commit/090cd1ff871dbe46c1c877a26f90496550b5304c), [`b7326b3`](https://github.com/DavideCarvalho/nestjs-telescope/commit/b7326b33d8d55b5f1ac5de4256f5e1980278699e), [`bfc0e26`](https://github.com/DavideCarvalho/nestjs-telescope/commit/bfc0e268388b5563d05c24e4de6ff99c74d1201a), [`7797a2a`](https://github.com/DavideCarvalho/nestjs-telescope/commit/7797a2a1554aff49bb59f5ca1b204974a7e04a41), [`6817fe6`](https://github.com/DavideCarvalho/nestjs-telescope/commit/6817fe62775b1ff847fdb1038d3298e7709569e0), [`20ceb87`](https://github.com/DavideCarvalho/nestjs-telescope/commit/20ceb878cd4495dfbc7a3c71d882ae216a633757), [`1dd4db0`](https://github.com/DavideCarvalho/nestjs-telescope/commit/1dd4db0f3cd46d04b35ac112343cfb424c2d3190), [`a9f517c`](https://github.com/DavideCarvalho/nestjs-telescope/commit/a9f517c076461aef55cfb90d072ec38427ace91b), [`9d8eb65`](https://github.com/DavideCarvalho/nestjs-telescope/commit/9d8eb6562a7584801d5aa8b74491091f0fade5f9), [`418f1f0`](https://github.com/DavideCarvalho/nestjs-telescope/commit/418f1f0421948b40b25f845441a716fa4c6655c2), [`e76980d`](https://github.com/DavideCarvalho/nestjs-telescope/commit/e76980ddd7ee740f1b337a422a98ca98d97a007e), [`80c8f97`](https://github.com/DavideCarvalho/nestjs-telescope/commit/80c8f9769c8ab9ee724635086740910bc4d44ea3), [`e14ac60`](https://github.com/DavideCarvalho/nestjs-telescope/commit/e14ac603551372fc3767c63a349c509582b5e6ab), [`6fa0946`](https://github.com/DavideCarvalho/nestjs-telescope/commit/6fa0946f5543868704864af2e32793eb448ac827), [`d507547`](https://github.com/DavideCarvalho/nestjs-telescope/commit/d507547df3c13e76e90b8a97c4e3e1d8aef25bd1), [`affd07e`](https://github.com/DavideCarvalho/nestjs-telescope/commit/affd07e4cb9ee85cfabaabed424833e8c638d04a), [`6a4d8d5`](https://github.com/DavideCarvalho/nestjs-telescope/commit/6a4d8d56321d3840fe64e646130ccfdafcfb1bdd), [`c1f1ec9`](https://github.com/DavideCarvalho/nestjs-telescope/commit/c1f1ec903d470d6b884924e2713de305b61b7481), [`cad6dae`](https://github.com/DavideCarvalho/nestjs-telescope/commit/cad6dae0dba4f22e476d78c23ce2f74f7f6848e4), [`c8596c8`](https://github.com/DavideCarvalho/nestjs-telescope/commit/c8596c85712880cb235e8cce059a1d93d339e9bd), [`c4222b1`](https://github.com/DavideCarvalho/nestjs-telescope/commit/c4222b16ef4c0fc9c61694eb67033f03369ff24e), [`de29d2f`](https://github.com/DavideCarvalho/nestjs-telescope/commit/de29d2f519b1f25bc702c9dcc737d99b4751c8c9), [`10a3bc2`](https://github.com/DavideCarvalho/nestjs-telescope/commit/10a3bc224f6e0b1a237e1e7631acad70493b4c12), [`abde392`](https://github.com/DavideCarvalho/nestjs-telescope/commit/abde39264effb31b0524cc4fa89a335276c8dccb), [`8ff32a2`](https://github.com/DavideCarvalho/nestjs-telescope/commit/8ff32a2cc95775224eea3377460d91674dfda47f), [`5f2eddd`](https://github.com/DavideCarvalho/nestjs-telescope/commit/5f2eddd0ed5d72bf1de323b45870d7ddcaf64349), [`b14a201`](https://github.com/DavideCarvalho/nestjs-telescope/commit/b14a20175eae3d3017e8cbc068d367a03f634175), [`a90ef56`](https://github.com/DavideCarvalho/nestjs-telescope/commit/a90ef569ba12484bece07d8de2045e13ff2ff528), [`593bcc8`](https://github.com/DavideCarvalho/nestjs-telescope/commit/593bcc85ad6558040c62ba66bd1e5e0cbe5a6ac7), [`7b6636b`](https://github.com/DavideCarvalho/nestjs-telescope/commit/7b6636b54438427cd53ea0cbedd186b77d807169), [`e64f35a`](https://github.com/DavideCarvalho/nestjs-telescope/commit/e64f35a1bb7cae15b2ef24404888463d04f81eef), [`4892ef6`](https://github.com/DavideCarvalho/nestjs-telescope/commit/4892ef61e45e5486d34c7ec82764e6767fe8233d)]:
  - @dudousxd/nestjs-telescope@1.0.0
