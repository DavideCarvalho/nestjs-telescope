# @dudousxd/nestjs-telescope

## 5.16.3

### Patch Changes

- [#232](https://github.com/DavideCarvalho/nestjs-telescope/pull/232) [`ad17686`](https://github.com/DavideCarvalho/nestjs-telescope/commit/ad1768649c2040547eb037143da95467728389ac) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Telescope costs the app less, and shutdown keeps what was recorded.
  
  - `enabled: false` leaves requests alone: no request middleware, no batch, no exception interceptor and no global record sinks. With `forRootAsync` or `telescopeRequestCapture()`, which learn `enabled` after the routes are built, the middleware returns at once.
  - Entry and batch ids are still UUIDv7, with their random bytes drawn in blocks instead of one system call per id. `uuid` is no longer a dependency.
  - The family hash and the text rules of `ignoreQueries` are computed once per SQL text (bounded), not once per execution.
  - Shutdown stores entries recorded while a flush was running, which were lost before, and waits for a pending retry. Entries the store refuses are counted in `droppedCount` and logged. A tenant's remote store likewise holds the process until its entries are sent, or counted as dropped, within `shutdownTimeoutMs`.
  - A batch for the control plane is serialized once, not once to measure it and again for each send.
  - SQLite: listing one family reads a page instead of sorting the whole family (`ix_te_family_created` replaces `ix_te_family` when the database is opened), and a prune batch no longer walks the entries of types kept longer.

## 5.16.2

### Patch Changes

- [#220](https://github.com/DavideCarvalho/nestjs-telescope/pull/220) [`b90acd9`](https://github.com/DavideCarvalho/nestjs-telescope/commit/b90acd93e9ed27ab4825eb62cba6c50d3f7696dd) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Refresh dependencies to their latest versions and promote every package still at 0.x to 1.0.0.

## 5.16.1

### Patch Changes

- [#219](https://github.com/DavideCarvalho/nestjs-telescope/pull/219) [`2c55b27`](https://github.com/DavideCarvalho/nestjs-telescope/commit/2c55b272e78f6145ed78f3037b34c6d99da97be4) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Accept `@nestjs/authorization` 1.0: the optional peer range is now `^0.1.0 || ^1.0.0`.

## 5.16.0

### Minor Changes

- [#216](https://github.com/DavideCarvalho/nestjs-telescope/pull/216) [`02ff597`](https://github.com/DavideCarvalho/nestjs-telescope/commit/02ff5979f7be4d4568c7e22e48996f94d9c6a745) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Alerts about an exception name the app that recorded it (its `app:` tag, else its sibling request's) instead of the server that evaluated the rule: on a control plane, a tenant's exception used to be reported as the control plane. The exception context carries `app` (`null` when untagged); the integrations' `App` and incident key use it ahead of `alerts.app`, and the Slack card adds an `App` field. An untagged exception behaves as before.

- [#216](https://github.com/DavideCarvalho/nestjs-telescope/pull/216) [`02ff597`](https://github.com/DavideCarvalho/nestjs-telescope/commit/02ff5979f7be4d4568c7e22e48996f94d9c6a745) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - "Slowest jobs" shows durable workflow steps, and its empty state tells the truth.

  - Pulse has a new `slowWork` list (with the `slowJobs` card): the slowest background work of the window by p95, with max, executions and failures, merging queue jobs (`job` entries, by family) and `@dudousxd/nestjs-durable` steps (`durable` entries whose family is `durable:step:<name>`, recorded by `@dudousxd/nestjs-durable-telescope` 0.13.0 and later), each labelled with its source. A failure is an entry tagged `failed`. `slowJobs` is unchanged.
  - The `families` aggregation takes an optional `countTag`, and each row then says how many of its entries carry it (`tagged`), so the failures come from the same `GROUP BY` (and a console view of one app keeps its store aggregation). SQLite, MikroORM (SQLite, PostgreSQL, MySQL), ClickHouse and the federated store implement it; the storage conformance suite checks it.
  - The Overview's "Slowest jobs" card lists both. With nothing to list it says "Not measured" only when neither `durable` nor a `job` watcher is on, and names both ways to turn one on; when durable is reporting it says no workflow step finished in the window, or that step timings need `@dudousxd/nestjs-durable-telescope` 0.13.0 when the window holds durable entries but no timed step.
  - `registerTenantWatchers()` / `getTenantWatchers()`: a control plane can name watchers it runs for its tenants (durable's watcher adds `durable`), and `GET meta` counts them on for every app in view.

## 5.15.0

### Minor Changes

- [#215](https://github.com/DavideCarvalho/nestjs-telescope/pull/215) [`4eaf535`](https://github.com/DavideCarvalho/nestjs-telescope/commit/4eaf535a885e7a3e60f139860c83f91aeb2532e2) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Knobs to record fewer entries on busy apps. Defaults are unchanged (everything is recorded).

  - `query.sampleRate` (0–1) keeps the queries of that fraction of traces, decided once per trace (or per request/job batch without one): a kept request keeps all of its queries, so its timeline and N+1 detection stay complete. `query.minMs` skips queries faster than the given ms. Queries tagged `slow` or `failed` are always recorded. `query.ignoreTables` drops statements on those tables (the first table a select reads, or the table an insert/update/delete writes; schema and quoting aside).
  - `cache.hitSampleRate` (0–1, per trace) samples cache hits; misses, writes, deletes and clears are always recorded. `cache.ignoreStores` and `cache.ignoreKeys` (prefix strings / RegExps) drop operations on those stores or keys.
  - `ignoreRequestPaths` (segment-boundary path prefixes / RegExps; blank strings are skipped) keeps the request middleware, and `telescopeRequestCapture`, from recording `request` entries for those paths. Queries made while serving them are still recorded.
  - Rates are validated at boot. A sampled-out query is reported to the OpenTelemetry span processor like any other sampled-out entry.

## 5.14.0

### Minor Changes

- [#214](https://github.com/DavideCarvalho/nestjs-telescope/pull/214) [`cefdabd`](https://github.com/DavideCarvalho/nestjs-telescope/commit/cefdabdacc2e5546a0e681b0e3ae76d82ddb6426) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - A federated console: `federation: { apps: { [name]: { storage, label? } } }` lets a central console read other apps' own telescope stores in place, instead of the apps shipping their entries to it. Each app is picked like a control plane's app (`?app=<name>`, `authorize` `apps` grants) and every read route answers from its store; "All apps" merges every store with the console's own (lists newest first with a per-store cursor, counts, Pulse and rollups summed). Writes, pruning, alerts and process-bound actions (replay, EXPLAIN, live queues, schedules) stay on the central app, and the UI says so on those pages. Composes with `topology: 'control-plane'`.

## 5.13.0

### Minor Changes

- [#213](https://github.com/DavideCarvalho/nestjs-telescope/pull/213) [`1c1f3cc`](https://github.com/DavideCarvalho/nestjs-telescope/commit/1c1f3cc2909df57ac985e81b649c765cca4c5d29) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Traces list by keyset.

  - `GET traces` no longer scans up to 50,000 entries of the window and groups them (a busy window came back `truncated`, with the traces at the cut partly counted, and nothing past the first page). It walks the entries newest-first only until it has the page's traces, asks for one more to know whether a next page exists (no second query, no count), then reads only those traces by `traceId`. On a 2.4M-entry PostgreSQL table (MikroORM), a 24-hour page takes about 50–70 ms at any depth instead of about 1.0–1.2 s for the only page there was.
  - The response keeps `{ data, scanned, truncated }` and gains `nextCursor` and `hasNext`; `after=<nextCursor>` reads the next page. The cursor carries the last trace shown, so a trace that becomes active again is not shown twice. `TracesService.getTraces({ windowMs, limit, cursor })`; an invalid cursor is a 400. Ties on the same millisecond are ordered by trace id. `scanned` counts the entries read for the page.
  - Trace rows show their request's "METHOD uri" label again on SQL stores (the content-less scan dropped it): the page's request entries are read by id.
  - The Traces page pages with **Older** / **Newer**.

## 5.12.0

### Minor Changes

- [#212](https://github.com/DavideCarvalho/nestjs-telescope/pull/212) [`0d13784`](https://github.com/DavideCarvalho/nestjs-telescope/commit/0d13784584244a2306710a92fc69536c647ae58a) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - A faster Overview, above all on a control plane.

  - `GET pulse` takes `cards=` (only those cards; the others come back empty and the reads they need are skipped) and `buckets=` (adds `timeseries`, the throughput over the window, from the read that counts it). `PulseService.getHealth(windowMs, { cards, buckets })`. The Overview makes one Pulse read with the cards it shows and its charts' 60 buckets, instead of a Pulse read plus a `GET timeseries` read of the same window.
  - A console view of one app (`?app=` on a control plane) or one organization now runs Pulse and the timeseries as the store's `GROUP BY`s for that tag, instead of scanning at most 50,000 entries of the window. Before, a busy app's 24-hour Overview covered only its newest entries (`truncated`); now it covers the whole window. On a 2.4M-row PostgreSQL table, a 1-hour `?app=` Overview went from about 490 ms to about 30 ms, a 24-hour one from about 2.2 s (truncated) to about 1.1 s (complete).
  - MikroORM: opt-in Overview indexes, `storage.createOverviewIndexes()` / `overviewIndexStatements(dialect)` (PostgreSQL builds them `CONCURRENTLY`, MySQL online), never at boot. The boot schema heal no longer drops indexes the entities do not declare, so they (and any index you added to `telescope_entries`) survive upgrades. On PostgreSQL 14+ the bucketed counts use `date_bin`.

## 5.11.0

### Minor Changes

- [#210](https://github.com/DavideCarvalho/nestjs-telescope/pull/210) [`6075b30`](https://github.com/DavideCarvalho/nestjs-telescope/commit/6075b3062a2cdcd2a81ed4af35228638f6e0690f) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Honest watcher state on a control plane. Every heartbeat now carries the watchers its process runs (`watchers`), and on a control plane `GET meta` lists the union of what the instances of the apps in view report (narrowed by `?app=` and the viewer's `apps` grant, plus the control plane's own when every app is in view) instead of the control plane's own list, which says nothing about the tenants whose entries are on screen. Before, a control plane without a `query` watcher hid the Queries nav item of tenants that record queries. When an app in view runs an older version that does not report its watchers, or the fleet is off (`fleet: false`), `watchers` is left out and the console claims nothing (every type shows). A standalone app is unchanged.

  `TelescopeMeta.watchers` becomes optional; `TelescopeService.enabledWatchers()` returns this process's list. The Overview's N+1 and Slowest jobs cards say "Not measured" when `meta.watchers` positively lacks the `query` / `job` watcher, instead of "None detected".

## 5.10.0

### Minor Changes

- [#209](https://github.com/DavideCarvalho/nestjs-telescope/pull/209) [`aca5638`](https://github.com/DavideCarvalho/nestjs-telescope/commit/aca5638dd27d7a8855ad15fc3c43cb9fafff633a) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - `transports.redis()` sends far fewer Redis commands. The control plane waits for new messages with `XREADGROUP ... BLOCK` (new `blockMs`, default 10 s) on a connection of its own (`client.duplicate()`, closed on stop), so a message is read as soon as it lands and an idle control plane sends about one read per `blockMs` (measured: 4 → 0.13 commands/s). A `client` without `duplicate()`, or `blockMs: 0`, polls every `pollMs` as before. Unacknowledged messages are taken over on start, after a failed read and every `reclaimIntervalMs` (default 30 s) instead of on every read, with one `XCLAIM` for all of them. The messages of one read are acknowledged with a single `XACK`, and messages every consumer group is done with are trimmed with `XTRIM MINID ~` every `trimIntervalMs` (default 30 s) when any was acknowledged. A tenant on the redis transport sends its buffer every 5 s instead of every second (new `sendIntervalMs`; `tenant.intervalMs` still overrides it), and a full batch is now sent at once on every transport. Transports can declare a `sendIntervalMs`.

### Patch Changes

- [#209](https://github.com/DavideCarvalho/nestjs-telescope/pull/209) [`aca5638`](https://github.com/DavideCarvalho/nestjs-telescope/commit/aca5638dd27d7a8855ad15fc3c43cb9fafff633a) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - The control plane's App picker lists an app another app relays entries for as soon as the relayed batch is stored, instead of after the next 5-minute refresh.

## 5.9.0

### Minor Changes

- [#208](https://github.com/DavideCarvalho/nestjs-telescope/pull/208) [`c2da018`](https://github.com/DavideCarvalho/nestjs-telescope/commit/c2da0185348301b322c9904ee824dea7fb196e01) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Workers in the fleet. Every heartbeat carries a `role`: `web` for a process serving HTTP (`NestFactory.create`), a worker's name for one without an HTTP server (`createApplicationContext`, a microservice). A worker reports once it has run `fleet.workerAfter` (`30s`), so a short command never becomes an instance, and is named after what marked it (`markFleetWorker('name')`; the BullMQ watcher marks `bullmq`) or `worker`; `fleet.role` names it and reports at once, and `fleet.report: ['web']` keeps workers out. Workers go through the same lifecycle (`ready`, `draining` on shutdown or SIGTERM/SIGINT, `gone`), run their health checks without an HTTP route, and send no `url`.

  The fleet view gains `role` on instances, restart loops and `self`, and `roles` (counts per role, `web` first) per app; readiness reports the role. Restart loops are counted per host and role. `instances-up` counts web instances (an app with only workers counts its workers) and takes `role` (a worker's name, or `'*'`); the `instances` check state follows the same rule. A heartbeat without a role (an older tenant) is `web`; an older control plane ignores the field. The Fleet page shows a Role column and a role filter.

## 5.8.0

### Minor Changes

- [#207](https://github.com/DavideCarvalho/nestjs-telescope/pull/207) [`9e57d60`](https://github.com/DavideCarvalho/nestjs-telescope/commit/9e57d604b4fac3324d2105961fff0122bd810c4d) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Relay entries for other apps, tag events with their app, and find the control plane lazily.

  - Relay: a token with `telescope:ingest:relay` (every app), `telescope:ingest:relay:<app>` (that app) or `telescope:*` may send entries tagged `app:<name>`; the control plane stores them as that app, tagged `via:<sender>`, deduped under the relayer and the app, never overwriting an entry it holds. Without the capability (including a token with no capabilities) nothing changes: the app is always the token's. Refused relays are counted per entry (`rejected`, logged); the ingest answer adds `relayed`/`rejected` only when a batch relayed. `via:` tags from senders are dropped. A tenant with `relay: true` tags its own entries `app:<partition>` (on the wire and in `local`) and sends relayed ones as they are.
  - Official channel watchers tag an entry `app:<name>` from the `app` of a diagnostics envelope, else from the payload's `app` (read structurally; no diagnostics version required).
  - `tenant.url` and `transports.http({ url })` accept a function (with an optional `refresh()`), called on the first send rather than at boot; a failed lookup keeps the entries buffered, and a send that cannot connect or gets a 404 looks the URL up again and resends once if it moved. Service discovery shares the lookup.

## 5.7.0

### Minor Changes

- [#206](https://github.com/DavideCarvalho/nestjs-telescope/pull/206) [`247e2e5`](https://github.com/DavideCarvalho/nestjs-telescope/commit/247e2e5520e1e33dea4eee7ebb7944cdf9ba9633) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Scale: Pulse and the timeseries aggregate in the store, the App picker stops counting tags, and polling queries can be ignored.

  - New optional storage method `aggregate(request)`: a few `GROUP BY`s (counts by type and time bucket, slowest entries, per-family stats with nearest-rank p50/p99, per-batch query families, per-user load). The SQLite, MikroORM (SQLite, MySQL/MariaDB, PostgreSQL) and ClickHouse stores implement it, so Pulse and the timeseries no longer page up to 50 000 entries into Node and are no longer truncated. Stores without it (Redis, in-memory, tiered, third-party), a tenant-scoped console view, or a store whose aggregation throws keep the scan, with the same results.
  - `GET <path>/api/apps` lists the apps from an index fed by the ingest and reconciled every five minutes with the fleet's instance registry (`TelescopeKnownApps`), instead of counting the `app:` tags of the whole table on every request. Only without a registry (`fleet: false`), or while it is empty, does it count the `app:` tags of the newest 50 000 entries, through the new optional `TagQuery.recent` (SQLite and in-memory honour it; MikroORM caps its existing 10 000-row window with it; the tiered store reads the hot tier only). `tags()` without `recent` (the tag browser) is unchanged. A console scoped to organizations still reads them through its view.
  - `ignoreQueries`: drop queries (polling and other noise) before they are recorded, by substring, RegExp or `(sql, content) => boolean`. The N+1 detector keeps working on the queries that are recorded.
  - Testing: the conformance suite checks `aggregate` against the scan; `describeStorageAggregation` runs that part alone.

## 5.6.0

### Minor Changes

- [#205](https://github.com/DavideCarvalho/nestjs-telescope/pull/205) [`1307b39`](https://github.com/DavideCarvalho/nestjs-telescope/commit/1307b39836fadbe9a8342be97fcd01805f87f263) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Service discovery: `httpService.get('http://billing/invoices/1')` (every `@nestjs/axios` `HttpService` in the app, found on its own; more instances through `discovery.axios`) and `fetch('http://billing/invoices/1')` reach the app named `billing`. Heartbeats carry the app's URL (`fleet.url`, default `APP_URL`). A control plane serves the map at `GET <path>/api/discovery` (long poll, scoped by the tenant token's `telescope:discovery[:<app>]` capabilities) and resolves names from it itself. A tenant reads it with no config, keeps a snapshot for when the control plane is down, and `discovery.apps` is a static map (a standalone app's directory, or a local override). The rewrite is composed onto Node's global `fetch` dispatcher (`.1` and `.2` slots), only touches single-label hosts that name an app, and is checked at startup. `strict`, `failFast`, `passthrough`, `nodeHttp` and `serverUrl` options. Other libraries read `{ resolve, appOf, subscribe }` from `globalThis[Symbol.for('@dudousxd/aviary:discovery')]`.

## 5.5.0

### Minor Changes

- [#204](https://github.com/DavideCarvalho/nestjs-telescope/pull/204) [`fc6c857`](https://github.com/DavideCarvalho/nestjs-telescope/commit/fc6c857c7443c825f5403493dff9ddae60d70e9a) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Tracing across apps. `propagation: { targets, incoming, nodeHttp, queue }` adds `traceparent` (and the caller's `tracestate`) to outgoing calls to the listed origins: every `@nestjs/axios` `HttpService` in the app (found on its own; more axios instances through `propagation.axios`), `fetch`, and `node:http` with `nodeHttp`, never twice, never on Telescope's own calls, and not at all while an OpenTelemetry propagator is registered. The request middleware continues an incoming `traceparent` (default on for a tenant and a control plane, and for any app that sets `propagation`); a standalone app that configures nothing is unchanged. Request entries name the caller's span (`content.parentSpanId`), so the waterfall nests a request under the call another app made. Waterfalls carry `apps` and a per-span `app`, trace summaries carry `apps`, and a viewer limited to some apps sees only their spans plus `hiddenSpans`. A global slot (`TELESCOPE_TRACING_KEY`) lets the BullMQ watcher carry the trace through jobs.

## 5.4.0

### Minor Changes

- [#203](https://github.com/DavideCarvalho/nestjs-telescope/pull/203) [`9d38c4f`](https://github.com/DavideCarvalho/nestjs-telescope/commit/9d38c4fd4118bf4ad82f65fcdac2c6337742e047) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Health checks, instance heartbeats and the fleet. `checks: [checks.redis({ client }), checks.terminus(name, fn), checks.custom(name, run)]` (cached, single-flight, timed out); `health: { probes: true }` mounts unauthenticated `GET <path>/api/probes/ready` (503 while a critical check is down or the instance drains) and `/live`. Every instance beats every 15 s (`fleet`: on for a control plane and a tenant, off for a standalone app unless `fleet: true`); a tenant's heartbeat rides its batches over every transport. `GET <path>/api/fleet` and the `telescope_get_fleet` MCP tool show per app the instances (up / starting / draining / gone), deploys with rollout progress, restart loops and failing checks with the exception families recorded since, scoped like every other read. New alert rules `instances-up`, `restart-loop`, `check-down` and `entries-dropped` raise and resolve per subject and take `severity` / `channels` like every rule (defaults: `critical` for instances-up and check-down, `error` for restart-loop, `warning` for entries-dropped); their clears are `status: 'resolved'` payloads, so the on-call / chat / email integrations close the incident keyed `telescope:<app>:<rule>[:<check>][:<host>]`, and payloads carry `fleet`. The fleet publishes its health-check states with `publishCheckStates()` (per app, plus an `instances` check), so `alerts.heartbeats`, `alerts.statusPages` and `uptimeHandler()` follow it.

## 5.3.0

### Minor Changes

- [#202](https://github.com/DavideCarvalho/nestjs-telescope/pull/202) [`9a0191e`](https://github.com/DavideCarvalho/nestjs-telescope/commit/9a0191ebe222e9528efab50690bd03b24dfee5c8) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Broker transports for tenant → control plane: `transports.bullmq({ connection, queue?, attempts? })` and `transports.redis({ connection | client, prefix? })`, set as `tenant.transport` on tenants and as `transport` on the control plane, which consumes the broker and keeps its HTTP ingest route (mixed fleets work, deduped across both). Every message is verified with `verifyTenant`, refused or poison messages are dead-lettered (BullMQ's failed set, `<prefix>:ingest:dead`), transient failures are retried. `bullmq` and `ioredis` are optional peers, loaded only when their driver is used.

## 5.2.0

### Minor Changes

- [#201](https://github.com/DavideCarvalho/nestjs-telescope/pull/201) [`792e5ef`](https://github.com/DavideCarvalho/nestjs-telescope/commit/792e5ef121ca07081d8b15a21ec2a73c4cfd29b2) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - One Telescope for many apps. New `topology` option: `'standalone'` (default, unchanged), `'control-plane'` (also stores the entries tenant apps send to `POST <path>/api/ingest`, tagged `app:<partition>` from the token checked by `verifyTenant`) and `'tenant'` (sends this app's entries to a control plane with `tenant: { url, partition, token }`, buffered, batched and retried; `tenant.local` keeps a local copy). `hmacTenantVerifier` / `signTenantToken` give a shared-secret token with no identity provider (same format as nestjs-durable's). `transports.http` is the default transport.

  The console gets an App dimension: `authorize` (and `authorizeByToken`) may grant `apps: '*' | string[]`, every read (entries, traces, metrics, Pulse, live tail, ⌘K search, MCP tools) follows it and `?app=`, global actions are refused to an app-limited viewer, and `GET <path>/api/apps` lists the apps with `apps.labels`. Inside an organization or app view, rollups are no longer read (they are not tagged), so latency percentiles come from the view's own entries. A throwing `authorize` hook is now logged with its stack.

## 5.1.0

### Minor Changes

- [#200](https://github.com/DavideCarvalho/nestjs-telescope/pull/200) [`3947914`](https://github.com/DavideCarvalho/nestjs-telescope/commit/39479148eded49534fa1e1972f32bf1ee3e4cc3e) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Alert integrations: on-call (`pagerDutyChannel`, `opsgenieChannel`, `betterStackIncidentChannel`, `incidentIoChannel`, `grafanaOnCallChannel`), chat (`discordChannel`, `teamsChannel`, `telegramChannel`, `googleChatChannel`) and `emailChannel` (bring your own nodemailer-style transport). Rules take `severity` and `channels`, channels take `minSeverity`, and an interval rule that stops firing sends one `resolved` notification to the channels that accept it, sharing an incident key with the trigger (`alerts.app` names the service). New `alerts.heartbeats` (healthchecks.io, Better Stack, Cronitor, Uptime Kuma, UptimeRobot, any URL), `alerts.statusPages` (Atlassian Statuspage, Instatus, Better Stack) and `uptimeHandler()` read check states from `alerts.checkStates` or `publishCheckStates()`. Slack, webhook and custom channels behave as before.

## 5.0.2

### Patch Changes

- [#197](https://github.com/DavideCarvalho/nestjs-telescope/pull/197) [`210d247`](https://github.com/DavideCarvalho/nestjs-telescope/commit/210d247521648ed219a4b635f37ebd96b9bc1d91) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - `GET entries` (and `GET profiles`) now answer `400 Malformed cursor in "after"` to a cursor the shared `decodeCursor` cannot read, as the list API spec says, instead of silently returning the first page; every bundled storage (memory, SQLite, MikroORM, Redis, ClickHouse, tiered/Parquet) makes its cursors with `encodeCursor`, so their cursors keep working. `decodeCursor` is now strict (only the exact `encodeCursor` output decodes). The forward-only lists' unknown-parameter 400 no longer names `before` / `last` as accepted. The storage conformance suite checks that `nextCursor` decodes with `decodeCursor`.

## 5.0.1

### Patch Changes

- [#194](https://github.com/DavideCarvalho/nestjs-telescope/pull/194) [`650b380`](https://github.com/DavideCarvalho/nestjs-telescope/commit/650b380001d80b9c24f919a8a2d7ed04d89a1fba) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - `anyAuthorize` keeps a `redirectTo` from any form. Before, when an earlier form answered `unauthenticated` without one (a guest with no token, in `anyAuthorize(authorizeByToken(...), SessionAuthorizer)`), the console answered a bare 401 and ignored a later form's redirect to the sign-in page.

## 5.0.0

### Major Changes

- [#196](https://github.com/DavideCarvalho/nestjs-telescope/pull/196) [`afa6a43`](https://github.com/DavideCarvalho/nestjs-telescope/commit/afa6a43a90020308a9e20ff611b81333e3b2c17e) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - **Breaking: every HTTP list endpoint moves to the Aviary list API, and telescope's own MCP endpoint is removed.**

  ### List endpoints

  One wire for every list: filters as `filter[field]=value`, cursor lists paged with `after` / `first` and answered as `{ data, meta: { nextCursor, prevCursor, hasNext, hasPrev } }`, offset lists with `page` / `size` answered as `{ data, meta: { total, perPage, currentPage, lastPage, firstPage } }`. The old parameters are not aliased: `limit`, `cursor`, `offset`, `prefix`, `dir`, a bare `?type=` / `?state=` and `filter.<col>` answer **400** with the parameter to use instead, as do any other parameter a list does not read (the console's `tenant` aside), an unknown filter field, an unsupported operator, a sort field outside the allow-list and a malformed cursor. A forward-only cursor list (entries, tags, jobs, profiles) always answers `prevCursor: null` and `hasPrev: false`.

  | Endpoint                                    | Before                                                                                                           | After                                                                                                                                                                                                    |
  | ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | `GET entries`                               | `?type=&tag=&familyHash=&batchId=&traceId=&search=&cursor=&limit=` (uncapped) → `{ data, nextCursor, partial? }` | `?filter[type]=&filter[tag]=&filter[familyHash]=&filter[batchId]=&filter[traceId]=&search=&after=&first=` (default 50, max 500) → `{ data, meta, partial? }`. Forward only: `before` / `last` are a 400. |
  | `GET tags`                                  | `?prefix=&search=&limit=&offset=` → `TagCount[]`                                                                 | `?filter[tag][startsWith]=&search=&after=&first=` (default 50, max 200) → `{ data, meta }`. A cursor list, not an offset one: the store pages tags in a stable order but cannot count them.              |
  | `GET queues/live/:driver/:queue/jobs`       | `?state=&cursor=&limit=` → `{ jobs, nextCursor, total: null }`                                                   | `?filter[state]=&after=&first=` (default 50, max 200) → `{ data, meta }`. The `QueueManager.listJobs({ cursor, limit })` SPI and its `JobPage` are unchanged; the route translates.                      |
  | `GET traces`                                | `?window=&limit=` → `{ traces, scanned, truncated }`                                                             | `?window=&size=` (default 50, max 500) → `{ data, scanned, truncated }`                                                                                                                                  |
  | `GET profiles`                              | `?limit=` → `{ data, nextCursor }` (with no way to send the cursor back)                                         | `?after=&first=` (default 50, max 200) → `{ data, meta }`: a real cursor list.                                                                                                                           |
  | `GET ext/:ext/data/:provider` (paged table) | `?page=&limit=&sort=col&dir=desc&filter.col=` → `{ rows, total, page, limit }`                                   | `?page=&size=&sort=-col&filter[col]=` (size max 500) → `{ data, meta }`. Sort and filter fields must be `sortable` / `filterable` columns of a table panel bound to the provider.                        |
  | `GET ai`                                    | `?limit=` (agent runs)                                                                                           | `?size=` (max 500)                                                                                                                                                                                       |

  The extension data-provider SPI does not change: `readTableQuery` still reads `page` / `limit` / `sort` + `dir` / `filter.<col>`, and a paged provider still returns `{ rows, total, page, limit }`. The route translates both ways, so providers shipped by other packages (durable, agent, media, official) keep working as they are. Non-table provider queries (`metric`, drill-downs, a panel's own `data.query`) pass through untouched. The old table keys are a 400 by the SPI's own namespacing: `filter.<col>` always, `limit` when the provider backs a paged table and `dir` when it backs a table with a sortable column (or whenever the request pages or sorts); for any other provider `limit` / `dir` are its own keys and pass through. The storage SPI (`get` → `{ data, nextCursor, partial? }`, `tags(prefix, { search, limit, offset })`) does not change either. The `telescope_*` MCP dev tools keep their `{ items, next }` contract.

  The shared list helpers (`parseCursorParams`, `parsePageParams`, `parseFilterParams`, `resolveSort`, `rejectUnknownParams`, `cursorPage`, `offsetPage`, `ListQueryError`) live in `src/nest/list-api.ts`, a verbatim copy of the Aviary canonical file.

  ### MCP endpoint removed

  Telescope's own MCP endpoint, `POST <path>/api/mcp`, is gone, with the `mcp`, `mcpAuthorize` and `mcpDecorators` options and the `TelescopeMcpController`, `TelescopeMcpServer`, `MCP_TOOLS`, `McpToolSpec`, `McpToolArgs`, `McpToolNotice` and `isMcpToolNotice` exports. Coding agents use the shared Aviary dev MCP endpoint, `/mcp/aviary` (`@dudousxd/nestjs-agent-mcp-server`), where telescope's `telescope_list_entries`, `telescope_get_entry`, `telescope_get_trace`, `telescope_get_waterfall`, `telescope_get_health` and `telescope_diagnose_exception` stay, gated by `authorize`. `summarizeEntry` is still exported.

  Before:

  ```ts
  TelescopeModule.forRoot({
    mcp: true,
    authorize: { policy: ConsolePolicy, ability: "view" },
    mcpAuthorize: authorizeByToken({ token: process.env.TELESCOPE_MCP_TOKEN }),
  });
  // claude mcp add --transport http telescope https://app.example.com/telescope/api/mcp
  ```

  After:

  ```ts
  TelescopeModule.forRoot({
    authorize: { policy: ConsolePolicy, ability: "view" },
  });
  AgentMcpServerModule.forRoot({
    /* … */
  }); // serves /mcp/aviary
  // claude mcp add --transport http aviary https://app.example.com/mcp/aviary
  ```

## 4.3.0

### Minor Changes

- [#195](https://github.com/DavideCarvalho/nestjs-telescope/pull/195) [`633da31`](https://github.com/DavideCarvalho/nestjs-telescope/commit/633da31c315028e79211444d20da3388a0dccf3b) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - The console moves onto the shared Aviary console kit: a sidebar shell (console switcher, MONITOR · Overview / Pulse / Exceptions, EXPLORE · Entries / Traces / AI / Profiles, OPERATIONS · Queues / Schedules, DASHBOARDS · the contributed ones, WATCHERS · one dot per entry type (folded), DATA · Exports / Prunes, signed-in user, light/dark toggle, sign-out), a topbar with the organization, the retention, the live / pause toggle and ⌘K, bundled Sora + JetBrains Mono (mono for data only, no more all-monospace shell), Tailwind 4 + React 19 inside the bundle, page headers, shaped skeletons, error boundaries and empty states, light mode on the kit's palette, and a phone-width drawer. Every page, route, deep link and the access-denied page are kept. The theme is now remembered under `aviary-telescope-theme` (a choice saved under `telescope-theme` is kept as the default).

  ⌘K lists Telescope's pages and entry types first, then searches each console on its own, streaming the groups in as they answer: `GET <path>/api/consoles/search?q=&console=<id>` answers for one console (`searchVisibleConsoles` takes the id as a new last argument). New `TelescopeUiModule.forRoot` / `forRootAsync` options feed the sidebar footer: `viewer: (request) => ({ label, email?, role? })` (default: `request.user` read structurally) and `signOut: '/path' | { href } | { action, csrfToken? } | false` (default: the `account.signOut` an account console announces on the Aviary consoles registry). `TelescopeUiController.index()` is now async and takes the request: a host subclass that overrides `index()` must make its override async too (`async index(request?): Promise<string>`). `isSameOriginPath` now rejects a backslash or control character anywhere in the path; `.woff` / `.woff2` assets are served with font content types. The published `/react` components keep their API and React 18/19 peer range; their class names follow the kit's tokens.

## 4.2.0

### Minor Changes

- [#191](https://github.com/DavideCarvalho/nestjs-telescope/pull/191) [`8d40ef6`](https://github.com/DavideCarvalho/nestjs-telescope/commit/8d40ef6c2c9f6e350f86f9881401accffb999294) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Global search across the Aviary consoles, and the switcher's probe marker. A console entry may now expose `search(context, q, limit)`. `GET <path>/api/consoles/search?q=` (behind the console's `authorize`) asks Telescope and every console the viewer may open, 300 ms and 5 same-origin hits each, and reports `partial: true` when one fails or times out. Telescope's own search (`telescopeConsoleSearch`) finds an entry by exact id and tags containing the text, inside the organizations the viewer's `authorize` grants. The command palette shows the hits next to its page shortcuts, and the brand menu gets **Search all consoles**. While the switcher runs other consoles' `authorize` or `search`, the request carries `aviaryProbe: true`. An auditing authorizer can skip those calls with `isConsoleProbe(context)`.

## 4.1.0

### Minor Changes

- [#190](https://github.com/DavideCarvalho/nestjs-telescope/pull/190) [`8218731`](https://github.com/DavideCarvalho/nestjs-telescope/commit/82187316a353f170a979d3f0939e77e85f2fb80f) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Extension row actions and dev tools. `TelescopeExtension.actions()` declares write actions and a table column's `action` puts a button on matching rows (`showWhen`, input filled from the row). The dashboard asks for confirmation, then calls `POST <path>/api/ext/:ext/actions/:action` with `{ confirmed: true, input }`. Like every console mutation it needs `mutations: true`, passes the console's `authorize`, is refused from one organization's view, and writes an audit line with the caller through the `TelescopeAudit` logger: the signed-in user (`request.user`, the user an `authorize: { policy, ability }` check got from `getUser`, or the session's user), else a hash of the bearer token, else `console-session` when `authorize` allowed the request, else `anonymous`. `TelescopeExtension.devTools()` adds tools next to telescope's own on the dev MCP endpoint, each served as `telescope_<name>`; a tool with an invalid name or shape, or a name already served, is left out with a warning so telescope's own tools are still served, and `action` tools are audited the same way. `/api/meta` now lists `actions` and `mutations`. The controller also resolves `ModuleRef` explicitly, so `ctx.moduleRef` is set in extension providers whatever the build's decorator metadata.

- [#190](https://github.com/DavideCarvalho/nestjs-telescope/pull/190) [`8218731`](https://github.com/DavideCarvalho/nestjs-telescope/commit/82187316a353f170a979d3f0939e77e85f2fb80f) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - The full tenancy contract of `@dudousxd/nestjs-context` 2.1, read structurally so older context versions keep working. Entries get one tenant tag per level of the active chain (`tenant:C` and `tenant:U` for unit U of clinic C), so a viewer of an organization also sees its sub-organizations' entries. The `tenancy` option takes `family` and `required`. With `required`, a console viewer with no tenant and no organizations granted by `authorize` gets the context's 403. Recording, and the console's own-tenant lookup for viewers who were granted organizations, never require one. The Organization picker labels organizations with the context's `tenancy.label`, else the slug, else the id.

## 4.0.0

### Major Changes

- [#188](https://github.com/DavideCarvalho/nestjs-telescope/pull/188) [`1242fd8`](https://github.com/DavideCarvalho/nestjs-telescope/commit/1242fd889bcdb43037b08ec781f04de1fa1a7440) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Require Node.js 24 or newer: `engines.node` is now `>=24` (was `>=20`). CI tests on Node 24 and 26. `@dudousxd/nestjs-telescope` depends on `better-sqlite3` 12.11.1 (was 11.10.0, which neither ships a prebuild for nor compiles on Node 26).

  Removed, with no replacement alias (see the docs' Upgrading page):

  - `@dudousxd/nestjs-telescope`: the `alerts.webhookUrl` option. Use `alerts.channels: [webhookChannel(url)]`, which sends the same payload. `alerts.channels` is now required.
  - `@dudousxd/nestjs-telescope-ui`: `BarChartCard`'s `onBarClick` prop (use `onSelect`), and the `chartTheme`, `tooltipContentStyle`, `tooltipLabelStyle`, `tooltipItemStyle` and `axisTickStyle` exports (`ChartContainer` and `ChartTooltipContent` style the charts). `TelescopeMeta`'s `tracesEnabled`, `ai`, `entryTypes`, `dashboards` and `profiling` are now required, as the server always sends them.

## 3.3.0

### Minor Changes

- [#187](https://github.com/DavideCarvalho/nestjs-telescope/pull/187) [`da6b8e7`](https://github.com/DavideCarvalho/nestjs-telescope/commit/da6b8e71f58a3af34a0bab53b7e54216db60ed5a) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Organizations as tenants (`@dudousxd/nestjs-context` tenancy). Off unless the context turns tenancy on; with it off, nothing changes.

  - New `tenancy` option: `'inherit'` (default, follows `ContextModule`'s `tenancy.enabled`), `false`, or `{ enabled, kinds, nullRows, tag }`.
  - With tenancy on, entries recorded for a tenant are tagged `tenant:<id>` from the context's tenant filter (honouring `kinds`), and `tenant:*` inside `Context.allTenants()`.
  - `authorize` may return `{ allowed: true, tenants: '*' | string[] }`. With tenancy on, the console shows a viewer the organizations granted, or their own organization when `tenants` is absent (none: an empty console). Every API call takes `?tenant=<id>`, kept within that scope; a `tenant` outside it answers empty and is logged. The MCP endpoint and the dev tools follow the same rule. Clearing, pruning, live queues and schedules, extension data and the Prometheus scrape are only for viewers of every organization.
  - AI diagnoses are cached and built per organization: a viewer of one organization only gets a diagnosis made from that organization's occurrences; a viewer of every organization reads the family's unscoped one. The SSE live feed only ticks for the viewer's organization. With tenancy off, both behave as before.
  - New `GET <path>/api/tenancy` and an "Organization" control in the dashboard header: a chip for one organization, a searchable picker for several or all ("All organizations" first). The client sends the page's `?tenant=` on every call (`tenant` option, `client.tenancy()`).
  - Exported: `ConsoleTenants`, `ConsoleTenantScope`, `resolveConsoleTenantScope`, `selectConsoleTenant` and `ConsoleTenancyInfo`, the console scope contract other Aviary consoles mirror.

## 3.2.0

### Minor Changes

- [#186](https://github.com/DavideCarvalho/nestjs-telescope/pull/186) [`c329ac5`](https://github.com/DavideCarvalho/nestjs-telescope/commit/c329ac51e4900a25a32892e15d788e9607c5ac18) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Telescope's tools on the Aviary dev MCP endpoint, and the console switcher.

  - `telescope_list_entries`, `telescope_get_entry`, `telescope_get_trace`, `telescope_get_waterfall`, `telescope_get_health` and (with AI diagnosis configured) `telescope_diagnose_exception` are served on the dev MCP endpoint of `@dudousxd/nestjs-agent-mcp-server`, gated by the console's `authorize`. On while the routes are mounted; `devTools: true` keeps them with `routes: false`, `devTools: false` turns them off. The standalone `<path>/api/mcp` endpoint is unchanged.
  - `TelescopeMcpServer` (with a public `call(name, args)`) and `MCP_TOOLS` are exported.
  - The sidebar brand becomes a menu of the other Aviary consoles the viewer may open, read from the new `GET <path>/api/consoles`.
  - `anyAuthorize(...forms)`: allowed when any `authorize` form allows.

## 3.1.0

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

## 3.0.0

### Major Changes

- [#183](https://github.com/DavideCarvalho/nestjs-telescope/pull/183) [`1a1d056`](https://github.com/DavideCarvalho/nestjs-telescope/commit/1a1d0560b680349d4e1ce142a61910ddebcb9ae2) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - One `authorize` option decides who may use the console.

  - `TelescopeModule.forRoot({ authorize })` covers the API, the live stream and the MCP endpoint; `mcpAuthorize` replaces it on MCP alone. `TelescopeUiModule.forRoot({ authorize })` covers the page and its assets, and `TelescopeOtelMetricsModule.forExporter(exporter, { authorize })` covers `GET /metrics`. With `forRootAsync`, `authorize` can come from the factory.
  - `authorize` takes a function `(ctx) => result`, an `@Injectable()` class implementing `ConsoleAuthorizer`, a lazy `() => import(...)`, `{ policy, ability }` for `@nestjs/authorization` (now an optional peer), or a gate name resolved by `@dudousxd/nestjs-authz`.
  - It returns `true`/`false`, `{ allowed }`, `{ allowed: false, reason: 'unauthenticated' }` or `{ redirectTo }`. Denials answer `403 { error: 'forbidden' }` or `401 { error: 'unauthenticated' }`; `redirectTo` gives a 302 for a page navigation and a 401 with `redirectTo` for an API call. A throw denies. A denied page navigation gets an "Access denied" page (403) or a "Sign in required" page (401).
  - New `authorizeByToken({ token })` checks `Authorization: Bearer <token>` in constant time, for coding agents on MCP and Prometheus on `/metrics`. `@UseConsoleAuthorize()` protects controllers you mount yourself with `routes: false`: with no argument it runs `TelescopeModule`'s `authorize`; list it above your authentication guard so that guard runs first. `ConsoleAuthorizeGuard` (or `ConsoleAuthorizeGuard.for({ authorize })`) and `ConsoleAuthorizeFilter` are the guard and the denial filter on their own.
  - The dashboard follows `redirectTo` from a 401 and shows an access-denied screen on a 403. `createTelescopeClient` takes an `onAccessDenied` callback.

  **Breaking:**

  - With no `authorize`, the console is open outside production and answers 403 to every request in production, with one warning at boot (also with `routes: false`). The production boot refusal ("refusing to mount undecorated routes with NODE_ENV=production") is removed, and `decorators` no longer count as protection on their own: keep authentication in `decorators` and move the authorization check to `authorize`.
  - `assertConsoleProtected`, `CONSOLE_DECORATORS_EXAMPLE` and `ConsoleProtectionHint` are removed.
  - otel: `requireProtectionInProduction` is removed. `/metrics` follows the console's rule, so it answers 403 in production until you set `authorize`. **If a Prometheus scraper reads `/metrics` without credentials today, it starts getting 403 after this upgrade:** set `authorize: authorizeByToken({ token: process.env.METRICS_TOKEN })` and give the scraper that bearer token, or `authorize: () => true` to keep `/metrics` open when the network already restricts it.

## 2.1.1

### Patch Changes

- [#182](https://github.com/DavideCarvalho/nestjs-telescope/pull/182) [`88da6e1`](https://github.com/DavideCarvalho/nestjs-telescope/commit/88da6e1d0fed6f5ed8a78bdd8dd87ce4b8a0fbba) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - `forRootAsync` follow-ups found testing `mcpDecorators` in real apps:

  - The static `path` now reaches the providers. Before, `forRootAsync({ path: 'ops/telescope', useFactory })` mounted the routes at `ops/telescope` while request capture and the UI kept the factory's `path` (or the default `telescope`), so the console's own calls were captured and assets resolved against the wrong base. A different `path` from the factory is logged and overridden.
  - `decorators`, `mcpDecorators`, `routes` and `imports` returned by the factory had no effect, silently (a returned `mcpDecorators` left MCP on `decorators`). The boot now logs a warning naming them.
  - MCP `initialize` reports the package's real version in `serverInfo` instead of `0.0.0`.
  - Docs: with `mcp` off the handler answers 404 only after your decorators (a refused caller gets their 401/403); how a global 401→redirect filter and a missing `WWW-Authenticate` header affect agent clients.

## 2.1.0

### Minor Changes

- [#181](https://github.com/DavideCarvalho/nestjs-telescope/pull/181) [`285e68f`](https://github.com/DavideCarvalho/nestjs-telescope/commit/285e68fb31a7e17c6531983a6c05ee7624d05d66) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - `mcpDecorators`: class decorators for the MCP route alone, in place of `decorators`. A coding agent sends `Authorization: Bearer <key>` while the dashboard sends a session cookie, so the MCP route can now take an `ApiKeyProvider` from `@nestjs/authentication` (`Authenticate({ providers: [TelescopeAgentKey] })`) while the API and live stream keep `decorators`. Leave it out and MCP takes `decorators` as before. `mcpDecorators: []` fails the boot with `NODE_ENV=production`, like an empty `decorators`. With `forRootAsync` it is a static top-level option. The MCP docs gain an end-to-end API-key recipe: the provider, issuing and revoking keys, and the Claude Code / `.mcp.json` setup.

## 2.0.1

### Patch Changes

- [#179](https://github.com/DavideCarvalho/nestjs-telescope/pull/179) [`3f6437a`](https://github.com/DavideCarvalho/nestjs-telescope/commit/3f6437ae527264cc5acbbd4be7c0b9ab060cfdc9) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Republish the 2.0 release as 2.0.1. The 2.0.0 versions on npm are an old accidental build from 2026-06-05 (deprecated at the time), so `changeset publish` skipped them as "already published" and `^2.0.0` installs that June build. 2.0.1 is the real 2.0: the first-party NestJS integration and route protection release, with no further changes.

## 2.0.0

### Major Changes

- [#178](https://github.com/DavideCarvalho/nestjs-telescope/pull/178) [`3222eae`](https://github.com/DavideCarvalho/nestjs-telescope/commit/3222eae574429a9807784ba413e8f0e43c3d98d3) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - **Breaking:** Telescope's routes are now protected only with NestJS's first-party tools, `@nestjs/authentication` and `@nestjs/authorization`, either with `decorators` on the mounted controllers or by mounting the routes yourself (`routes: false`). Every built-in access control is removed: `authorizer`, `guards`, `dashboardAuth` (the session cookie, the `/api/auth/*` controller `TelescopeAuthController`, the login / session modes, `revalidate`, `unauthenticatedPage`, and the exported cookie/session helpers), `TelescopeGuard` and its "open outside production, closed in production" default, `TelescopeActionGuard`, `authorizeAction`, `clientErrors.authorize`, the MCP Bearer token (`mcp: { token }`) and its dev-only check, and `meta.auth`.

  `decorators` puts class decorators on the console controllers the module mounts (API, SSE stream, MCP), e.g. `[UseGuards(AuthenticationGuard), Can(ConsolePolicy, 'view')]`; on `forRootAsync` it is a static top-level option. Every mounted controller is also marked open to `@nestjs/authorization`'s deny-by-default global `AuthorizationGuard` (the `Can.Anyone()` mark), and a `Can()` passed in `decorators` is still enforced. Each registration gets fresh controller subclasses, so decorators don't leak between registrations. `dynamicController` takes an optional `decorators` argument; `applyControllerDecorators` and `assertConsoleProtected` are exported.

  **Production rule:** with `NODE_ENV=production`, mounting the console with no `decorators` (an empty array counts as none) fails the boot with an error naming both ways to protect it. The rule only checks that decorators are present, not that they enforce anything: a no-op decorator or a `Can(...)` without `AuthorizationModule` installed passes and leaves the routes open, so pass decorators that actually reject. `routes: false` always boots; outside production an undecorated console mounts open. The rule also covers `@dudousxd/nestjs-telescope-ui`'s page; the otel `GET /metrics` scrape is outside it unless `requireProtectionInProduction: true`. The client-error beacon (`POST <path>/api/client-errors`) is public by design: it takes no `decorators` and is outside the rule.

  Features that used to ride on access control stay: `mutations: true` turns on queue actions, prune, replay and profiling-arm (off: 403, `meta.mutationsEnabled`), and `mcp: true` still enables the MCP endpoint (now 404 while off).

  Migration:

  - `authorizer` / `guards: [G]` → `decorators: [UseGuards(G), Can(Policy, 'view')]`, or `routes: false` + your own subclasses of `TelescopeController` / `StreamController`.
  - `dashboardAuth` → your app's own sign-in through `@nestjs/authentication`.
  - `authorizeAction` → `mutations: true`; for a stricter rule, override the mutation methods in your subclass with an extra `@Can(...)`.
  - `clientErrors.authorize` → `routes: false` + your own `ClientErrorController` subclass.
  - `mcp: { token }` → `mcp: true` + a Bearer strategy in `decorators`.
  - Production deployments must now pass `decorators` (or use `routes: false`), or the boot fails.

- [#178](https://github.com/DavideCarvalho/nestjs-telescope/pull/178) [`3222eae`](https://github.com/DavideCarvalho/nestjs-telescope/commit/3222eae574429a9807784ba413e8f0e43c3d98d3) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Add `routes: false` to `TelescopeModule.forRoot` / `forRootAsync` (static top-level on the async variant): the module mounts no controller and every provider keeps running, so you serve the routes from your own controllers, protected with `@Can(...)` / `@UseGuards(...)`. The module now exports what those controllers need (`TELESCOPE_OPTIONS`, `TELESCOPE_CONFIG`, `EntryEvents`, `TelescopePruner`, `AiUsageService`, `QueueManagerRegistry`, `ScheduleManagerRegistry` on top of the existing exports), and `StreamController` / `EntryEvents` are now exported from the package, so `@Controller('ops/telescope/api') class ConsoleApi extends TelescopeController {}` works. The exported controllers carry no guard of their own, so a subclass's decorators are its whole gate.

### Minor Changes

- [#178](https://github.com/DavideCarvalho/nestjs-telescope/pull/178) [`3222eae`](https://github.com/DavideCarvalho/nestjs-telescope/commit/3222eae574429a9807784ba413e8f0e43c3d98d3) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - `Watcher` gains an optional `unregister()`, called once on application shutdown for every watcher whose `register()` succeeded (a throw is logged and swallowed), so a watcher that subscribes to `diagnostics_channel` stops recording when its app closes. New `publishAgentObservation(observation)` hands an AI usage or run observation from a source other than the `aviary:agent:*` channels (such as `@nestjs/ai`, through `@dudousxd/nestjs-telescope-official`'s `telescopeAiUsage()`) to every `subscribeAgentObservations` listener, so the Prometheus AI metrics and the otel AI exporter count it.

## 1.31.1

### Patch Changes

- [#177](https://github.com/DavideCarvalho/nestjs-telescope/pull/177) [`f8fbfbc`](https://github.com/DavideCarvalho/nestjs-telescope/commit/f8fbfbc4c8dc763bb837e70aab6279971b2c8ef2) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Move to zod 4 for GHSA-mrhx-c7xc-m3w5, which has no patched 3.x. An app that overrode zod to 4 no longer loses the recorder defaults, which left a one-slot buffer and no flush interval.

## 1.31.0

### Minor Changes

- [#175](https://github.com/DavideCarvalho/nestjs-telescope/pull/175) [`a884482`](https://github.com/DavideCarvalho/nestjs-telescope/commit/a884482066c847c7dfbb24945f50c72ba5b92d51) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - AI usage and agent run timings are first-class.

  - **AI screen** (`#/ai`): spend over the window (total, platform and estimated shares, by feature, model and top payers, over time), agent runs with a queue / model / tools bar, steps, tool calls, cost, model and status, the slowest and most expensive runs, a per-step breakdown with links to the trace waterfall, and the calls nobody priced. Backed by `GET <path>/api/ai`, summarized from the `aviary:agent:*` entries `@dudousxd/nestjs-agent` 1.38.0+ (core 0.60.0+) records. An app on an older agent lib gets an empty state that says so.
  - **Metrics** `aviary_ai_cost_usd_total`, `aviary_ai_tokens_total`, `aviary_ai_audio_seconds_total`, `aviary_ai_requests_total` (counters, as Prometheus names them) and `aviary_agent_run_duration_ms`, `aviary_agent_run_queue_ms`, `aviary_agent_run_model_ms`, `aviary_agent_run_tools_ms`, `aviary_agent_tool_duration_ms` (histograms), read straight from the diagnostics channels. No actor, run or thread attributes.
  - `aiMetrics: { prometheus: true }` serves them at `GET <path>/api/metrics` (Prometheus text format) behind the API gate. Off by default.
  - `TelescopeAiMetricsExporter` (`-otel`) pushes them over OTLP/HTTP from a private `MeterProvider`, with its own endpoint. `@opentelemetry/sdk-metrics`, `@opentelemetry/exporter-metrics-otlp-http` and `@opentelemetry/resources` are optional, lazily loaded peers.
  - An importable Grafana dashboard ships at `@dudousxd/nestjs-telescope-otel/grafana/aviary-ai-dashboard.json`.
  - `StackedAreaChartCard` takes an optional `colors` map.

## 1.30.1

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

- [#173](https://github.com/DavideCarvalho/nestjs-telescope/pull/173) [`f3d72e5`](https://github.com/DavideCarvalho/nestjs-telescope/commit/f3d72e5f4b7cfe79560a3c7d059ad451ec22d827) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Redacting an entry's content allocates less. The bounded clone built a dotted path for every field
  and lowercased every key, even when no paths were configured to mask; paths are now only built when
  some are, and whether a key is masked is remembered (up to 4,096 keys per redaction spec). Fields are
  read with `Object.keys` instead of `Object.entries`. The output is the same; the clone runs 10–15%
  faster on durable-step and query content.

## 1.30.0

### Minor Changes

- [#165](https://github.com/DavideCarvalho/nestjs-telescope/pull/165) [`6a1ecea`](https://github.com/DavideCarvalho/nestjs-telescope/commit/6a1ecea013ea550167c362b69fcc74f27ec1c749) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - The archiver keeps up with a backlog, and says when it cannot

  - **A capped export resumes where it stopped.** When a type's archive hit `archive.maxBatchesPerCycle`, the next cycle started again from the newest doomed entries — so a backlog larger than one cycle handed the sink the same entries every cycle, never reached the oldest, and never deleted anything. The pruner now remembers the cutoff and cursor it stopped at, continues from there, and deletes under that cutoff once the export drains. Per process: a replica that takes over the prune lease starts its own export, which can repeat entries but never skips one.
  - **Archive-backlog warning.** When the entries still waiting are older than twice their type's retention window, the pruner logs `archive backlog for type "<type>"` once per streak, naming the knobs to raise. It is the signal the [tiered storage](https://davidecarvalho.github.io/aviary/docs/telescope) docs point at.

- [#165](https://github.com/DavideCarvalho/nestjs-telescope/pull/165) [`6a1ecea`](https://github.com/DavideCarvalho/nestjs-telescope/commit/6a1ecea013ea550167c362b69fcc74f27ec1c749) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - `Page` gains an optional `partial` flag, and the dashboard says when a listing is incomplete

  A store sets `partial: true` on a `get()` page when it answered from a subset of its data — a tiered store whose cold tier could not be read returns its hot entries this way instead of failing. The flag is additive (absent means complete), passes through `GET /entries`, `GET /profiles` and the MCP `list_entries` tool, and the entries list shows a non-blocking notice that older entries are unavailable while the rows it did get stay usable.

## 1.29.1

### Patch Changes

- [`1686777`](https://github.com/DavideCarvalho/nestjs-telescope/commit/168677792537841c712907e980dd8c7763a592ea) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Correct the file-path header comments in `query-family-hash.ts` and its spec, which still pointed at `packages/mikro-orm/src/` after the files moved to `packages/core/src/query/`.

## 1.29.0

### Minor Changes

- [`8d9f88f`](https://github.com/DavideCarvalho/nestjs-telescope/commit/8d9f88f0ef9653cf3e6cafdf47ceceecc4d2abef) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - The tag filter is a picker over what exists — searched and paged on the server

  It was a text box with suggestions bolted on: it showed nothing until you typed, asked the server for
  a **prefix** match, and then re-filtered and sliced the answer to ten in the browser. So it could
  only suggest tags whose first characters you already knew, and the ten it kept were the ten it
  happened to fetch.

  - **Focus opens it.** The list is the answer to "what can I filter by", and requiring a first
    character asks an operator to guess that answer before seeing it.
  - **`search` matches anywhere in the tag** and runs on the server, before the bound. A picker that
    narrowed its own fetched page could only ever find what the bound already let through — and on a
    deployment with real tag cardinality, the bound is precisely what hides the value being looked for.
  - **The list pages as it scrolls**, so the bound is a window rather than a ceiling.
  - Typing something the list does not offer still applies as typed. A bounded list has to stay
    escapable.

  `GET /tags` gains `search`, `limit` and `offset`; `StorageProvider.tags` gains an optional `TagQuery`
  and now promises an order (count descending, ties alphabetical) — an unordered listing cannot be
  paged, because page two would be cut from a different arrangement of the same rows. A provider that
  ignores the query stays correct: the controller re-applies the page, so a picker never renders more
  than it asked for.

## 1.28.1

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

## 1.28.0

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

### Patch Changes

- [`61ab000`](https://github.com/DavideCarvalho/nestjs-telescope/commit/61ab00007a12991031a7afc0023c4dd68a98c3e0) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Stop prune cycles from stacking on top of each other.

  `TelescopePruner` drove its cycles from a fire-and-forget `setInterval` with no
  in-flight guard, so a cycle that outran `prune.intervalMs` did not delay the next
  tick — it ran alongside it. On a large store each tick added one more concurrent
  `DELETE` over an overlapping row range, they blocked each other on row locks,
  every one got slower, and the backlog never drained. Seen in production as 25
  simultaneous prune deletes against one MySQL store, the oldest 63 minutes old.

  A scheduled tick that lands while a cycle is in flight is now dropped (nothing is
  lost: cutoffs are computed from `Date.now()` at the start of a cycle, so the next
  one that runs simply deletes at a fresher cutoff), and it logs one warning per
  overlap streak pointing at `prune.intervalMs` / `prune.after` / store indexing.
  `pruneNow()` now joins the cycle already running instead of starting a competing
  one, so repeated dashboard "Prune now" clicks cannot pile deletes onto a store
  that is already struggling.

  The guard is per-process. Replicas still prune independently against a shared
  store, so bounding a fleet to one pruner at a time remains the host application's
  job — a distributed lock, or configuring `prune` on only one role.

## 1.27.0

### Minor Changes

- [#84](https://github.com/DavideCarvalho/nestjs-telescope/pull/84) [`8dba55c`](https://github.com/DavideCarvalho/nestjs-telescope/commit/8dba55c08586a568547a91898e2219891066ea21) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - feat(core): opt-in capture of process-level crashes as `exception` entries

  Exception capture rode the Nest pipeline, so it only ever saw errors thrown out
  of a route handler. A promise rejected with nobody awaiting it, or a throw that
  escaped to the event loop from a timer or a stream callback, produced nothing at
  all: no entry, no exception family, no `new-exception` alert. The failures with
  the least observability were the ones that ended the process.

  `exceptions.processCrashes.enabled` (default `false`) records
  `process.on('unhandledRejection')` and `process.on('uncaughtException')` as
  ordinary `exception` entries, with the same family hash the interceptor uses, so
  a crash and a route-handler throw of the same error group together.

  It is opt-in because attaching an `uncaughtException` listener _suppresses_
  Node's default fatal exit, and a library must not change a host's crash
  semantics behind its back. `onCrash` states the contract: `'exit'` reproduces
  Node's default (stack to stderr, `process.exit(exitCode)`), `'passthrough'`
  records only and leaves the exit to whoever already owns it, and the default
  `'auto'` picks between them at bootstrap by counting pre-existing listeners —
  zero means nothing else was deciding and Node would have crashed, so Telescope
  crashes.

  The flush is raced against `flushTimeoutMs` (default 2s) on an unref'd timer
  rather than awaited, so a wedged storage provider delays a dying process by a
  bounded amount instead of hanging it, and a failure inside the recording path
  can never mask the original error. The active batch survives into the handler
  via `AsyncLocalStorage`, so a crash inside a request/job/cron tick inherits its
  `batchId`, `origin` and `traceId`; with no active batch it is recorded as
  explicitly `orphaned` rather than dropped. Registration is idempotent per
  process and `onModuleDestroy` removes the listeners.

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

## 1.26.0

### Minor Changes

- [#82](https://github.com/DavideCarvalho/nestjs-telescope/pull/82) [`d245d70`](https://github.com/DavideCarvalho/nestjs-telescope/commit/d245d7093fdb748fa398d6dd1c8b24d4110cbfbb) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Let a dashboard section declare `cols: 1` — the full-width row.

  A section renders as a fixed `grid-cols-N` grid, one panel per cell, with no `colSpan`, and `cols`
  only accepted `2 | 3 | 4`. So the widest panel a dashboard has — a table with ten or more columns —
  could not be given a row of its own. Declared in the narrowest grid available it still got half the
  viewport, scrolled sideways inside its own card, and left the cell beside it empty.

  That is not hypothetical: `@dudousxd/nestjs-durable-telescope` ships its eleven-column worker table
  as the only panel of a `cols: 2` section, which on a 1418px viewport rendered a 1406px table into a
  575px card with a hole next to it. There was no way to express the fix.

  Additive: `cols` gains `1`, existing values behave identically, and the grid needs no new responsive
  class for it — it is already `grid-cols-1` at every breakpoint, so a full-width row is the absence
  of an override rather than the presence of one.

## 1.25.0

### Minor Changes

- [#78](https://github.com/DavideCarvalho/nestjs-telescope/pull/78) [`5832622`](https://github.com/DavideCarvalho/nestjs-telescope/commit/58326225e99fa134997d85e5e81952d7d505ad1c) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Rebuild the chart cards on a vendored shadcn chart layer, and give them a legend, a brush and
  drill-down.

  Every chart in the console — the Overview throughput and by-type areas, the queues bars, the entry
  insights, and every chart-shaped extension panel — was hand-rolled Recharts: each card restated its
  own grid stroke, axis stroke, tick style and the three `contentStyle`/`labelStyle`/`itemStyle`
  objects that make up Recharts' single line of tooltip text. Series colours lived in two places, and
  chrome colours in seven.

  - **`src/react/ui/chart.tsx`** joins the vendored primitives: `ChartContainer`, `ChartTooltip`,
    `ChartTooltipContent`, `ChartLegend`, `ChartLegendContent` and the `ChartConfig` type, retuned to
    the Aviary tokens. Two departures from upstream shadcn, both deliberate: chart chrome is styled by
    selecting Recharts' own class names off the container (a stylesheet rule beats an SVG presentation
    attribute), and the per-series `--color-<key>` custom properties are set inline instead of through
    shadcn's `dangerouslySetInnerHTML` style tag — a config that can come from an extension-authored
    dashboard spec should not reach an HTML-injection-shaped API.
  - **`chart-theme.ts` is now the only place a series colour is decided**, and the chrome constants it
    used to export are deprecated rather than removed. Breakdown segments resolve through the same
    entry-type hues as everything else, so an `exception` segment is no longer amber in a donut and red
    in the chart beside it.
  - **Rich hover cards** everywhere: label row, one row per series with its own swatch, configured name
    and formatted value. Everything read out of a Recharts payload goes through runtime guards — a
    provider can return anything, and a tooltip rendering `[object Object]` is a bug nobody notices
    until it is in a screenshot.
  - **Clickable legends** on the multi-series charts: an entry toggles its series, which restacks the
    rest. With six entry types stacked, switching the big ones off is the only way to read the small
    ones. The entries are the vendored `Button` with `aria-pressed`, not bare `<button>`s.
  - **Brush on the timeseries charts**, so a long window can be narrowed in place. It appears once a
    series passes 24 points and can be forced either way with `brush`; below that it is a scrollbar for
    a page that already fits.
  - **Drill-down.** A chart-shaped panel that declares `drilldown: { param }` becomes clickable: the
    click sets one dashboard-wide selection, every panel re-resolves with that param merged onto its
    own `data.query`, and a chip in the header says what is filtered (clicking the same item again, or
    the chip's Clear, undoes it). A panel that declares no `drilldown` gets no click handler at all, so
    every dashboard shipping today behaves exactly as before. The cards themselves take a typed
    `onSelect(selection)` and know nothing about dashboards; `BarChartCard.onBarClick` still fires and
    is deprecated in favour of it.
  - Two bugs the rewrite surfaced: a `gauge` panel drew a full half-dial whatever it was reporting
    (with one datum and no explicit polar domain, Recharts scales the arc to the value itself), and a
    `distribution` panel's percentile chips pushed its chart out of the card by exactly their own
    height.

- [#77](https://github.com/DavideCarvalho/nestjs-telescope/pull/77) [`b330bfc`](https://github.com/DavideCarvalho/nestjs-telescope/commit/b330bfce9b025dc5bfe1c695eaaeeea80b007f82) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Rebuild the extension-dashboard `table` panel on TanStack Table v9, and give it server-side sort
  and filter.

  A table panel could only ever be read. Sorting it was not an oversight so much as an unanswered
  question: the panel holds the one page its provider returned, so a sort added in the browser would
  have ordered 50 rows out of 50,000 and presented the result as "the slowest runs" — a control that
  is wrong precisely when someone is relying on it. The answer here is that the choice goes back to
  the provider, which is the only party that can see the whole result set.

  **The new SPI** (additive; existing panels and providers are untouched). A column opts in:

  ```ts
  columns: [
    { key: "runId", label: "Run", filterable: true },
    { key: "duration", label: "Duration", sortable: true },
    { key: "worker", label: "Worker", hideable: true },
  ];
  ```

  - `sortable` — the header becomes a button cycling ascending → descending → unsorted, and the
    provider is re-resolved with `sort=<key>` + `dir=asc|desc` (both absent when unsorted).
  - `filterable` — a filter box appears under the header, committed on Enter or blur, sent as
    `filter.<key>=<text>`. Namespaced because a panel scoped to `{ status: 'running' }` carrying a
    filterable `status` column is an ordinary combination, and unprefixed one would silently
    overwrite the other.
  - `hideable` — the column joins the panel's **Columns** menu. Display-only; it never reaches the
    provider, and the menu is absent entirely when no column opts in.

  Providers read the state with the new `readTableQuery(query)` from `@dudousxd/nestjs-telescope`,
  which returns `{ page?, limit?, sort?: { key, dir }, filters }`. Reading it by hand is the trap it
  exists to close: every value arrives as a **string** off the URL, so `query.page > 1` is silently
  `false` for `'2'`, and `?page=banana` reaches a `LIMIT` clause as `NaN`. It also drops an emptied
  filter box (`filter.status=` means _no_ filter, not "match the empty string") and reads an
  unrecognized direction as ascending.

  Backward compatibility is the point, not a footnote: a provider that ignores the new params behaves
  exactly as before, and a panel whose columns declare none of the three flags renders the identical
  table — no header buttons, no filter row, no column menu, and the byte-identical query on the wire.
  The query builder returns the panel's own `data.query` _by identity_ when there is nothing to merge,
  so existing dashboards do not even move to a new React Query cache key.

  - **v9's explicit feature model.** `table-features.ts` is the package's only module that imports
    `@tanstack/react-table`; everything else consumes the hook, `flexRender` and the pre-bound types
    through it. v9 installs a feature's state and instance methods only when it is registered, and an
    unregistered feature is not an error — the method is simply gone, which at the call site is
    indistinguishable from "removed in v9". A contract spec asserts every API the table actually calls.
  - **No client row models are registered**, deliberately. `createSortedRowModel` and friends would
    re-do server-side work over the single page in hand, which is the exact failure this change exists
    to avoid. `rowPaginationFeature` and `columnSizingFeature` are left out too — the pager is driven
    by what the provider returned, and column sizing would default every column of every dashboard to
    a fixed 150px.
  - **A paged table's rows now scroll under a pinned header**, capped at 28rem. A 50-row page was
    otherwise a ~1,500px card that pushed every panel below it off screen, and by row 40 the column
    labels were long gone. A short page never reaches the cap and is unchanged.
  - The vendored `Table` primitive gains `containerClassName`. That wrapper div is already a scroll
    container, so it is the element a sticky header positions against — a `max-h-*` applied anywhere
    further out gives a scrolling ancestor the sticky cells cannot see.
  - `@tanstack/react-table` is declared as an optional peer dependency, alongside `recharts` and
    `@tanstack/react-query`: the bundled SPA carries its own copy, so only a host composing these
    React components itself needs to install it.

## 1.24.0

### Minor Changes

- [#61](https://github.com/DavideCarvalho/nestjs-telescope/pull/61) [`c3ee743`](https://github.com/DavideCarvalho/nestjs-telescope/commit/c3ee743fd7c51b34dcc2b349d07659ce9d5d7cbe) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - **`dashboardAuth.unauthenticatedPage` — hosts can now render the dashboard's unauthenticated page themselves.**

  Under Mode A, a visitor navigating straight to `/telescope` with no cookie got the SPA shell, which
  then rendered the built-in auth screen: _"open this console from your application."_ Deliberately
  generic, because the library cannot know who hosts it — it can't name the host's launcher, link to
  it, or look like the rest of the host's product.

  ```ts
  const dashboardAuth = {
    secret: process.env.TELESCOPE_AUTH_SECRET,
    session: (request) => resolveAdmin(request),
    unauthenticatedPage: ({ request, response, basePath }) => {
      (response as Response)
        .status(401)
        .render("console-locked", { returnTo: basePath });
    },
  };

  TelescopeModule.forRoot({ enabled: true, dashboardAuth });
  TelescopeUiModule.forRoot({ dashboardAuth }); // <- also here; see below
  ```

  Telescope's auth screen is a React component inside the published bundle — there is no
  server-rendered page to replace. So the hook gates the **SPA shell route**: the session is checked
  before the shell is served, which also means the bundle no longer loads at all for a visitor with no
  session. Hashed assets stay ungated; they carry no data.

  **`TelescopeUiModule` gains a `dashboardAuth` option, and it must be given the same config.**
  `TelescopeModule` (core) gates the JSON API; `TelescopeUiModule` serves the HTML, so it is the only
  one that can replace that page — the same independence the two modules' `guards` options already
  have. Setting `unauthenticatedPage` on core alone changes nothing a visitor sees. Only `secret`, the
  configured modes and `unauthenticatedPage` are read there; minting and renewal stay core's job.

  **Mode-A-only by design.** With `login` configured the hook is ignored: under Mode B the login form
  the visitor needs is _inside_ the bundle this page would replace, so gating the shell would lock a
  Mode B host out of its own dashboard.

  Fail-closed by construction: it only runs when the request carries no valid session cookie (a cookie
  signed with another secret does not count), and every data route stays behind `TelescopeGuard`
  regardless. A hook that throws, or returns without writing, logs one warning and serves the SPA
  rather than hanging the request or turning a navigation into a `500`.

  The UI shell route became non-passthrough `@Res()` so the host can own the response; its
  `Content-Type`/`Cache-Control` moved from decorators into a new `sendHtml` helper, unchanged. Core
  additionally exports `sendHtml` / `responseAlreadyWritten`.

  Fully backward compatible — omit the option and the shell is served exactly as before, with no
  session check on that route at all.

## 1.23.0

### Minor Changes

- [#57](https://github.com/DavideCarvalho/nestjs-telescope/pull/57) [`c9f264b`](https://github.com/DavideCarvalho/nestjs-telescope/commit/c9f264b3007859959d735a1bfdfe16f593f2b564) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Add an optional `dashboardAuth.revalidate` hook so a renewed dashboard session re-checks the user.

  The sliding renewal that keeps an active dashboard tab logged in (re-issuing the cookie once it's past 50% of its TTL) never consulted the host, so a deactivated or demoted operator kept dashboard access for as long as the tab stayed open.

  - `dashboardAuth.revalidate?: (session: TelescopeSessionUser) => Promise<boolean> | boolean` — runs on the renewal path (at most once per `ttl/2` per session), receiving the already-minted session. Returning `false`, or throwing, clears the cookie and 401s in place — the same treatment as an absent cookie.
  - Distinct from `session`/`login`: those hooks mint a session from a fresh request (which the dashboard's own XHRs don't carry host credentials for); `revalidate` only re-checks a session that already exists. It cannot mint one, so it does not count toward the "at least one of `session`/`login`" boot check and never appears in `modes`.
  - Not immediate revocation: since it only runs on the renewal path, a demoted or deactivated operator can keep dashboard access for up to `ttl/2` after the change lands on the host side — 4 hours at the default 8h TTL.
  - No `revalidate` configured: renewal behaves exactly as before.

## 1.22.0

### Minor Changes

- [`579ac06`](https://github.com/DavideCarvalho/nestjs-telescope/commit/579ac069a42345866333216626556eae2cbd0e22) - Stop big component stacks from silently evicting client-exception enrichment (IP/geo/URL/user-agent), and add per-entry-type redaction budgets.

  Two related changes to how `client_exception` content survives the Recorder's content-byte budget (`redact.maxContentBytes`):

  - **Reorder client-error content so enrichment leads.** The budget walks content keys in insertion order and drops every key once the budget is exhausted. A deep React error boundary produces a `componentStack` of many KB, which — placed before `url`/`userAgent`/`clientIp` — starved those short fields out of the entry. The server-derived `clientIp` was last, so it was the first casualty: no IP meant no `geoLookup`, so the Slack alert lost its Client IP **and** Location (plus URL and User agent) on exactly the errors with the largest stacks. Client-error content now orders `clientIp`, then the short enrichment fields, with `stack`/`componentStack` **last** — so the budget only ever truncates the stacks it's meant to.
  - **New `redact.perType` option.** Numeric bounds (`maxContentBytes`, `maxDepth`, `maxStringLength`, `maxArrayLength`, `maxNodes`) can now be overridden per entry `type`, e.g. `redact: { maxContentBytes: 4096, perType: { exception: { maxContentBytes: 16384 }, client_exception: { maxContentBytes: 16384 } } }`. This lets rare, high-value exception entries keep their full stacks without loosening the OOM guard on high-volume request/query/cache entries. Masking (`keys`/`paths`) stays global. Exported type: `RedactBounds`.

## 1.21.0

### Minor Changes

- [#54](https://github.com/DavideCarvalho/nestjs-telescope/pull/54) [`356539f`](https://github.com/DavideCarvalho/nestjs-telescope/commit/356539f1a2fa5fb5fb743809ed74d8b1d509350f) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Add `isNew` to exception alert context + a New/Recurring header badge. Exception alerts now carry `isNew` (true on a family's first occurrence in the window, `occurrences === 1`), and the Slack card badges the header `🆕 New` vs `🔁 Recurring` so on-call can gauge urgency at a glance — a brand-new error vs one that keeps recurring.

## 1.20.1

### Patch Changes

- [#52](https://github.com/DavideCarvalho/nestjs-telescope/pull/52) [`95e4ca6`](https://github.com/DavideCarvalho/nestjs-telescope/commit/95e4ca67ebc5ee090f515d9602d902705cfdca9a) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Fix exception Slack alerts being rejected as `invalid_blocks` when fully enriched. A server exception carrying instance + observed + error + route + user-agent + referer + duration + user + client IP + location + occurrences produces 11 context fields, but Slack caps a `section` block's `fields` at 10 and rejects the whole message. The context fields now spread across as many section blocks as needed instead of overflowing one.

## 1.20.0

### Minor Changes

- [#50](https://github.com/DavideCarvalho/nestjs-telescope/pull/50) [`d11295d`](https://github.com/DavideCarvalho/nestjs-telescope/commit/d11295dbe5dfa15c246773e2819f43c2e1b5b3f8) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Richer exception alerts + a new `every-exception` rule.

  **Client IP + geo.** `new-exception`/`every-exception` alerts now carry the originating **client IP** — `request.ip` (first `x-forwarded-for` hop) for a server exception, and the server-filled `clientIp` for a browser-reported `client_exception` (never sourced from an untrusted body). It was already stored on the entry but dropped when the alert context was built. A new optional `alerts.geoLookup` hook resolves that IP to a coarse `{ city?, region?, country?, countryCode? }` location, rendered as a **Location** field — the lib ships no geo database, so the host owns the lookup and its caching.

  **More context on the card.** The alert now surfaces the request **`referer`** and, for server exceptions, the **user-agent** (previously only present for client exceptions), plus the React **`componentStack`** and free-form **`extra`** bag for browser-reported errors that carry them. All are additive fields on `ExceptionAlertContext` and additive blocks in the Slack formatter.

  **New `every-exception` rule.** Fires for **every** exception (server + `client_exception`), not just brand-new families — parity with a "notify on every error" setup. Still rate-limited by the shared `cooldown` per family (independent clock from `new-exception`); set `cooldown: '0s'` for a fully uncollapsed stream. Its optional `window` counts occurrences shown on the alert (default `1h`) and does not gate firing.

  Fully backward compatible: every existing `AlertPayload`/`ExceptionAlertContext` field is unchanged; the new fields and rule are purely additive.

## 1.19.1

### Patch Changes

- [`c07d42a`](https://github.com/DavideCarvalho/nestjs-telescope/commit/c07d42a756e77b54ec92db4249ec060d9556e21c) - Docs + regression tests confirming `dashboardAuth`'s `login` hook already receives the submitted password verbatim end-to-end — including an empty string, since the built-in login screen never marks the field `required` and the auth controller only checks it's a string, not a non-empty one. No code path was blocking empty passwords; this closes the gap for hosts whose `login` hook gates on username alone (e.g. email must be an active admin) and deliberately ignores the password. Documented the pass-through in the `dashboardAuth` reference and added tests asserting: the hook is called with `''`, a hook rejecting an empty password still uniform-fails with `401`, and a hook accepting one mints the session.

## 1.19.0

### Minor Changes

- [`46f6bd4`](https://github.com/DavideCarvalho/nestjs-telescope/commit/46f6bd491c962f694ed41066f47da4da29671c3f) - First-class `guards` (+ `imports`) options for the Telescope console, mirroring `@dudousxd/nestjs-agent`'s dashboard module: `TelescopeModule.forRoot`/`forRootAsync` and `TelescopeUiModule.forRoot`/`forRootAsync` now accept `guards: Array<Type<CanActivate> | CanActivate>` fronting the console's controllers, plus `imports` resolving a class guard's own dependencies.

  This closes the auth seam for hosts with header-only auth: a full-page navigation to the dashboard carries no `Authorization` header, so there was previously no way to hang a cookie/session guard on the page itself. Pass the SAME `guards` (and `imports`) to both modules — they're independent options in separate packages. On core, `guards` **appends** to (never replaces) the existing `TelescopeGuard` gate (`authorizer` / `dashboardAuth` / dev-open-prod-closed default); on `-ui`, `TelescopeUiController` had no guard of its own, so it's a plain replace. See the new "Securing the console with your own guards" docs section.

## 1.18.1

### Patch Changes

- [`126a280`](https://github.com/DavideCarvalho/nestjs-telescope/commit/126a280ada269c306371e2b621942d53b5951761) - Trace waterfall: diagnostics span entries now render a meaningful `lib:event` label (e.g. `agent:llm.turn`) instead of falling back to the bare entry type ("diagnostic").

## 1.18.0

### Minor Changes

- [`dbaf8d2`](https://github.com/DavideCarvalho/nestjs-telescope/commit/dbaf8d2c00c08bc03c8df874cabc0c48741d712f) - Ext-dashboard tables paginate: a table panel may declare `paged: true` — the renderer adds
  prev/next + "Page X of Y" and re-resolves the provider with `query.page`/`query.limit`, expecting
  `{ rows, total, page, limit }`. Non-paged tables are byte-identical. `LinkSpec` documents the two
  href conventions (in-app hash routes — including the trace view at `#/traces/{traceId}` — vs host
  console paths); hash hrefs already navigate in-app.

## 1.17.0

### Minor Changes

- [`dd60ad9`](https://github.com/DavideCarvalho/nestjs-telescope/commit/dd60ad9073f02b0a9cc13fa3a396f1dfb7769772) - `RecordInput.traceId` — integrations that already know their trace correlation (e.g. a diagnostics
  span envelope whose traceId is the originating run's id) can state it explicitly; it wins over the
  ambient OTel/context-accessor stamping, which remains the default when absent. This is what lets
  lib-emitted spans land on the Entry column `TracesService.getWaterfall(traceId)` queries — the
  missing half of rendering non-OTel span pipelines in the TRACES tab.

## 1.16.1

### Patch Changes

- [`8af44cc`](https://github.com/DavideCarvalho/nestjs-telescope/commit/8af44ccc5aa1c189929406d2382319f02b6ce591) - De-dupe the `/meta` watcher list. An extension that ships a watcher whose `type` equals its declared
  entry-type id (durable/agent/diagnostics) landed in that list twice — once from `registered`, once
  from `extensionTypes` — so the dashboard rendered a duplicate nav tab and the boot log double-counted
  it. The list is now a `Set` (first-seen order preserved). Registration itself was always single;
  only the surfaced list was affected.

## 1.16.0

### Minor Changes

- [#37](https://github.com/DavideCarvalho/nestjs-telescope/pull/37) [`3969c33`](https://github.com/DavideCarvalho/nestjs-telescope/commit/3969c338dd6c360fb08bb68e6b279f06cdf7ab77) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Add a pre-record request-body capture gate, `requestCapture` on
  `TelescopeModuleOptions`, plus a typed `TelescopeHttpRequest` for hook
  signatures that previously took `request: unknown`.

  **`requestCapture`**: `TelescopeRequestMiddleware` used to hand the raw,
  already-decoded request body straight to `TelescopeService.record()`, so a
  multi-MB JSON/string body always paid for the recorder's synchronous
  redaction walk before its bounds could kick in. `requestCapture` gates the
  body BEFORE `record()` ever sees it — the walk never runs over a skipped
  body:

  - `maxBodyBytes` (default `131_072`, 128 KiB): size from the `content-length`
    header when present, else a string/Buffer body's own length. A parsed
    object body without `content-length` is never measured (no
    `JSON.stringify` — that would be the walk this gate avoids) and passes the
    size gate untouched. Set `false` to disable.
  - `skipBodyContentTypes` (default: `application/offset+octet-stream`,
    `application/octet-stream`, `multipart/form-data`): string-prefix or
    `RegExp` match against the `content-type` header.
  - `skipBody(request)`: an escape hatch for route-based skips (e.g. a tus
    resumable-upload endpoint), checked in addition to the two gates above.

  Every gate is ON by default (the 128 KiB cap + the binary content-type
  list) — this is a safe-by-default fix, not an opt-in. When a gate trips, the
  request entry is still recorded in full (method/path/status/duration/user/
  headers); only `payload` becomes a marker string (`'[Skipped: N bytes >
maxBodyBytes]'`, `'[Skipped: <content-type>]'`, or `'[Skipped: skipBody
predicate]'`).

  **Typed hooks**: `clientErrors.authorize` and `dashboardAuth.session` (the
  `SessionHook` type) now receive a `TelescopeHttpRequest` — a minimal
  structural type (`method`, `url`, `headers`, `user`, plus an index
  signature) — instead of `unknown`. Hosts can read `request.headers` /
  `request.user` directly with no hand-rolled type guard; a real Express or
  Fastify request satisfies the shape as-is. `toTelescopeHttpRequest()` is
  exported from core for anyone narrowing a raw platform request themselves.

- [#37](https://github.com/DavideCarvalho/nestjs-telescope/pull/37) [`3969c33`](https://github.com/DavideCarvalho/nestjs-telescope/commit/3969c338dd6c360fb08bb68e6b279f06cdf7ab77) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Auto-collect `ScheduleManager`/`QueueManager` instances from `watchers`, and add
  `telescopeMountPaths()`.

  A watcher that implements the `ScheduleManager` SPI (e.g. `ScheduleWatcher`,
  which implements both `Watcher` and `ScheduleManager`) used to also need to be
  listed explicitly in `scheduleManagers` — forgetting one of the two arrays left
  `/schedules/live` silently empty even though the watcher itself was registered
  and working. `ScheduleManagerRegistry` and `QueueManagerRegistry` now also scan
  `watchers` and auto-register any entry that structurally implements the
  respective SPI (`ScheduleManager`: `listTasks`; `QueueManager`: `driver`,
  `init`, `listQueues`, `counts`, `listJobs`, `getJob`). A watcher instance listed
  in both arrays is inited exactly once (deduped by identity); the explicit
  `scheduleManagers`/`queueManagers` arrays keep working unchanged for standalone
  managers that aren't watchers.

  Also adds `telescopeMountPaths(path = 'telescope')`, a small helper for hosts
  using `setGlobalPrefix` — returns the route roots to exclude
  (`app.setGlobalPrefix('api', { exclude: telescopeMountPaths() })`), normalized
  the same way the module normalizes its own mount `path`.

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

## 1.15.1

### Patch Changes

- [`d5a282e`](https://github.com/DavideCarvalho/nestjs-telescope/commit/d5a282ebc240a30ea2ee2a62059fe538ba73da83) - Bound binary payloads (Buffer/TypedArray/DataView/ArrayBuffer) in `redact()`
  instead of walking them byte-by-byte. A `Buffer` is `typeof 'object'` and not an
  `Array`, so it previously fell into the plain-object branch where
  `Object.entries()` eagerly materializes one `[index, byte]` pair per byte BEFORE
  the node/byte budgets are ever consulted. On a multi-MB body — e.g. a raw
  file-upload chunk captured as a request entry's payload — that was seconds of
  synchronous CPU and hundreds of MB allocated on the event loop, stalling every
  concurrent request on the pod (the overload guard would log multi-second loop
  lag after the damage was done). Binary values are now summarized as an O(1)
  marker (`[Buffer: 8388608 bytes]`) and flagged as truncated, so redaction cost
  is bounded regardless of body size.

## 1.15.0

### Minor Changes

- [#33](https://github.com/DavideCarvalho/nestjs-telescope/pull/33) [`996c9d4`](https://github.com/DavideCarvalho/nestjs-telescope/commit/996c9d442eb16f581acf67aca9ead84ce3bbc6c1) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Make cache observability cache-agnostic and richer. `CacheContent` keeps its
  universal core (`operation`/`key`/`hit`) and gains optional, vendor-neutral
  dimensions any cache can map onto: `store`, `tier` (e.g. l1/l2), `stale`
  (stale-while-revalidate / BentoCache grace), `ttlMs`, and a `metadata` escape
  hatch. `operation` widens to include `delete`/`clear`. The cache watcher's
  `{ instrument }` event carries these through (and surfaces store/tier/stale as
  tags), and the auto-patch path now records the set TTL and wraps `del`/`delete`
  so deletes are their own operation instead of being invisible or mislabelled.
  The stats endpoint splits hits/misses by tier and counts stale hits + deletes,
  and the Cache insights view renders per-tier hits, stale hits and delete counts;
  the cache badge labels DEL/CLEAR and flags stale (amber) + tier. Simple caches
  that don't supply the optional fields are unchanged.

## 1.14.0

### Minor Changes

- [#31](https://github.com/DavideCarvalho/nestjs-telescope/pull/31) [`6e66ec3`](https://github.com/DavideCarvalho/nestjs-telescope/commit/6e66ec355487c488c8290a13acb99b619895f28d) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Add Prunes and Exports screens. The pruner now records every prune run (trigger,
  duration, total deleted and real per-type deletions) in a bounded in-memory ring
  exposed at `GET /prunes` alongside the resolved retention config and the predicted
  next run; a new Prunes page surfaces that activity with per-type chips and a gated
  "Prune now". A new Exports page exports filtered entries (by type / window /
  search) to JSON or CSV entirely client-side, with a session export history and a
  dependency-free CSV serializer.

- [#31](https://github.com/DavideCarvalho/nestjs-telescope/pull/31) [`bdc2198`](https://github.com/DavideCarvalho/nestjs-telescope/commit/bdc21987bc90eae6fc95995c99d3de46f0f4fc89) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Surface whether a scheduled cron is currently active. `ScheduledTask` gains a
  `running: boolean | null` field; the `@nestjs/schedule` watcher reads the
  `CronJob.running` flag (null for intervals/timeouts, which expose no state), and
  the Schedules console renders an Active/Stopped badge plus an active/stopped
  summary so a registered-but-stopped cron is obvious at a glance.

### Patch Changes

- [#31](https://github.com/DavideCarvalho/nestjs-telescope/pull/31) [`bdc2198`](https://github.com/DavideCarvalho/nestjs-telescope/commit/bdc21987bc90eae6fc95995c99d3de46f0f4fc89) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Fix extension dashboards that use the sectioned layout rendering blank. The
  `GET /telescope/api/meta` serializer dropped the `sections` field, so a dashboard
  that declares its panels under `sections` (with a flat `panels: []`) — e.g. the
  durable Workflows dashboard — arrived with no panels and the UI fell back to the
  empty `panels` array. `sections` is now forwarded in meta.

## 1.13.1

### Patch Changes

- [#29](https://github.com/DavideCarvalho/nestjs-telescope/pull/29) [`a79c3fa`](https://github.com/DavideCarvalho/nestjs-telescope/commit/a79c3fa6f77c8d02a4150325f082d66d9fdc9227) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Ship TanStack Intent agent skills (SKILL.md) inside the package.

## 1.13.0

### Minor Changes

- [`5ea9b03`](https://github.com/DavideCarvalho/nestjs-telescope/commit/5ea9b032427a375ef7cf36bca831c5de00a1386a) - Add a startup grace to the overload guard so the synchronous bootstrap stall (DI wiring, migrations, codegen blocking the event loop) no longer trips overload protection on a transient. The guard now discards its first measurement windows after arming and only judges live load once the loop settles.

  Configurable via `overloadProtection.startupGraceMs` (default ~5000ms; set `0` to arm immediately).

## 1.12.0

### Minor Changes

- [`0d1f7ae`](https://github.com/DavideCarvalho/nestjs-telescope/commit/0d1f7ae2afe6b308b407eabc781f0a308a260d85) - Add observability export seams used by `@dudousxd/nestjs-telescope-otel`. The `Recorder` gains a best-effort `onRecorded(input)` hook fired at the top of `record()` — before pause/sampling — so a metrics consumer gets complete counts even under overload. The `TelescopeExtension` SPI gains optional `observeRecord(input)` / `observeFlush(entries)` hooks, and `ExtensionRegistry` fans every record and every stored flush out to them (`notifyRecord` / `notifyFlush`), each isolated so a misbehaving observer can never break capture or the flush. Existing behavior is unchanged when no extension uses the hooks.

## 1.11.2

### Patch Changes

- [`ba64ffb`](https://github.com/DavideCarvalho/nestjs-telescope/commit/ba64ffb13437661f6cf6e2432608a6651210dce1) - Fix (redis): make rollup merges atomic via a per-bucket Lua script (`HINCRBY` count/sum/histogram cells + max CAS + `ZADD`), removing the read-modify-write race that could drop concurrent rollup writes; `readHistogram` still merges any legacy JSON blob.

  Fix (mikro-orm): honor empty-string entry-query filters (switched truthy checks to `!== undefined` for type/familyHash/batchId/tag), matching the in-memory/sqlite/redis providers.

  Internal refactors (behavior-preserving): drive `jobAction` off an `ACTION_METHOD` dispatch map, extract a module-level `parseWindowMs` (deduping 5 identical parsers), and move the request-replay subsystem out of the controller into `nest/request-replay.ts`.

## 1.11.1

### Patch Changes

- [`82280c8`](https://github.com/DavideCarvalho/nestjs-telescope/commit/82280c8a504378d4ba7e7116f2d1585fc8a5d805) - perf: `runTaggers` fast-paths the no-taggers case (the common high-volume path), skipping the Set + result array + closure allocation while preserving the existing tag de-dup semantics.

## 1.11.0

### Minor Changes

- [#17](https://github.com/DavideCarvalho/nestjs-telescope/pull/17) [`76228a3`](https://github.com/DavideCarvalho/nestjs-telescope/commit/76228a3a33e4e6d649cd8343646472feff97ed16) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - On-demand CPU flamegraph profiling. A new strictly-opt-in `profiling` option
  (OFF by default) captures V8 CPU profiles around sampled or manually-triggered
  requests via Node's `inspector`, aggregates them into a self/total frame tree,
  and persists them as `cpu_profile` entries correlated to their request batch.
  The dashboard gains a Profiles tab with a dependency-light flamegraph renderer,
  a hot-functions table, and an "arm next N requests" trigger. New headless API
  routes: `GET /profiles`, `GET /profiles/:id`, `GET /profiles/status`, and
  `POST /profiles/arm` (gated by the default-deny mutation guard). When profiling
  is disabled there is ZERO inspector usage and no request-path cost beyond a
  single boolean check.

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

- [#15](https://github.com/DavideCarvalho/nestjs-telescope/pull/15) [`ba7790b`](https://github.com/DavideCarvalho/nestjs-telescope/commit/ba7790bebc182cac47be8f9761b91bb85d16f20b) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Rich extension dashboards: the panel IR gains delta/sparkline/threshold on `stat`
  and new `distribution`, `gauge`, and `breakdown` panel kinds, plus a `sections`
  layout. Dashboards update in realtime over a new `@Sse` invalidation stream
  (falling back to polling), with a LIVE indicator. Fully backward compatible —
  existing extensions and flat `stat` panels render unchanged.

## 1.10.0

### Minor Changes

- [#15](https://github.com/DavideCarvalho/nestjs-telescope/pull/15) [`64ada5e`](https://github.com/DavideCarvalho/nestjs-telescope/commit/64ada5e485cdf31bdc3e72da354fc0cec8fd8781) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Rich extension dashboards: the panel IR gains delta/sparkline/threshold on `stat`
  and new `distribution`, `gauge`, and `breakdown` panel kinds, plus a `sections`
  layout. Dashboards update in realtime over a new `@Sse` invalidation stream
  (falling back to polling), with a LIVE indicator. Fully backward compatible —
  existing extensions and flat `stat` panels render unchanged.

## 1.9.1

### Patch Changes

- [`f290c02`](https://github.com/DavideCarvalho/nestjs-telescope/commit/f290c02fcc840b2c4c004346f50d1188301465b5) - perf: lighten the per-entry recorder path — compile the redaction key/path Sets once instead of rebuilding them per recorded entry, mutate tags in place in `enrich()` (dropping a full `Entry` clone), and honor the previously-dead `flushBatchSize` by chunking flushes.

## 1.9.0

### Minor Changes

- [#10](https://github.com/DavideCarvalho/nestjs-telescope/pull/10) [`289d82b`](https://github.com/DavideCarvalho/nestjs-telescope/commit/289d82b9f4ec93c65dca72b25f7500872fb926b6) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Soft-detected `@dudousxd/nestjs-context` enrichment for recorded entries (additive, opt-in, no hard dependency).

  When the app imports `@dudousxd/nestjs-context`, Telescope detects its accessor via the shared `CONTEXT_ACCESSOR` symbol (`@Optional() @Inject`) and enriches each recorded entry as a SECONDARY correlation source:

  - **traceId** is taken from `accessor.traceId()` only as a FALLBACK when the OTel `traceContext` provider did not yield one — OTel always wins, so an existing OTel trace id is never clobbered. This lets entries correlate cross-lib (durable/notifications) with the shared context trace id when OTel is absent.
  - **user/tenant tags** (`user:<Type>#<id>`, `tenant:<id>`) are appended so the dashboard can group/filter by the current user and tenant.

  The accessor is read defensively once per entry and can never throw into `record()`. With no accessor bound, behavior is exactly as before.

## 1.8.0

### Minor Changes

- [`b8b1c35`](https://github.com/DavideCarvalho/nestjs-telescope/commit/b8b1c3505c8d6e5487353b449f119c5d6e5fbd55) - Add a `TelescopeExtension` SPI so libraries can contribute to the dashboard. Register extensions via `TelescopeModule.forRoot({ extensions: [...] })`; each may contribute watchers, navigable entry types, declarative dashboard pages (a neutral panel IR — `stat`/`timeseries`/`topN`/`table` — rendered natively by the UI, no extension React), and named server-side data providers served behind the existing read gate at `GET <path>/api/ext/:ext/data/:provider`. Entry types and dashboards surface dynamically in the nav via `/api/meta`. Authoring uses `defineTelescopeExtension(...)`; duplicate entry-type ids, dashboard ids, or provider names across extensions fail fast at boot. See the new "Extensions" concept page and the "Building an extension" recipe.

## 1.7.1

## 1.7.0

### Minor Changes

- [`b35cc6b`](https://github.com/DavideCarvalho/nestjs-telescope/commit/b35cc6b1508e98f75f2ed78b8d08b93569f47089) - Add `@dudousxd/nestjs-telescope-inertia-watcher`: an `InertiaWatcher` that
  subscribes to the `nestjs-inertia:render` diagnostics channel and records one
  `inertia` entry per Inertia render (component, resolved props, deferred/merge
  classification, partial-reload decision, asset version + 409 version-mismatch,
  history flags, page size), correlated to the request batch. Adds the
  `EntryType.Inertia` constant to core. Fully decoupled from `nestjs-inertia` —
  the channel name and payload shape (`v: 1`) are the only contract; malformed or
  wrong-version messages are dropped.

## 1.6.0

### Minor Changes

- MCP server (`<path>/api/mcp`, stateless streamable-HTTP JSON-RPC) so coding agents can query captured entries; request replay endpoint (`GET entries/:id/replay`, gated by authorizeAction); overload protection (auto pause/resume of the Recorder by event-loop lag, default 200ms).

## 1.5.0

### Minor Changes

- [`79e7063`](https://github.com/DavideCarvalho/nestjs-telescope/commit/79e706380c915ee14eb1e1257c6428887889a3b3) - Skip expected 4xx `HttpException`s by default — they're control flow, not incidents.

  The server exception interceptor no longer records a NestJS `HttpException` whose status is a 4xx (`>= 400 && < 500`) as an `exception` entry. A `403 ForbiddenException`, a `404 NotFoundException`, or a `400` from the validation pipe is the framework doing its job — permission denied, resource missing, bad input — not an incident.

  **Why this changed (a real incident):** Telescope's own client-errors `authorize` gate threw a 403, the interceptor captured it as a brand-**new** exception family (the family hash keys on class + message + top frame, so each call site is distinct), which fired the `new-exception` Slack alert and, in AI auto-mode, burned a model diagnosis on intended behaviour. In production every permission denial would page on-call and spend tokens.

  **Nothing is lost.** The request watcher still records the 4xx `statusCode` on its own `request` entry (independently), so the 4xx is still visible in the dashboard and in error-rate metrics — it just no longer opens an exception family, fires `new-exception`, or triggers AI diagnosis. Because the `new-exception` alert and AI auto-diagnosis both consume `exception` entries off the flush path, filtering at capture covers them with no separate change.

  **Always recorded:** 5xx `HttpException`s (real server errors) and any non-`HttpException` error. **Untouched:** browser-reported `client_exception` entries (recorded directly by the ingestion endpoint, never through this interceptor).

  **Escape hatch:** set `exceptions: { captureHttp4xx: true }` (new option, default `false`) to restore the pre-change behaviour and capture 4xx `HttpException`s as exceptions again.

- [`9e1f318`](https://github.com/DavideCarvalho/nestjs-telescope/commit/9e1f318ba876f3aaf066168b6f8feaa8e20ea5c6) - Fix Slack "Open in Telescope" deep links, and surface cached AI diagnoses on the exception detail page.

  **Slack deep link landed on an empty page.** The "Open in Telescope" button built `<dashboard>#/entries/<type>/<id>`, but `#/entries/<type>` matches the SPA's type-scoped **list** route (`#/entries/:type`) — so the trailing id was ignored and the recipient saw an empty filtered list instead of the entry. The link now points at the real entry-**detail** route, `#/entries/view/:id`, which renders the same `EntryPage` for both `exception` and `client_exception` entries.

  **Auto-mode diagnosis was invisible on the detail page.** In `auto` mode the AI diagnosis is computed and cached per family at first-seen (and may already have been sent to Slack), yet the exception detail page still showed a bare **Diagnose with AI** button as if nothing existed. Now:

  - **Core** adds a read-only `GET <telescope>/api/exceptions/:id/diagnosis` behind the same dashboard read guard as the POST. It serves `{ markdown, cached: true }` from the per-family cache when present and `204 No Content` when absent. It is strictly side-effect-free — it **never** builds context or calls the diagnoser, so a read costs no model tokens.
  - **UI** `DiagnosePanel` fetches that GET on mount (only when `meta.ai.enabled`). A cached diagnosis renders immediately with the **cached** badge and a **Re-run** (force) action; the **Diagnose with AI** button only appears for families that have not been diagnosed yet. The mount fetch shows a subtle "checking" line rather than flashing the button and then swapping it.

## 1.4.0

### Minor Changes

- [`7878ccc`](https://github.com/DavideCarvalho/nestjs-telescope/commit/7878ccc8ca912fd5fc4102c22a5b1c26331443d7) - AI-powered exception diagnosis.

  New package **`@dudousxd/nestjs-telescope-ai`**: `createAiSdkDiagnoser({ model })` implements core's `ExceptionDiagnoser` SPI using the Vercel AI SDK (`ai` is a peer dependency; the model is provider-agnostic — Bedrock / OpenAI / Anthropic / any AI-SDK `LanguageModel`). It turns a captured exception (class, message, stack), its sibling request (route/method/status/duration), and the request's recent **redacted** SQL into a markdown triage report — probable cause, where to look, a suggested fix, and a confidence rating — bounded by `maxOutputTokens` (default 1024) and a hard 30s timeout.

  Core gains an `ai` option (`{ diagnoser, mode? }`, shape defined in core so core stays AI-SDK-free):

  - **On-demand** (default): `POST <telescope>/api/exceptions/:id/diagnose` (behind the normal dashboard read guard) returns `{ markdown, cached }`. Results are cached per error family (bounded, 24h TTL); `?force=true` bypasses. 404 when AI is off or the entry isn't an exception; 502 (safe message) when the diagnoser fails.
  - **Auto** (`mode: 'auto'`): the first time a new exception family is seen, Telescope runs a fire-and-forget diagnosis on the flush path (never blocking capture) and caches it; a firing `new-exception` alert briefly awaits it and attaches it (Slack renders a "Probable cause (AI)" section). `meta.ai` advertises `{ enabled, mode }`.

  The UI adds a **Diagnose with AI** button on exception / client_exception detail pages (visible when `meta.ai.enabled`), rendering the markdown with loading + error states and a **cached** badge with a re-run (force) action.

- [`8f74c00`](https://github.com/DavideCarvalho/nestjs-telescope/commit/8f74c00f25a57215a68b724ff59cb85c40eaf2db) - Pluggable alert channels + a `new-exception` rule.

  Alerting now fans each fired alert out to one or more **channels** instead of a single webhook:

  - `slackChannel(url, options?)` — Slack Block Kit message (severity header, fielded context, truncated stack, and an "Open in Telescope" deep-link button when `alerts.dashboardUrl` is set)
  - `webhookChannel(url)` — raw JSON POST (the v1 behavior, unchanged)
  - `customChannel(fn, name?)` — your own async sink (email, SNS, PagerDuty, …)

  Channels fan out concurrently; one channel failing never blocks the others, and failures are warn-logged (rate-limited per channel) and never thrown into the host.

  A new `{ type: 'new-exception', window }` rule fires the first time an exception's error family is seen within `window`. It evaluates per-flush (so a brand-new error pages quickly) and carries rich context pulled from the exception entry and its sibling request entry in the same batch (class, message, stack, route/method/status/duration, user, occurrence count, entry + batch ids). Dedup is a bounded per-replica in-memory map (same family may alert once per pod).

  Backward compatible: the legacy `alerts.webhookUrl` is still accepted (folded into a `webhookChannel`), and the raw-webhook payload only gained additive optional fields.

- [`bc3a0df`](https://github.com/DavideCarvalho/nestjs-telescope/commit/bc3a0df784f31a82753725d9c5e86d75380fee13) - Client error ingestion — Telescope as the frontend error reporter.

  A new **public** endpoint, `POST <telescope>/api/client-errors`, lets browsers report errors directly to Telescope instead of a hand-rolled reporter. Reports are recorded as `client_exception` entries through the normal pipeline, so they compose with everything: the `new-exception` alert, per-type prune/archive, and the dashboard.

  - **Opt-in & ungated.** Configure via `clientErrors: { enabled, maxBodyBytes?, rateLimit?, authorize? }`. Disabled by default (a public surface is opt-in) — while off the endpoint returns 404. It carries no dashboard guard (ordinary users' browsers hit it).
  - **Untrusted-body validation.** Dependency-free structural validation: `message` required, every other field optional with type checks + length caps (message ≤ 2 KB, stack/componentStack ≤ 16 KB, url/userAgent ≤ 2 KB). Invalid → 400 with no echo of the payload. Over the byte cap → 413.
  - **Per-IP rate limit.** A bounded in-memory token bucket (default 60/min, ~10k IPs with oldest-IP eviction). Over the limit → 429. Per-pod best-effort (the effective limit is `perMinute × pods` in a multi-replica deployment).
  - **`authorize` hook.** Runs first; `false` → 403 (a throw is a fail-closed denial). Lets hosts validate a session cookie/header.
  - **Composes.** Records `type: client_exception` with a family hash from name + message + top stack frame (the server exception interceptor now uses the same scheme, so both sources group identically), the `failed` / `client` / `user:<id>` tags, and the captured client IP. The `new-exception` rule now fires for `client_exception` too, using the browser URL and user-agent in place of a server route.
  - **Dashboard.** A new watcher-driven **Client errors** tab (shown only when `clientErrors` is enabled) with a detail view rendering message, stack, component stack, URL, and user-agent.

  See the new recipe: _Reporting frontend errors_.

- [`3f72bc5`](https://github.com/DavideCarvalho/nestjs-telescope/commit/3f72bc55cf3a96fe6ea85b37a809b59531caa39a) - Per-type prune retention and an archive sink that exports entries before they are pruned.

  - `prune.perType` overrides the global `after` cutoff for specific entry types (e.g. `{ after: '5m', perType: { exception: '7d' } }`). Types without an override keep using the global cutoff, so omitting `perType` is exactly backward compatible. Per-type durations are validated at module init like `after`.
  - `archive` hands a type's doomed entries to a host-owned `sink` (S3, a data lake, cold storage) **before** the pruner deletes them, in bounded batches. A failing sink keeps the entries (retried next cycle) and never crashes the host or stops the pruner.
  - New optional `StorageProvider.pruneScoped(input)` method backs per-type deletes; it is implemented for every in-repo adapter (SQLite, MikroORM, Redis, in-memory). Third-party providers without it fall back to the global cutoff with a one-time warning.

## 1.3.0

### Minor Changes

- [`7773e0a`](https://github.com/DavideCarvalho/nestjs-telescope/commit/7773e0ad120d2678a07e9eebc4631a19c5c8e381) - Hide the Traces page from the dashboard nav when the host has no `traceContext`.

  Entries only get a `trace_id` when the host wires a `traceContext` provider, so an app without one had a permanently empty Traces page sitting as a dead nav item. The dashboard now hides that link — mirroring the watcher-driven nav, which already hides entry types whose watcher isn't registered.

  - Core: `GET /api/meta` now returns `tracesEnabled: boolean` (whether a `traceContext` provider was configured).
  - UI: the **Traces** nav item is hidden when `meta.tracesEnabled === false`. Undefined meta (loading, or an older server predating the field) still shows it — no flash-of-hidden-nav and backward-compatible. The `#/traces` route is untouched, so a direct visit still resolves.

- [`8f9b65e`](https://github.com/DavideCarvalho/nestjs-telescope/commit/8f9b65e1b2ec1df664bc173cc76072c6fffdbc59) - Pulse "Slow request hotspots" now require a real slowness threshold.

  Previously the slow-route (and slow-outgoing-HTTP) hotspots were a pure top-N p99 ranking with no floor, so a quiet host surfaced fast routes like `/health` at 18ms as "hotspots" — a false alarm. A route now only counts as a hotspot when its **p99 ≥ `slowRouteMs`** (default `1000`ms, matching the `slow` request-tag threshold and the `HttpClientWatcher` `slowMs` default).

  - Configure via `pulse.slowRouteMs` on `TelescopeModule.forRoot({ pulse: { slowRouteMs } })`.
  - The Overview "Slow requests" stat is now labeled **Slow routes** and means "routes over the slow p99 threshold".
  - The Pulse panel shows a friendly empty state ("No routes over the slow threshold") when nothing qualifies.
  - The "Slowest" entries ranking and N+1 hotspots are unchanged — only slow-ROUTE hotspots gained the threshold.

## 1.2.1

### Patch Changes

- [`1f7f206`](https://github.com/DavideCarvalho/nestjs-telescope/commit/1f7f2062c191d76bb4b7c631f0164f4fd0b90649) - Fix `AxiosInterceptorLike` so a real `AxiosInstance` (including `@nestjs/axios`'s `HttpService.axiosRef`) is assignable without casts. The fulfilled interceptor callbacks are now generic identity signatures (`<C extends AxiosRequestConfigLike>(config: C) => C`) instead of returning the structural type, which axios's own `use` rejected (it requires its concrete `InternalAxiosRequestConfig` back). A compile-time regression test against the real axios types guards this.

## 1.2.0

### Minor Changes

- [`5de71fa`](https://github.com/DavideCarvalho/nestjs-telescope/commit/5de71fa930ba1e7efaf1db947d5ef2d728d1a4e1) - `HttpClientWatcher` can now capture outbound axios / `@nestjs/axios` calls, not just the global `fetch`. In Node axios uses the http adapter (not `fetch`), so `HttpService` traffic was previously invisible. Pass an `axios` source to the watcher to capture it via axios's public interceptor API — no monkey-patching: either a bare axios instance (`new HttpClientWatcher({ axios: client })`) or a custom source (`{ instrument(attach, ctx) }`) that resolves `HttpService` from `ctx.moduleRef` and hands over `axiosRef` lazily at register time. Axios entries share the same content shape, tags, and family-hash as fetch entries, so the two are indistinguishable downstream. Request timing is tracked with a `WeakMap` keyed by the axios config object (no mutation of host objects); rejections record `error.response?.status ?? null` and are always re-thrown; instrumentation is idempotent per axios instance.

- [`6ef3cb0`](https://github.com/DavideCarvalho/nestjs-telescope/commit/6ef3cb02c27002571b357c7f0f4dcacad8918933) - LogsWatcher now auto-patches the `@nestjs/common` `Logger` facade by default, so logs are captured with zero host changes — every `new Logger(Ctx)` instance log and `Logger.log(...)` static is recorded, the original is still invoked, and the patch is idempotent process-wide. Instance and static calls are independent paths in Nest 11 (an instance log delegates to a per-logger `ConsoleLogger`, a static log to `Logger.staticInstanceRef`), so both the `Logger.prototype` methods and the static `Logger.*` methods are teed under sibling `Symbol.for` markers; each logical call records exactly once. The explicit `TelescopeConsoleLogger` path remains for hosts that bypass the facade; both coexist without double-recording thanks to a shared re-entrancy guard (opt out with `new LogsWatcher({ autoPatch: false })`). Core's tail-sampling `keepErrors` is now level-aware: `warn` / `error` / `fatal` log entries count as errors, so `sampling: { log: { rate: 0.1, keepErrors: true } }` samples logs hard while never dropping warnings or errors.

## 1.1.0

### Minor Changes

- [`c2423f3`](https://github.com/DavideCarvalho/nestjs-telescope/commit/c2423f330be3f9b92c0dbf2348220bf8740dab86) - Add webhook alerting (v1).

  A new `alerts` option evaluates rules on an unref'd interval and POSTs a JSON
  payload to a `webhookUrl` when a rule fires (per-rule `cooldown` suppresses
  re-notifies). Three rule kinds: `exception-rate` (`>= threshold` exceptions in a
  `window`), `slow-request-rate` (`>= count` requests slower than `thresholdMs` in
  a `window`), and `dropped-entries` (Recorder `droppedCount` grew by `>= threshold`
  since the last evaluation — a delta). Exception/slow rules read a small,
  content-omitted, scan-capped window via `collectEntriesInWindow`; dropped uses
  the Recorder self-metrics delta.

  The webhook POST is bounded by a 5s `AbortController` timeout; failures are
  warn-logged once per rule kind and **never** throw into the host. A configured
  `alerts` with an empty `webhookUrl` or empty `rules` (or an unparseable duration)
  is a fail-closed boot error. `TelescopeMeta` gains `alerts: { enabled, ruleCount }`.

- [`d8173d4`](https://github.com/DavideCarvalho/nestjs-telescope/commit/d8173d4c5d362814aa0fcdb0bfb35fd353b3d1a8) - Add `dashboardAuth` — a cookie-session gate for the Telescope dashboard.

  Hosts can now require a signed, same-origin session cookie for every dashboard
  API call, all the way to prod, with no infra (no oauth2-proxy/ingress). A
  generic SPA can't send a host's Bearer header on navigations, but a path-scoped
  cookie rides along automatically — so this gates the dashboard without breaking
  its client.

  Two modes mint the same stateless HMAC-SHA256 cookie (`node:crypto` only, no JWT
  dependency):

  - **`session`** (seamless): the host frontend POSTs `/<path>/api/auth/session`
    carrying its own auth; a host hook validates the raw request and returns the
    session user.
  - **`login`** (universal): a built-in login form POSTs `/<path>/api/auth/login`;
    a host hook validates the credentials.

  ```ts
  TelescopeModule.forRoot({
    dashboardAuth: {
      secret: process.env.TELESCOPE_AUTH_SECRET,
      ttl: "8h", // sliding renewal past 50% of the TTL
      login: (u, p) =>
        u === env.USER && p === env.PASS ? { id: "ops" } : null,
    },
  });
  ```

  When configured, `TelescopeGuard` requires a valid cookie on every `/api/*`
  route except `/api/auth/*`, attaches the session as `request.telescopeSession`
  (readable by `authorizer` / `authorizeAction`), and still ANDs the existing
  `authorizer`. `meta` gains `auth: { enabled, modes }`. A missing/empty `secret`
  or no hook is a boot error (fail closed). When unset, behavior is unchanged.

- [`d200d15`](https://github.com/DavideCarvalho/nestjs-telescope/commit/d200d158f927e6a67396e594b32bfd0a0b3424e4) - Bound memory by design at capture time, fixing a production OOM incident.

  A host hit a GC death spiral at its container limit. There was no unbounded leak:
  the heap was a retained _working set_ — `prune.after × ingest rate × bytes per
entry` — amplified by `redact()` deep-cloning fat enumerable object graphs (a
  host's `req.user` ORM entity → tens-of-KB..MB clones per entry), high-cardinality
  cache capture volume, and the Recorder ring never nulling drained slots (stale fat
  entries lingered up to capacity). The synchronous `redact()` detach is
  load-bearing and must stay synchronous, so the fix bounds the clone instead of
  deferring it.

  - **Bounded redaction (on by default).** `redact()` now applies hard, overridable
    bounds: `maxDepth` (8), `maxStringLength` (8_192), `maxArrayLength` (200), and a
    per-call `maxNodes, maxContentBytes (16KB serialized-byte budget — the deterministic bytes-per-entry cap)` (5_000) node budget that caps a mega-graph regardless of its
    shape. Defaults are generous — a normal request / query / cache entry is cloned
    byte-identically; bounds only bite on pathological content. Key/path masking,
    cycle-safety, sync-and-never-throwing behavior, and the public `redact()`
    signature are unchanged. A new sibling `redactBounded()` also returns whether
    truncation happened.
  - **Recorder hardening.** `drain()` nulls drained ring slots so flushed fat
    entries aren't retained afterward. A new `truncatedCount` self-metric counts
    entries whose content hit a bound; it surfaces automatically in
    `GET /telescope/api/health`, and the dashboard Overview adds a _Truncated_ stat
    card (ui patch).
  - **High-volume guidance.** When `prune` is set but `sampling` is empty, boot logs
    a one-line INFO pointing at per-type sampling (e.g. `sampling: { cache: 0.1 }`)
    to bound store volume on high-cardinality streams.

- [`953ae12`](https://github.com/DavideCarvalho/nestjs-telescope/commit/953ae12fd35e42df3b806d6bbec6b49e3e3c71fb) - Two Recorder robustness features: a bounded flush retry and tail-sampling.

  - **Bounded flush retry.** A failed `storage.store(batch)` previously dropped the
    whole batch immediately. The Recorder now retries the batch **exactly once**
    after a bounded backoff (`recorder.retryDelayMs`, default `1000`ms); only a
    second failure drops it (the `storeFailedDropped` semantics are unchanged). The
    retry runs _inside_ the single in-flight flush promise, so failed batches never
    pile up and the ring keeps absorbing/evicting meanwhile — memory stays bounded.
    The backoff timer is unref'd (never keeps the event loop alive), and a new
    `delay` seam keeps it deterministic in tests. A new `retriedFlushes`
    self-metric counts batches that needed the retry (surfaced via
    `getSelfMetrics()` / `GET /telescope/api/health`).

  - **Tail-sampling.** `sampling` per-type values may now be a rule object —
    `{ rate, keepErrors?, keepSlowMs? }` — in addition to a bare keep-rate. The
    rule keeps `rate` of the noise but **always** retains errors (`keepErrors`: a
    `failed` tag, `content.failed === true`, or `content.statusCode >= 500`) and
    slow entries (`durationMs >= keepSlowMs`). Plain-number config keeps its exact
    prior behaviour. The decision uses only shallow fields already on the
    `RecordInput` (type, tags, durationMs, a couple of content property reads), so
    the hot path stays cheap. Resolution/normalization lives in `resolveConfig`.

- [`4ceb884`](https://github.com/DavideCarvalho/nestjs-telescope/commit/4ceb8846b7307cf522d841c909d7eaf7fcb1aa4e) - Add retention/prune controls and query EXPLAIN.

  **Retention / prune.** A new `GET /api/retention` reports the configured retention
  window (`entryCount`/`oldestCreatedAt` stay `null` — the storage SPI exposes no
  cheap count/oldest, and Telescope never scans to derive them). `POST /api/retention/prune`
  runs an on-demand prune behind the existing default-deny mutation gate
  (`authorizeAction`); it 403s when mutations are disabled and 400s when no `prune`
  window is configured. The Overview page gains a Retention card with a confirm-gated
  "Prune now" button, shown only when `meta.pruneEnabled` (prune window AND mutations).

  **Query EXPLAIN.** A new host hook
  `explainQuery?: (sql, bindings) => Promise<unknown>` lets the host run an
  engine `EXPLAIN` (it brings its own connection/dialect — e.g. MySQL
  `EXPLAIN FORMAT=JSON`). `POST /api/queries/explain` loads the query entry and
  returns `{ plan }`; a hook throw surfaces as a clean `{ message }`. The query
  entry detail gains an "Explain" button (only when `meta.explainEnabled`) that
  renders the plan JSON with loading/error states.

  `TelescopeMeta` gains `pruneEnabled` and `explainEnabled`.

- [`15e3e90`](https://github.com/DavideCarvalho/nestjs-telescope/commit/15e3e903d82616966342feeb966fbd44ad6a2631) - Add user drill-down: pivot from any request entry to all of a user's activity.

  A new built-in **`userTagger`** (in `BUILTIN_TAGGERS`) tags request entries with
  the authenticated user's identity as `user:<id>`. It reads `content.user`,
  preferring `id`, then `_id` (Mongo), then `email` — cheap property reads gated to
  request entries, never throwing on odd content shapes. Whatever `resolveUser`
  returns becomes a filterable tag.

  The dashboard turns that tag into a one-click pivot, reusing the existing
  indexed-tag filter (no new query dimension): user-tagged rows show a `user:<id>`
  chip in the entries table, and the entry detail view offers **"View all activity
  for this user"**. Both navigate to the all-types entries list pre-filtered by the
  tag (`#/entries?tag=user:<id>`), which the entries page now seeds from the `?tag=`
  query string — the same deep-link mechanism as `?familyHash=`.

## 1.0.0

### Minor Changes

- [`73b50ad`](https://github.com/DavideCarvalho/nestjs-telescope/commit/73b50ad00193127271fdec36ad080d2858045922) - Add the BullMQ job watcher (`@dudousxd/nestjs-telescope-bullmq`). It discovers
  `@nestjs/bullmq` `WorkerHost` processors and wraps each job in a `'queue'` batch,
  capturing job outcome/duration/attempts and correlating the queries and
  exceptions a job emits to that job. Core now imports `DiscoveryModule` so
  discovery-based watchers can resolve `DiscoveryService`, and the canonical
  `JobContent` gains `id` and `maxAttempts`.

- [`9126bb0`](https://github.com/DavideCarvalho/nestjs-telescope/commit/9126bb04777cdaec6af3b0a1c5fe6f91d055ce82) - Add the cache watcher (`@dudousxd/nestjs-telescope-cache`). `CacheWatcher` wraps
  a `cache-manager` `Cache`'s `get`/`set` (structural type — no hard dependency) to
  capture hits/misses, correlated to the active request/job batch via the caller's
  async context. `get` records `hit` (value present vs `undefined`/`null`) and
  returns the value unchanged; `set` records `hit: null`. Core gains the `cache`
  entry type (`EntryType.Cache`) and `CacheContent` (additive). Recording is
  non-throwing and host errors are always re-thrown.

- [`1f00e62`](https://github.com/DavideCarvalho/nestjs-telescope/commit/1f00e62c8e60482b64251813680a5f866ef1619a) - Make the telescope mount path configurable. `TelescopeModule.forRoot({ path:
'observability' })` and `TelescopeUiModule.forRoot({ path: 'observability' })`
  now serve the dashboard at `/observability` and the API at `/observability/api`.
  The `path` option (normalized — leading/trailing slashes stripped) defaults to
  `'telescope'`, so behavior is byte-identical when unset.

  Core binds the API controller route at module-build time via a per-`forRoot`
  subclass of `TelescopeController` (`dynamicController(...)`), preserving all
  route/DI metadata. `forRootAsync` accepts a static `path` field (the route must
  be known synchronously). The request-capture middleware now skips the configured
  path instead of a hardcoded `/telescope`, and the resolved core config exposes
  `path`.

  The UI is **not** rebuilt per-path: the SPA keeps the `/telescope/` Vite base
  placeholder and the UI controller rewrites the asset base to `/<path>/` at serve
  time, injecting `window.__TELESCOPE_BASE__` so the client derives its API base
  (`createTelescopeClient` falls back to `/telescope/api` when the global is
  absent; an explicit `baseUrl` still wins). Asset traversal safety is unchanged.

- [`090cd1f`](https://github.com/DavideCarvalho/nestjs-telescope/commit/090cd1ff871dbe46c1c877a26f90496550b5304c) - Dashboard insights, charts, and trace grouping. Core gains a `StatsService` +
  `GET /stats` endpoint with per-type analytics (latency p50/p95/p99, query-family
  breakdown, cache hit/miss ratio, request status breakdown) and an `EntryQuery.traceId`
  filter across all storages. The schedule watcher now tags scheduled runs with a stable
  `schedule` tag. The dashboard adds a per-type insights header with Recharts cards, cache
  hit/miss badges, a working Schedule view (job entries tagged `schedule`), and a
  `#/traces/:traceId` page that groups every entry sharing an OpenTelemetry trace.

- [`b7326b3`](https://github.com/DavideCarvalho/nestjs-telescope/commit/b7326b33d8d55b5f1ac5de4256f5e1980278699e) - Add a **Dumps** dev tool. Call `telescopeDump(value, 'label')` anywhere in your
  code (no dependency injection at the call site) and the value shows up in a new
  "Dumps" tab in the dashboard — a request-correlated alternative to
  `console.log`. `telescopeDump` forwards to a module-level sink that
  `TelescopeService` wires on construction and detaches on shutdown (it is a
  no-op until wired, so importing it in shared code never crashes outside a
  Telescope-enabled app). `TelescopeService.dump(value, label?)` records a `dump`
  entry whose `value` is redacted by the Recorder like any other content and
  correlated to the active batch. Core exports `telescopeDump`, `setTelescopeDump`,
  `DumpContent`, and `EntryType.Dump`. The UI gains a `dump` entry type, a detail
  view that renders the label and pretty-printed JSON value (guarding
  non-serializable values), and a table summary showing the label or a value
  preview.

- [`bfc0e26`](https://github.com/DavideCarvalho/nestjs-telescope/commit/bfc0e268388b5563d05c24e4de6ff99c74d1201a) - Add free-text search over entries. `EntryQuery` gains a `search?: string` field —
  a case-insensitive substring matched against the entry's serialized `content`, so
  you can find a request by uri, a query by sql, a cache op by key, or an exception
  by message. It is applied as an extra AND predicate, so it composes with every
  other filter and with keyset pagination, and it is independent of `omitContent`
  (the match runs over the stored content before any projection).

  Every storage provider implements it: sqlite (`content LIKE '%term%'`), mikro-orm
  (`raw('content')` `$like` so the JSON column is matched as text, not JSON-encoded),
  in-memory and redis (case-insensitive substring over `JSON.stringify(content)` in
  the predicate / in-scan post-filter). The `GET /entries` endpoint reads a non-empty
  `search` query param, and the dashboard entries filter bar gains a "Search content"
  input (commits on Enter/blur, never on keystroke) shown as a clearable
  `search:"term"` chip that "Clear filters" drops.

- [`7797a2a`](https://github.com/DavideCarvalho/nestjs-telescope/commit/7797a2a1554aff49bb59f5ca1b204974a7e04a41) - Add the `event` and `log` entry types (`EntryType.Event` / `EntryType.Log`) and
  their content shapes `EventContent { name, payload, listenerCount }` and
  `LogContent { level, message, context }`, consumed by the new
  `@dudousxd/nestjs-telescope-events` and `@dudousxd/nestjs-telescope-logs` watchers.

- [`6817fe6`](https://github.com/DavideCarvalho/nestjs-telescope/commit/6817fe62775b1ff847fdb1038d3298e7709569e0) - Add exception grouping to the per-type stats insight. `summarizeStats` now
  returns `exceptions?: ExceptionGroupStats[]` for the `exception` type: groups
  the window's exception entries by family key (the entry's `familyHash`, or a
  `${class}: ${message}` fallback when null) with `count`, `lastAt`, `class`,
  `message`, and a per-bucket `overTime` series aligned to the report's buckets,
  sorted by count desc then last-seen desc (top 8). The Exceptions view renders an
  "Exception groups" list — class (mono), truncated message, count, relative
  last-seen, and an inline over-time sparkline — each row drilling through to that
  group's occurrences via `?familyHash=`.

- [`20ceb87`](https://github.com/DavideCarvalho/nestjs-telescope/commit/20ceb878cd4495dfbc7a3c71d882ae216a633757) - Surface JSON export and retention/sampling in the dashboard.

  Core: `TelescopeMeta` (`GET /meta`) now reports the resolved `retention`
  (`{ afterMs, keepLast }` from `prune`, or `null` when unbounded) and the
  resolved per-type `sampling` rates, sourced from the resolved config.

  UI: the entry-detail page gains a "Copy JSON" / "Download JSON" toolbar that
  exports the full `EntryWithBatch` (`telescope-entry-<id>.json`); the trace page
  gains a "Download JSON" button exporting all trace entries as a JSON array
  (`telescope-trace-<traceId>.json`). The dashboard header shows a subtle
  retention indicator (e.g. "retention: 5m", or "none" when unbounded) with a
  sampling tooltip when any type is down-sampled below 1. New `toPrettyJson`,
  `copyJson`, and `downloadJson` export utilities back the buttons; clipboard
  absence degrades gracefully.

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

- [`e76980d`](https://github.com/DavideCarvalho/nestjs-telescope/commit/e76980ddd7ee740f1b337a422a98ca98d97a007e) - Add `HttpClientWatcher`, a built-in watcher that instruments the global `fetch`
  to capture outbound HTTP calls (method, URL, host, status, duration) correlated
  to the request/job that made them. No peer dependency — it uses Node's built-in
  `fetch`. Captured URLs have credentials and sensitive query params redacted. Adds
  the `http_client` entry type and `HttpClientContent`.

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

- [`6fa0946`](https://github.com/DavideCarvalho/nestjs-telescope/commit/6fa0946f5543868704864af2e32793eb448ac827) - Add the `model` and `redis` entry types (`EntryType.Model` / `EntryType.Redis`)
  and their content shapes `ModelContent { action, entity, id, changes }` and
  `RedisContent { command, args, durationMs }`, consumed by the new
  `@dudousxd/nestjs-telescope-mikro-orm-watcher` and
  `@dudousxd/nestjs-telescope-redis-watcher`. The UI gains Models/Redis nav types,
  `ModelBody` / `RedisBody` detail renderers, and table summaries
  (`<action> <entity>#<id>` for model, `<COMMAND> <args-preview>` for redis).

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

- [`affd07e`](https://github.com/DavideCarvalho/nestjs-telescope/commit/affd07e4cb9ee85cfabaabed424833e8c638d04a) - Warn at boot when no `prune` is configured. Without a retention window the entry
  table grows unbounded and the windowed analytics scans (pulse/timeseries/stats)
  slow down over time; the warning points hosts at `prune` (and `sampling` for
  noisy request volume) before they hit it in production.

- [`6a4d8d5`](https://github.com/DavideCarvalho/nestjs-telescope/commit/6a4d8d56321d3840fe64e646130ccfdafcfb1bdd) - Batch pulse two-pass hydration into ONE query. `EntryQuery` gains an optional
  `ids?: string[]` filter: when set, only entries whose `id` is in the set are
  returned (ANDed with every other filter; an empty array returns no rows). Each
  storage applies it natively — SQLite via `id IN (...)`, MikroORM via
  `id: { $in }`, in-memory via a membership `Set`, and Redis via a single `MGET`
  of the entry keys (the big win — it skips the index scan entirely). The pulse
  service now hydrates the displayed rows (top-N slowest + exception reps + N+1
  reps) with one batched `get({ ids })` instead of N per-id `find()` round-trips,
  cutting pulse latency against a remote store. Pulse output shape is unchanged.

- [`c1f1ec9`](https://github.com/DavideCarvalho/nestjs-telescope/commit/c1f1ec903d470d6b884924e2713de305b61b7481) - Add a pulse health endpoint. `GET /telescope/api/pulse?window=1h` returns a
  health snapshot aggregated from captured entries: per-type counts, slowest
  entries (by duration), top exceptions (grouped by family), and per-batch N+1
  query occurrences (`PulseService` + `summarizePulse`). The windowed-read loop is
  extracted into a shared `collectEntriesInWindow` used by both pulse and queue
  metrics.

- [`cad6dae`](https://github.com/DavideCarvalho/nestjs-telescope/commit/cad6dae0dba4f22e476d78c23ce2f74f7f6848e4) - Two pulse/dashboard UX improvements.

  N+1 query hotspots are now aggregated by query family instead of listed per
  request. `summarizePulse` returns `NPlusOneHotspot[]` — one row per family with
  `perRequest` (worst single-request repetition), `requests` (how many requests
  tripped the threshold), `total` (sum of repetitions), and `sampleBatchId` (the
  worst batch). Identical queries that previously appeared as several identical
  rows now collapse into a single hotspot, sorted by total repetitions. The Pulse
  panel renders `×{perRequest} per request · {requests} requests · {total} total`
  and links each hotspot to its query family (`#/entries/query?familyHash=…`).

  The entries table now surfaces a subtle `trace:<id>` chip on any row that
  belongs to a trace, linking straight to `#/traces/:traceId` so traces are
  discoverable from the list without opening an entry's detail. Rows without a
  trace show nothing extra.

- [`c8596c8`](https://github.com/DavideCarvalho/nestjs-telescope/commit/c8596c85712880cb235e8cce059a1d93d339e9bd) - Add slow-request hotspots to the pulse panel — like the N+1 hotspot, but for
  endpoints: which routes are consistently slow, aggregated by route with `p99`,
  `p50`, and request `count`.

  Request entries now carry a readable, normalized **route family** as their
  `familyHash` (e.g. `"GET /api/base/:id/mel"`), via a new pure
  `normalizeRoute(method, url)` helper that strips the query string and replaces
  id-like path segments (UUID / all-digits / long hex) with `:id`. The route
  family doubles as the human label and indexes on the existing `family_hash`
  column, so the new `slowRoutes` aggregation runs entirely over content-less
  columns in the existing two-pass pulse scan — no `content` reads, no hydration.

  The pulse panel renders a "Slow request hotspots" section; each row links
  through to that route's request entries (`familyHash` filter).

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

- [`de29d2f`](https://github.com/DavideCarvalho/nestjs-telescope/commit/de29d2f519b1f25bc702c9dcc737d99b4751c8c9) - Add Horizon-style queue metrics. A new `GET /telescope/api/queues?window=1h`
  endpoint aggregates captured `job` entries into per-queue throughput, runtime
  and wait-time percentiles, and failure rate (`QueueMetricsService` +
  `aggregateQueueMetrics`). The BullMQ watcher now captures `waitMs`
  (`processedOn − enqueue`) on each job, and the canonical `JobContent` gains a
  `waitMs` field. `durationToMs` is extracted as a shared, exported util.

- [`10a3bc2`](https://github.com/DavideCarvalho/nestjs-telescope/commit/10a3bc224f6e0b1a237e1e7631acad70493b4c12) - Add Recorder self-metrics + `GET /telescope/api/health`: surface Telescope's own
  overhead — buffered count, ring high-water, flush count/durations, drop buckets,
  and an on-demand `captureCostNanos` micro-benchmark of the synchronous capture
  path. Hot-path-safe: `record()` only does integer counter bumps; the per-capture
  cost figure comes from a separate benchmark, never from timing live records.

- [`abde392`](https://github.com/DavideCarvalho/nestjs-telescope/commit/abde39264effb31b0524cc4fa89a335276c8dccb) - Capture requests under a global prefix, and make query-shape insights actionable.

  Core: the request-capture middleware no longer relies on NestJS module routing,
  which silently scoped the catch-all to `/` whenever the host called
  `setGlobalPrefix(...)`. New `telescopeRequestCapture(service)` factory lets hosts
  register the capture globally (`app.use(...)` in bootstrap), and a
  `registerRequestMiddleware: false` option disables the built-in registration.
  Telescope's own dashboard routes are skipped inside the middleware instead of via
  `.exclude()` (which breaks with catch-all routes). The query-family label now
  tolerates content shapes that omit `slow`/`connection` (e.g. the MikroORM logger).

  UI: the "Slowest query shapes" chart uses a horizontal, truncated layout (full
  SQL on hover) so long labels no longer overlap, and each bar is clickable —
  drilling into the entries list filtered to that query family.

- [`8ff32a2`](https://github.com/DavideCarvalho/nestjs-telescope/commit/8ff32a2cc95775224eea3377460d91674dfda47f) - Capture richer request detail. The request middleware now records the parsed
  request body as `payload` and the authenticated user as the new
  `RequestContent.user` field — read in the `res.on('finish')` callback (after the
  host body-parser and guards have run). The user defaults to the raw request's
  `user` (the Passport/guard convention) and is customizable via the new
  `TelescopeModuleOptions.resolveUser(request)` hook. Both flow through the
  Recorder's redaction (passwords/tokens masked). The request detail UI gains
  collapsible Headers (with count), a pretty-printed Payload section, and a User
  section ("anonymous" when none).

- [`5f2eddd`](https://github.com/DavideCarvalho/nestjs-telescope/commit/5f2eddd0ed5d72bf1de323b45870d7ddcaf64349) - Add a pre-aggregated rollup layer (Pulse-style ingest aggregation) and back the
  timeseries endpoint with it. A new optional `RollupStore` SPI
  (`recordRollups`/`queryRollups`, detected via `isRollupStore`) sits ALONGSIDE
  `StorageProvider` — stores that do not implement it keep working unchanged via
  the raw entry scan. On every successful flush the `Recorder` folds the drained
  batch into 1-minute `(type, bucketStart)` rollups (count/sum/max, null durations
  as 0) and records them best-effort; a rollup failure never affects the entry
  store. `InMemoryStorageProvider` and `SqliteStorageProvider` implement the SPI
  (sqlite via an additive `on conflict do update` upsert into `telescope_rollups`).
  `TimeseriesService` reads rollups when available — re-bucketing the 1-minute
  rollups into the requested report buckets and producing the SAME
  `TimeseriesReport` shape as the raw scan — and transparently falls back to the
  raw scan for tag-filtered queries and non-rollup stores.

- [`b14a201`](https://github.com/DavideCarvalho/nestjs-telescope/commit/b14a20175eae3d3017e8cbc068d367a03f634175) - Add a live Schedule console for `@nestjs/schedule` scheduled tasks, mirroring the
  Queues console.

  Core gains a `ScheduleManager` SPI (`ScheduledTask` = name, kind, schedule,
  nextRunAt, lastRunAt, lastDurationMs, lastStatus), a `ScheduleManagerRegistry`
  that boots the configured managers, a `scheduleManagers?` option, and a
  read-guarded `GET /telescope/api/schedules/live` returning `{ tasks }`.

  The `@nestjs/schedule` watcher now also implements `ScheduleManager`: its
  `listTasks()` reads `SchedulerRegistry` (via `moduleRef`) for the registered
  cron/interval/timeout names, cron expression and next fire time, and merges its
  own in-memory last-run map (additive to the existing entry-recording path). It
  degrades gracefully — a missing/partial registry yields a null-filled or empty
  list and never throws.

  The UI adds a read-only `#/schedules` page (a table of name, kind, schedule,
  next run, last run, duration, status) that polls like the queues console and
  honors the live-tail pause, a `schedulesLive()` client method + `useSchedulesLive()`
  hook, and a "Schedules" sidebar console link (distinct from the per-type
  Schedule entries tab).

- [`a90ef56`](https://github.com/DavideCarvalho/nestjs-telescope/commit/a90ef569ba12484bece07d8de2045e13ff2ff528) - Two dashboard additions:

  - **Slow outgoing HTTP hotspots.** The `http_client` watcher now records a
    grouping `familyHash` of `${method} ${host}${normalizedPath}` (via a new
    `normalizeHttpTarget` helper that keeps the host and `:id`-normalizes the
    path), so outbound calls to the same external endpoint aggregate regardless of
    ids. Pulse gains `slowOutgoing: SlowRouteHotspot[]` — top-N external targets by
    p99 (count + p99/p50 over `durationMs`), computed entirely from content-less
    columns (no hydration). The UI renders a "Slow outgoing HTTP" section in the
    Pulse panel, each row deep-linking to `#/entries/http_client?familyHash=…`.

  - **Server stats card.** A read-guarded `GET /telescope/api/server-stats`
    endpoint returns a point-in-time Node process-health snapshot
    (`uptimeSec`, `memory` RSS/heap MB, `cpu` user/system ms, `eventLoopDelayMs`,
    `instanceId`). Event-loop delay is read from a `perf_hooks.monitorEventLoopDelay`
    histogram started once at service init and degrades to `null` when unavailable.
    The UI Overview page shows a polled "Server" card (honors pause) via the new
    `serverStats()` client method and `useServerStats()` hook.

- [`593bcc8`](https://github.com/DavideCarvalho/nestjs-telescope/commit/593bcc85ad6558040c62ba66bd1e5e0cbe5a6ac7) - Make the SQS queue `dlqUrl` **optional**, reflecting real AWS where many queues
  have no dead-letter queue. The primary value — live queue **depth**
  (`waiting`/`active`/`delayed`, the latter now read from
  `ApproximateNumberOfMessagesDelayed`) — is always reported from the main queue,
  with or without a DLQ. DLQ inspection (`listJobs('failed')`) and `redrive` are now
  a bonus, available only for queues configured with a `dlqUrl`:

  - Without a `dlqUrl`: `failed` is `0`, `listJobs('failed')` returns an empty page,
    and `redrive` throws `Queue "<name>" has no DLQ configured; redrive unavailable`.
  - Each queue's `QueueSummary` now advertises an optional `actions` capability hint
    (`['redrive']` when a DLQ is configured, otherwise `[]`) so the UI can show the
    Redrive button only for queues that support it. Adds the optional
    `actions?: QueueActionName[]` field to `QueueSummary` in core.

- [`7b6636b`](https://github.com/DavideCarvalho/nestjs-telescope/commit/7b6636b54438427cd53ea0cbedd186b77d807169) - Add `@dudousxd/nestjs-telescope-ui`: a bundled React dashboard served by
  `TelescopeUiModule` (no host frontend deps), with an Entries view (type tabs,
  polling) and correlated entry detail. The same building blocks are exported at
  `/react` (components + hooks) and `/client` (typed API client) so consumers can
  compose their own dashboard. Core's request middleware now also excludes the
  `/telescope` UI routes from capture.

- [`e64f35a`](https://github.com/DavideCarvalho/nestjs-telescope/commit/e64f35a1bb7cae15b2ef24404888463d04f81eef) - Add throughput time-series. `GET /telescope/api/timeseries?window=1h&buckets=60`
  returns bucketed entry counts (total + per type) computed from stored entries
  (`TimeseriesService` + `bucketTimeseries`), with optional `type`/`tag` filters.
  The dashboard renders it as a zero-dependency SVG `Sparkline` on the Pulse page
  (also exported at `/react`).

- [`4892ef6`](https://github.com/DavideCarvalho/nestjs-telescope/commit/4892ef61e45e5486d34c7ec82764e6767fe8233d) - Add a **Traces list** — browse recent distinct OTel traces instead of only
  drilling in from a single entry. Core gains a pure `summarizeTraces` that groups
  windowed entries by `traceId` (skipping null trace ids) into per-trace summaries
  (`entryCount`, distinct sorted `types`, `firstAt`/`lastAt`, summed
  `totalDurationMs`, optional `rootLabel`), a `TracesService` that scans the store
  content-less over a window, and a `GET /telescope/api/traces?window=&limit=`
  endpoint (read-guarded, mirrors `/timeseries`). The dashboard adds a **Traces**
  nav item and a `#/traces` page listing recent traces — each row shows the root
  label (or traceId), the type dots present, entry count, total duration, and
  relative time, and links to the existing `#/traces/:traceId` grouping page.

### Patch Changes

- [`80c8f97`](https://github.com/DavideCarvalho/nestjs-telescope/commit/80c8f9769c8ab9ee724635086740910bc4d44ea3) - Scan the analytics window in large pages (5000, was 500). The metrics window
  scan is the only caller; small pages turned one scan into many sequential
  round-trips, which dominated latency against a remote SQL store. A big page
  collapses a typical window into one or two queries — the real win for remote
  RDS, complementing the content projection.
