# @dudousxd/nestjs-telescope-ui

## 5.11.4

### Patch Changes

- [#233](https://github.com/DavideCarvalho/nestjs-telescope/pull/233) [`2dcd074`](https://github.com/DavideCarvalho/nestjs-telescope/commit/2dcd07400d6e2a0be295a6e5daa0d8e72ed8dc5c) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Update `hyparquet`, `hyparquet-writer` and `@base-ui/react` to their latest releases.

## 5.11.3

### Patch Changes

- [#232](https://github.com/DavideCarvalho/nestjs-telescope/pull/232) [`ad17686`](https://github.com/DavideCarvalho/nestjs-telescope/commit/ad1768649c2040547eb037143da95467728389ac) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - The console loads faster. Each page is its own chunk (the charts load only where a chart is shown), text assets are served gzipped to browsers that accept it, and an entry list that refreshes renders only its new rows.

## 5.11.2

### Patch Changes

- [#220](https://github.com/DavideCarvalho/nestjs-telescope/pull/220) [`b90acd9`](https://github.com/DavideCarvalho/nestjs-telescope/commit/b90acd93e9ed27ab4825eb62cba6c50d3f7696dd) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Refresh dependencies to their latest versions and promote every package still at 0.x to 1.0.0.

## 5.11.1

### Patch Changes

- [#219](https://github.com/DavideCarvalho/nestjs-telescope/pull/219) [`2c55b27`](https://github.com/DavideCarvalho/nestjs-telescope/commit/2c55b272e78f6145ed78f3037b34c6d99da97be4) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - The official-event card shows `@nestjs/authentication` 1.0's `passkey-refused` and `handoff-refused` as failures.

## 5.11.0

### Minor Changes

- [#216](https://github.com/DavideCarvalho/nestjs-telescope/pull/216) [`02ff597`](https://github.com/DavideCarvalho/nestjs-telescope/commit/02ff5979f7be4d4568c7e22e48996f94d9c6a745) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - "Slowest jobs" shows durable workflow steps, and its empty state tells the truth.

  - Pulse has a new `slowWork` list (with the `slowJobs` card): the slowest background work of the window by p95, with max, executions and failures, merging queue jobs (`job` entries, by family) and `@dudousxd/nestjs-durable` steps (`durable` entries whose family is `durable:step:<name>`, recorded by `@dudousxd/nestjs-durable-telescope` 0.13.0 and later), each labelled with its source. A failure is an entry tagged `failed`. `slowJobs` is unchanged.
  - The `families` aggregation takes an optional `countTag`, and each row then says how many of its entries carry it (`tagged`), so the failures come from the same `GROUP BY` (and a console view of one app keeps its store aggregation). SQLite, MikroORM (SQLite, PostgreSQL, MySQL), ClickHouse and the federated store implement it; the storage conformance suite checks it.
  - The Overview's "Slowest jobs" card lists both. With nothing to list it says "Not measured" only when neither `durable` nor a `job` watcher is on, and names both ways to turn one on; when durable is reporting it says no workflow step finished in the window, or that step timings need `@dudousxd/nestjs-durable-telescope` 0.13.0 when the window holds durable entries but no timed step.
  - `registerTenantWatchers()` / `getTenantWatchers()`: a control plane can name watchers it runs for its tenants (durable's watcher adds `durable`), and `GET meta` counts them on for every app in view.

## 5.10.0

### Minor Changes

- [#214](https://github.com/DavideCarvalho/nestjs-telescope/pull/214) [`cefdabd`](https://github.com/DavideCarvalho/nestjs-telescope/commit/cefdabdacc2e5546a0e681b0e3ae76d82ddb6426) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - A federated console: `federation: { apps: { [name]: { storage, label? } } }` lets a central console read other apps' own telescope stores in place, instead of the apps shipping their entries to it. Each app is picked like a control plane's app (`?app=<name>`, `authorize` `apps` grants) and every read route answers from its store; "All apps" merges every store with the console's own (lists newest first with a per-store cursor, counts, Pulse and rollups summed). Writes, pruning, alerts and process-bound actions (replay, EXPLAIN, live queues, schedules) stay on the central app, and the UI says so on those pages. Composes with `topology: 'control-plane'`.

## 5.9.0

### Minor Changes

- [#213](https://github.com/DavideCarvalho/nestjs-telescope/pull/213) [`1c1f3cc`](https://github.com/DavideCarvalho/nestjs-telescope/commit/1c1f3cc2909df57ac985e81b649c765cca4c5d29) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Traces list by keyset.

  - `GET traces` no longer scans up to 50,000 entries of the window and groups them (a busy window came back `truncated`, with the traces at the cut partly counted, and nothing past the first page). It walks the entries newest-first only until it has the page's traces, asks for one more to know whether a next page exists (no second query, no count), then reads only those traces by `traceId`. On a 2.4M-entry PostgreSQL table (MikroORM), a 24-hour page takes about 50–70 ms at any depth instead of about 1.0–1.2 s for the only page there was.
  - The response keeps `{ data, scanned, truncated }` and gains `nextCursor` and `hasNext`; `after=<nextCursor>` reads the next page. The cursor carries the last trace shown, so a trace that becomes active again is not shown twice. `TracesService.getTraces({ windowMs, limit, cursor })`; an invalid cursor is a 400. Ties on the same millisecond are ordered by trace id. `scanned` counts the entries read for the page.
  - Trace rows show their request's "METHOD uri" label again on SQL stores (the content-less scan dropped it): the page's request entries are read by id.
  - The Traces page pages with **Older** / **Newer**.

## 5.8.0

### Minor Changes

- [#212](https://github.com/DavideCarvalho/nestjs-telescope/pull/212) [`0d13784`](https://github.com/DavideCarvalho/nestjs-telescope/commit/0d13784584244a2306710a92fc69536c647ae58a) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - A faster Overview, above all on a control plane.

  - `GET pulse` takes `cards=` (only those cards; the others come back empty and the reads they need are skipped) and `buckets=` (adds `timeseries`, the throughput over the window, from the read that counts it). `PulseService.getHealth(windowMs, { cards, buckets })`. The Overview makes one Pulse read with the cards it shows and its charts' 60 buckets, instead of a Pulse read plus a `GET timeseries` read of the same window.
  - A console view of one app (`?app=` on a control plane) or one organization now runs Pulse and the timeseries as the store's `GROUP BY`s for that tag, instead of scanning at most 50,000 entries of the window. Before, a busy app's 24-hour Overview covered only its newest entries (`truncated`); now it covers the whole window. On a 2.4M-row PostgreSQL table, a 1-hour `?app=` Overview went from about 490 ms to about 30 ms, a 24-hour one from about 2.2 s (truncated) to about 1.1 s (complete).
  - MikroORM: opt-in Overview indexes, `storage.createOverviewIndexes()` / `overviewIndexStatements(dialect)` (PostgreSQL builds them `CONCURRENTLY`, MySQL online), never at boot. The boot schema heal no longer drops indexes the entities do not declare, so they (and any index you added to `telescope_entries`) survive upgrades. On PostgreSQL 14+ the bucketed counts use `date_bin`.

## 5.7.0

### Minor Changes

- [#210](https://github.com/DavideCarvalho/nestjs-telescope/pull/210) [`6075b30`](https://github.com/DavideCarvalho/nestjs-telescope/commit/6075b3062a2cdcd2a81ed4af35228638f6e0690f) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Honest watcher state on a control plane. Every heartbeat now carries the watchers its process runs (`watchers`), and on a control plane `GET meta` lists the union of what the instances of the apps in view report (narrowed by `?app=` and the viewer's `apps` grant, plus the control plane's own when every app is in view) instead of the control plane's own list, which says nothing about the tenants whose entries are on screen. Before, a control plane without a `query` watcher hid the Queries nav item of tenants that record queries. When an app in view runs an older version that does not report its watchers, or the fleet is off (`fleet: false`), `watchers` is left out and the console claims nothing (every type shows). A standalone app is unchanged.

  `TelescopeMeta.watchers` becomes optional; `TelescopeService.enabledWatchers()` returns this process's list. The Overview's N+1 and Slowest jobs cards say "Not measured" when `meta.watchers` positively lacks the `query` / `job` watcher, instead of "None detected".

## 5.6.0

### Minor Changes

- [#211](https://github.com/DavideCarvalho/nestjs-telescope/pull/211) [`d635a64`](https://github.com/DavideCarvalho/nestjs-telescope/commit/d635a6442664d860a6f293d25f6c5acabd7ee890) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Console filters now live in the URL, so a filtered view can be shared, bookmarked and reloaded, and Back/Forward step through it: Entries (`tag`, `q`, `familyHash`), the time window on Overview, Pulse, Traces, Queues metrics and AI, a trace's tab, the open queue and its state tab, the Fleet role, the open profile and AI run, and the Exports form. They sit in the hash's query (`#/entries/request?tag=user:42&q=checkout`), read and written with nuqs through a hash adapter in the console kit; a value at its default is left out, so existing `#/<page>` links (including `?tag=` and `?familyHash=` pivots) open as before. Submitting a search rewrites the history entry; picking a filter, tab or row adds one.

## 5.5.0

### Minor Changes

- [#208](https://github.com/DavideCarvalho/nestjs-telescope/pull/208) [`c2da018`](https://github.com/DavideCarvalho/nestjs-telescope/commit/c2da0185348301b322c9904ee824dea7fb196e01) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Workers in the fleet. Every heartbeat carries a `role`: `web` for a process serving HTTP (`NestFactory.create`), a worker's name for one without an HTTP server (`createApplicationContext`, a microservice). A worker reports once it has run `fleet.workerAfter` (`30s`), so a short command never becomes an instance, and is named after what marked it (`markFleetWorker('name')`; the BullMQ watcher marks `bullmq`) or `worker`; `fleet.role` names it and reports at once, and `fleet.report: ['web']` keeps workers out. Workers go through the same lifecycle (`ready`, `draining` on shutdown or SIGTERM/SIGINT, `gone`), run their health checks without an HTTP route, and send no `url`.

  The fleet view gains `role` on instances, restart loops and `self`, and `roles` (counts per role, `web` first) per app; readiness reports the role. Restart loops are counted per host and role. `instances-up` counts web instances (an app with only workers counts its workers) and takes `role` (a worker's name, or `'*'`); the `instances` check state follows the same rule. A heartbeat without a role (an older tenant) is `web`; an older control plane ignores the field. The Fleet page shows a Role column and a role filter.

## 5.4.0

### Minor Changes

- [#204](https://github.com/DavideCarvalho/nestjs-telescope/pull/204) [`fc6c857`](https://github.com/DavideCarvalho/nestjs-telescope/commit/fc6c857c7443c825f5403493dff9ddae60d70e9a) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Cross-app traces: the waterfall shows an App column and "Across shop → billing" when a trace crossed apps, plus "N spans in other apps hidden" for a viewer limited to some apps; the Traces list gets an Apps column. App labels come from the App picker.

## 5.3.0

### Minor Changes

- [#203](https://github.com/DavideCarvalho/nestjs-telescope/pull/203) [`9d38c4f`](https://github.com/DavideCarvalho/nestjs-telescope/commit/9d38c4fd4118bf4ad82f65fcdac2c6337742e047) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Monitor → Fleet page (also in ⌘K), shown where the server keeps a fleet: per app the instance counts and send buffer, every instance, the deploy timeline with rollout progress, restart loops, and failing checks with the exception families recorded since (click to open the entry). Follows the App picker and re-reads every 15 s. New client types and `TelescopeClient.fleet()` / `useFleet()`.

## 5.2.0

### Minor Changes

- [#201](https://github.com/DavideCarvalho/nestjs-telescope/pull/201) [`792e5ef`](https://github.com/DavideCarvalho/nestjs-telescope/commit/792e5ef121ca07081d8b15a21ec2a73c4cfd29b2) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - App picker in the console header (a control plane receiving several apps' entries; hidden otherwise), an App column in the entries table when several apps are in view, and `?app=` sent on every call. The live tail now sends the console's `?tenant=` / `?app=` too. New client exports: `pageApp`, `withConsoleScope`, `NO_APPS`, `TelescopeClient.apps()` and `useApps()`.

## 5.1.0

### Minor Changes

- [#199](https://github.com/DavideCarvalho/nestjs-telescope/pull/199) [`13f70cf`](https://github.com/DavideCarvalho/nestjs-telescope/commit/13f70cf38aeec4c696250765c32a144b0f6901db) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Console kit r3. ⌘K now navigates: it lists every page of the sidebar (also found by words such as "errors", "flamegraphs", "cron"; the watcher pages once something is typed) and every other Aviary console you can open ("Go to Workflows", found by "durable" too), matched case- and accent-insensitively and forgiving plural endings, before the cross-console search hits. Telescope's own ⌘K list keeps only "Queue metrics" (the one page with no sidebar item); entry types are reached through the watcher pages. ⌘K keeps working for pages and consoles when the app doesn't serve `/consoles/search`; the trigger is then labelled "Search". The sidebar spacing matches the authkit admin console (32px nav rows, 69px brand header, left-aligned theme toggle). The kit also gains charts on TanStack Charts (`aviary-kit/charts`); the console's charts stay on recharts for now (the published `react` components expose it as a peer), so nothing changes on screen and the console bundle stays the same.

## 5.0.1

### Patch Changes

- [#198](https://github.com/DavideCarvalho/nestjs-telescope/pull/198) [`12ea744`](https://github.com/DavideCarvalho/nestjs-telescope/commit/12ea744f17680e5d6bf9c8944b6a62de815b0cec) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - ⌘K console search now degrades gracefully when the app doesn't serve the search endpoint (a console mounted with `routes: false` and the host's own controllers). A 404/405/501 from `/consoles/search` marks search as not enabled for the page's life: the dialog says "Search isn't enabled in this app." once (never "Nothing found" or a retry loop), the endpoint is not asked again, and the ⌘K trigger and shortcut are hidden (kept for console-local commands). A 404 from `/consoles` keeps the plain brand and is no longer re-requested on every search. Other failures (5xx, network) keep the quiet error line with Retry.

## 5.0.0

### Major Changes

- [#196](https://github.com/DavideCarvalho/nestjs-telescope/pull/196) [`afa6a43`](https://github.com/DavideCarvalho/nestjs-telescope/commit/afa6a43a90020308a9e20ff611b81333e3b2c17e) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - **Breaking: the client speaks the Aviary list API of `@dudousxd/nestjs-telescope` 5, and needs it.**

  - `client.entries({ type, tag, traceId, batchId, familyHash, search, after, first })` sends `filter[...]` / `after` / `first` (was `cursor` / `limit`) and resolves `{ data, meta, partial? }`; `Page<T>` is now `{ data, meta: CursorPageMeta, partial? }` (was `{ data, nextCursor, partial? }`). New types `CursorPage`, `CursorPageMeta`, `OffsetPage`, `OffsetPageMeta`, `CursorPageRequest`.
  - `client.tags(prefix, { search, after, first })` resolves `CursorPage<TagCount>` (was `TagCount[]` with `limit` / `offset`).
  - `client.queueJobs(driver, queue, state, { after, first })` resolves `CursorPage<QueueJob>` (was `JobPage` with `cursor` / `limit`); `JobPage` is no longer re-exported from `./client`.
  - `client.traces(window, size)` resolves `{ data, scanned, truncated }` (was `{ traces, … }`, `limit`).
  - `client.profiles({ after, first })` (was `profiles(limit)`).
  - `client.ai(window, { buckets, top, size })` (was `limit`).
  - Extension table panels send `page` / `size` / `sort=-col` / `filter[col]` and read the offset list `{ data, meta }` (was `page` / `limit` / `sort` + `dir` / `filter.col` and `{ rows, total, page, limit }`). `buildTableQuery`'s `paging` is `{ page, size }`.
  - `useTraces(window, size)`, `useProfiles(first)`, `useQueueJobs(…, { after, first })`; `useTagsInfinite` pages by cursor.

### Patch Changes

- Updated dependencies [[`afa6a43`](https://github.com/DavideCarvalho/nestjs-telescope/commit/afa6a43a90020308a9e20ff611b81333e3b2c17e)]:
  - @dudousxd/nestjs-telescope@5.0.0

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

## 4.0.0

### Major Changes

- [#188](https://github.com/DavideCarvalho/nestjs-telescope/pull/188) [`1242fd8`](https://github.com/DavideCarvalho/nestjs-telescope/commit/1242fd889bcdb43037b08ec781f04de1fa1a7440) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Require Node.js 24 or newer: `engines.node` is now `>=24` (was `>=20`). CI tests on Node 24 and 26. `@dudousxd/nestjs-telescope` depends on `better-sqlite3` 12.11.1 (was 11.10.0, which neither ships a prebuild for nor compiles on Node 26).

  Removed, with no replacement alias (see the docs' Upgrading page):

  - `@dudousxd/nestjs-telescope`: the `alerts.webhookUrl` option. Use `alerts.channels: [webhookChannel(url)]`, which sends the same payload. `alerts.channels` is now required.
  - `@dudousxd/nestjs-telescope-ui`: `BarChartCard`'s `onBarClick` prop (use `onSelect`), and the `chartTheme`, `tooltipContentStyle`, `tooltipLabelStyle`, `tooltipItemStyle` and `axisTickStyle` exports (`ChartContainer` and `ChartTooltipContent` style the charts). `TelescopeMeta`'s `tracesEnabled`, `ai`, `entryTypes`, `dashboards` and `profiling` are now required, as the server always sends them.

### Patch Changes

- Updated dependencies [[`1242fd8`](https://github.com/DavideCarvalho/nestjs-telescope/commit/1242fd889bcdb43037b08ec781f04de1fa1a7440)]:
  - @dudousxd/nestjs-telescope@4.0.0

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

### Patch Changes

- Updated dependencies [[`1a1d056`](https://github.com/DavideCarvalho/nestjs-telescope/commit/1a1d0560b680349d4e1ce142a61910ddebcb9ae2)]:
  - @dudousxd/nestjs-telescope@3.0.0

## 2.0.1

### Patch Changes

- [#179](https://github.com/DavideCarvalho/nestjs-telescope/pull/179) [`3f6437a`](https://github.com/DavideCarvalho/nestjs-telescope/commit/3f6437ae527264cc5acbbd4be7c0b9ab060cfdc9) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Republish the 2.0 release as 2.0.1. The 2.0.0 versions on npm are an old accidental build from 2026-06-05 (deprecated at the time), so `changeset publish` skipped them as "already published" and `^2.0.0` installs that June build. 2.0.1 is the real 2.0: the first-party NestJS integration and route protection release, with no further changes.

## 2.0.0

### Major Changes

- [#178](https://github.com/DavideCarvalho/nestjs-telescope/pull/178) [`3222eae`](https://github.com/DavideCarvalho/nestjs-telescope/commit/3222eae574429a9807784ba413e8f0e43c3d98d3) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - **Breaking:** the page is now protected only with `@nestjs/authentication` + `@nestjs/authorization`. Add a `decorators` option to `TelescopeUiModule.forRoot` / `forRootAsync` (static top-level on the async variant): the class decorators go on the dashboard controller, which is also marked open to `@nestjs/authorization`'s deny-by-default global guard; a `Can()` passed in `decorators` is still enforced. With `NODE_ENV=production`, mounting the page with no `decorators` (an empty array counts as none) fails the boot (the rule checks that decorators are present, not that they enforce auth); `routes: false` always boots.

  Removed: the `guards` and `dashboardAuth` options (and `unauthenticatedPage`), the SPA's sign-in screen, sign-out button and `client.auth.*` methods, `meta.auth` in the client types, and the session-minting console launcher (`openTelescopeConsole`, `mintTelescopeConsoleSession`, `telescopeConsoleSessionUrl`, `ConsoleSessionError`, `useOpenTelescopeConsole`, `openTelescopeConsoleMutationOptions`, `<OpenTelescopeConsoleButton>` and the `./react/console` subpath). `telescopeConsoleUrl` stays in `./client`.

  Migration: `guards: [G]` → `decorators: [UseGuards(G), Can(Policy, 'view')]` (pass the same list to `TelescopeModule`); `dashboardAuth` → your app's own sign-in through `@nestjs/authentication` (the page authenticates from your app's cookie); the launcher → a plain link to `telescopeConsoleUrl(basePath)`.

- [#178](https://github.com/DavideCarvalho/nestjs-telescope/pull/178) [`3222eae`](https://github.com/DavideCarvalho/nestjs-telescope/commit/3222eae574429a9807784ba413e8f0e43c3d98d3) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Add `routes: false` to `TelescopeUiModule.forRoot` / `forRootAsync` (static top-level on the async variant): no controller is mounted, and `TelescopeUiController` and `TELESCOPE_UI_OPTIONS` are now exported (the module exports the options provider), so you can serve the page from your own subclass protected with `@Can(...)` / `@UseGuards(...)`.

### Minor Changes

- [#178](https://github.com/DavideCarvalho/nestjs-telescope/pull/178) [`3222eae`](https://github.com/DavideCarvalho/nestjs-telescope/commit/3222eae574429a9807784ba413e8f0e43c3d98d3) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Cards and nav entries for the entries `@dudousxd/nestjs-telescope-official` records from NestJS's first-party channels: `resilience` (Resilience), `workflow` (Nest workflows) and `auth` (Auth). Each card shows the event as a badge (red for a refusal or failure), its subject (the policy and entrypoint, the workflow and step, or the user / the denied `Policy.ability`), every scalar field the entry carries, the error, and the workflow output or status. The entries table labels them by event and subject, and labels `mail` entries `[status] subject`.

### Patch Changes

- Updated dependencies [[`3222eae`](https://github.com/DavideCarvalho/nestjs-telescope/commit/3222eae574429a9807784ba413e8f0e43c3d98d3), [`3222eae`](https://github.com/DavideCarvalho/nestjs-telescope/commit/3222eae574429a9807784ba413e8f0e43c3d98d3), [`3222eae`](https://github.com/DavideCarvalho/nestjs-telescope/commit/3222eae574429a9807784ba413e8f0e43c3d98d3)]:
  - @dudousxd/nestjs-telescope@2.0.0

## 1.26.0

### Minor Changes

- [#175](https://github.com/DavideCarvalho/nestjs-telescope/pull/175) [`a884482`](https://github.com/DavideCarvalho/nestjs-telescope/commit/a884482066c847c7dfbb24945f50c72ba5b92d51) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - AI usage and agent run timings are first-class.

  - **AI screen** (`#/ai`): spend over the window (total, platform and estimated shares, by feature, model and top payers, over time), agent runs with a queue / model / tools bar, steps, tool calls, cost, model and status, the slowest and most expensive runs, a per-step breakdown with links to the trace waterfall, and the calls nobody priced. Backed by `GET <path>/api/ai`, summarized from the `aviary:agent:*` entries `@dudousxd/nestjs-agent` 1.38.0+ (core 0.60.0+) records. An app on an older agent lib gets an empty state that says so.
  - **Metrics** `aviary_ai_cost_usd_total`, `aviary_ai_tokens_total`, `aviary_ai_audio_seconds_total`, `aviary_ai_requests_total` (counters, as Prometheus names them) and `aviary_agent_run_duration_ms`, `aviary_agent_run_queue_ms`, `aviary_agent_run_model_ms`, `aviary_agent_run_tools_ms`, `aviary_agent_tool_duration_ms` (histograms), read straight from the diagnostics channels. No actor, run or thread attributes.
  - `aiMetrics: { prometheus: true }` serves them at `GET <path>/api/metrics` (Prometheus text format) behind the API gate. Off by default.
  - `TelescopeAiMetricsExporter` (`-otel`) pushes them over OTLP/HTTP from a private `MeterProvider`, with its own endpoint. `@opentelemetry/sdk-metrics`, `@opentelemetry/exporter-metrics-otlp-http` and `@opentelemetry/resources` are optional, lazily loaded peers.
  - An importable Grafana dashboard ships at `@dudousxd/nestjs-telescope-otel/grafana/aviary-ai-dashboard.json`.
  - `StackedAreaChartCard` takes an optional `colors` map.

## 1.25.0

### Minor Changes

- [#165](https://github.com/DavideCarvalho/nestjs-telescope/pull/165) [`6a1ecea`](https://github.com/DavideCarvalho/nestjs-telescope/commit/6a1ecea013ea550167c362b69fcc74f27ec1c749) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - `Page` gains an optional `partial` flag, and the dashboard says when a listing is incomplete

  A store sets `partial: true` on a `get()` page when it answered from a subset of its data — a tiered store whose cold tier could not be read returns its hot entries this way instead of failing. The flag is additive (absent means complete), passes through `GET /entries`, `GET /profiles` and the MCP `list_entries` tool, and the entries list shows a non-blocking notice that older entries are unavailable while the rows it did get stay usable.

## 1.24.1

### Patch Changes

- fix(deps): update dependency @base-ui/react to v1.8.0 ([#138](https://github.com/DavideCarvalho/nestjs-telescope/issues/138))

## 1.24.0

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

## 1.23.1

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

## 1.23.0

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

## 1.22.1

### Patch Changes

- [#80](https://github.com/DavideCarvalho/nestjs-telescope/pull/80) [`1378075`](https://github.com/DavideCarvalho/nestjs-telescope/commit/137807549d64889222d9119534b8e8be4d5c7651) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Stop a provider that ignores `query.page` from freezing a paged table's pager.

  `PagerControls` read its current page off the **response**, and its handlers computed `page ± 1`
  from that. When a provider answers with a pinned page — as `@dudousxd/nestjs-agent-telescope`'s
  did, reading `?page=2` as a string and returning page 1 for every request — the result was not a
  stale number but a dead control: the first click moves the caller's state to 2 and refetches, the
  response still says 1, so the second click asks for 2 again, the state does not change, React skips
  the re-render, and neither button does anything again short of a page reload. Prev never re-enables.

  `PanelView` now takes an optional `requestedPage` — the page the caller has asked for — and prefers
  it over the response's. `ExtensionDashboardPage` passes its own paging state, so every click keeps
  advancing and the worst a broken provider can do is fail to change the rows: visible, and
  recoverable with Prev. Panels whose provider honours paging are unaffected, since the two values
  agree; a caller that passes no `requestedPage` still reads the page off the response exactly as
  before.

## 1.22.0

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

## 1.21.1

### Patch Changes

- [#75](https://github.com/DavideCarvalho/nestjs-telescope/pull/75) [`f5ba9bf`](https://github.com/DavideCarvalho/nestjs-telescope/commit/f5ba9bf29c16b55244cf05e41f12e31a202919cd) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Stop an extension dashboard's tables from painting outside their cards.

  A `table` panel was the one surface in the console still rendering hand-rolled `<table>` markup:
  it never moved onto the vendored shadcn `Table` when that primitive landed, so it also never got
  the scroll container the primitive brings. That matters because a section lays its panels out as
  a `grid-cols-N` of equal cells, and a card is routinely narrower than the table inside it — a
  7-column table in a `cols: 3` section. `w-full` is only a _preferred_ width: `table-layout: auto`
  still lays the table out at its min-content width, and with nothing clipping it the remaining
  columns painted over the neighbouring panel.

  Measured on flip's `durable.workflows` dashboard: a 379px card holding a 633px "Worker health"
  table (its `STATUS` column landed on top of the panel to its right), and a 575px card holding a
  1154px "Workers" table. `agent.overview` had the same break — `COST (USD)` and `LAST ACTIVITY`
  rendered outside their cards.

  - Both table variants, paged and not, now render through `Table`/`TableHeader`/`TableBody`/
    `TableRow`/`TableHead`/`TableCell`, so a table too wide for its card scrolls inside it and
    every panel keeps the same row height, header casing and divider colour as the rest of the app.
  - Cells are `whitespace-nowrap`. Wrapping is what turned durable's "Workers" panel into
    three-line rows; with a scroller in place, a long worker id belongs on one line behind a
    scrollbar.
  - The pager's prev/next are the vendored `Button` (`outline`/`xs`) rather than bare `<button>`s.

## 1.21.0

### Minor Changes

- [#73](https://github.com/DavideCarvalho/nestjs-telescope/pull/73) [`5203512`](https://github.com/DavideCarvalho/nestjs-telescope/commit/520351225a9f0f754e11cc7ef3e28a17d4499d11) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Adopt the Aviary console design tokens and a vendored shadcn-on-Base-UI primitive layer.

  The dashboard was authored against hardcoded Tailwind `zinc`/`emerald` utilities — the only
  Aviary console with no token vocabulary at all. It now declares the canonical tokens from
  `AVIARY-UI.md` (`--bg`, `--panel`, `--panel-2`, `--line`, `--line-soft`, `--text`, `--muted`,
  `--good`, `--warn`, `--bad`, `--live`, `--accent`) and consumes them through Tailwind semantic
  colours, so it reads as a sibling of the agent, durable and media consoles rather than a stranger.

  - **Light mode actually works.** It was a block of `.light .bg-zinc-900 { … }` overrides that
    covered only the utilities someone had remembered to list, leaving mid-grey panels and
    unreadable status text. The tokens are now declared twice — dark under `:root`, light under
    `.light` — so every token-based surface, border, label and status flips with the theme.
  - **Telescope's accent is magenta** (`#e879f9`). Its de-facto accent was emerald-400, which is
    byte-identical to `--good`: the same hue meant both "healthy" and "interactive", side by side
    on the Overview page. Magenta clears `--good`, `--warn`, `--bad`, `--live`, agent's violet and
    media's cyan.
  - **Vendored shadcn primitives** under `src/react/ui/` on Base UI — `Button`, `Badge`, `Input`,
    `Table`, `Select`, `Tabs`, `Tooltip`, `Dialog` — wired so shadcn's semantic classes resolve to
    the Aviary tokens. Note that shadcn's `accent` is a _hover surface_, so the brand hue is
    exposed as `brand`/`--accent` and never as `bg-accent`.
  - The command palette and the queue job drawer are now one `Dialog` implementation instead of
    two hand-rolled overlays, and the two native `<select>` popups (which the OS drew, unthemed)
    are now themable listboxes.

  `cacheBadge()` and `inertiaBadges()` gain a `variant` field naming the semantic `Badge` variant.
  `className` is unchanged in shape and still returned, so existing callers keep working; prefer
  `variant` in new code.

  Also fixes a long-standing packaging bug this work's bundle check surfaced: the `./react` barrel
  reaches `recharts`, `react-router-dom` and `reflect-metadata`, none of which this package declared
  — the exact failure that once broke a host's client build. They are now declared as optional peer
  dependencies. `@base-ui-components/react`, `class-variance-authority`, `clsx` and `tailwind-merge`
  are `dependencies`, because this package publishes React source that hosts bundle. A new
  `published-graph.spec.ts` bundles each published entry with esbuild and asserts every package it
  reaches is declared, so this cannot regress silently.

### Patch Changes

- [#71](https://github.com/DavideCarvalho/nestjs-telescope/pull/71) [`68e4052`](https://github.com/DavideCarvalho/nestjs-telescope/commit/68e40523200c699dae3a376752b8604d3d68ef1f) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Bound the React peer ranges to the majors this package is actually built and tested against.

  `react` and `react-dom` were declared `>=18.0.0` and `@tanstack/react-query` `>=5.0.0` — open-ended
  ranges that claim support for every future major. React 20 and Query 6 do not exist yet and
  certainly are not tested here, so the declaration was a promise the package cannot keep; a consumer
  on a future major would get no warning and a runtime surprise instead.

  Now `^18.0.0 || ^19.0.0` and `^5.0.0`. Both majors are real: the package builds and tests against
  React 18, and its `./react/console` launcher is consumed from a React 19 host.

  No behaviour change — peer ranges only affect what a package manager warns about on install.

## 1.20.1

### Patch Changes

- [#69](https://github.com/DavideCarvalho/nestjs-telescope/pull/69) [`acdfacb`](https://github.com/DavideCarvalho/nestjs-telescope/commit/acdfacba22495b6517bf89d7e50a25d3032c1933) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Clear the console launcher's pending state when the page is restored from the back/forward cache.

  `useOpenTelescopeConsole` deliberately keeps `isPending` set after a successful mint so the button
  does not flicker back to idle on a page that is navigating away. With bfcache the page does not die:
  pressing Back restored the launcher with its React state intact, leaving a permanent "Opening…"
  spinner on a button that could never be clicked again. The hook now listens for `pageshow` and
  resets only when `event.persisted` is true, so a fresh load and a mint that is still genuinely in
  flight both keep the original behaviour.

## 1.20.0

### Minor Changes

- [#67](https://github.com/DavideCarvalho/nestjs-telescope/pull/67) [`87c8732`](https://github.com/DavideCarvalho/nestjs-telescope/commit/87c8732006a46eeea50d1dd1536c8a9794a13ae5) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Ship the console launcher on its own subpath: `@dudousxd/nestjs-telescope-ui/react/console`.

  The launcher was only reachable from the `./react` barrel, which re-exports the whole dashboard
  component set and therefore pulls in `recharts` and `react-router-dom`. Neither is declared by this
  package, and a bundler resolves re-exported modules even when nothing references them — so a host
  that wanted nothing but the launcher button got a hard build failure on a missing dependency
  instead of tree-shaking it away.

  `./react/console` re-exports the hook, the button and the headless client primitives, and nothing
  else. Its entire dependency footprint is `react`, guarded by a test that walks the import graph.

  `./react` is unchanged and still exports the launcher, so nothing breaks.

## 1.19.0

### Minor Changes

- [#65](https://github.com/DavideCarvalho/nestjs-telescope/pull/65) [`be97836`](https://github.com/DavideCarvalho/nestjs-telescope/commit/be978365f716cbe9e120b4024abb5d0ff6129d3d) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - **React tier for the console launcher: `useOpenTelescopeConsole` and `<OpenTelescopeConsoleButton>`, exported from `@dudousxd/nestjs-telescope-ui/react`.**

  The headless `openTelescopeConsole` gave hosts the mint-then-navigate call; every host then wrote the
  same three lines of React around it — an `isPending` flag, an error slot, and a button that has to
  remember not to fire twice. Three tiers now, pick the one that fits and drop a level when it stops
  fitting:

  ```tsx
  import {
    OpenTelescopeConsoleButton,
    useOpenTelescopeConsole,
    openTelescopeConsoleMutationOptions,
  } from "@dudousxd/nestjs-telescope-ui/react";

  // 1. drop-in
  <OpenTelescopeConsoleButton
    className="btn btn-primary"
    headers={authHeaders}
  />;

  // 2. state only, your markup
  const { open, isPending, error, reset } = useOpenTelescopeConsole({
    headers: authHeaders,
  });

  // 3. openTelescopeConsole(...) from `/client` — no React at all
  ```

  - `open()` **never rejects**; the refusal lands in `error` as a `ConsoleSessionError` (with its
    `status` and `url`). It deliberately does not clear `isPending` on success, because the navigation
    is already underway and flipping back to idle flickers "ready to click again" on a page that is
    leaving.
  - `<OpenTelescopeConsoleButton>` is **unstyled on purpose** — a bare `<button>` that forwards
    `className`/`style`/every other button prop, so it inherits the host's design system instead of
    importing CSS that fights it. It renders inside the host app, not inside Telescope's own bundle.
    It disables itself and sets `aria-busy` while in flight, and renders the refusal as
    `<p role="alert">` by default: a launcher that silently does nothing reads as broken rather than
    forbidden. `renderError` substitutes that node; `renderError={null}` opts out entirely.
  - `openTelescopeConsoleMutationOptions()` returns the `{ mutationKey, mutationFn }` shape
    `useMutation` takes, so a host already on TanStack Query gets the launcher in its cache, devtools
    and error handling with no adapter — and this package still never imports `@tanstack/react-query`.

  React stays an optional peer dependency: a host that only mounts the NestJS module pulls none of
  this in. Additive only; nothing existing changes.

## 1.18.0

### Minor Changes

- [#63](https://github.com/DavideCarvalho/nestjs-telescope/pull/63) [`2d0e76e`](https://github.com/DavideCarvalho/nestjs-telescope/commit/2d0e76ee52e3a556c24b567fdb4b9e6cef25c067) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - **Headless console launcher: `openTelescopeConsole` / `mintTelescopeConsoleSession` / `telescopeConsoleSessionUrl`, exported from `@dudousxd/nestjs-telescope-ui/client`.**

  The console is entered from the HOST's app: a browser navigation to it carries no identity, so
  something inside the host has to mint the Mode A session cookie first (an XHR that _does_ carry the
  host's auth), then navigate. Every host was writing that by hand, which meant hardcoding two things
  this package owns:

  - **the session endpoint's path** — `<path>/api/auth/session`. Nothing tells a host when that moves; the break
    only shows up as a runtime 404 after a version bump.
  - **`redirect: 'manual'`** — and this one is a real trap. `fetch` follows redirects by default, so a
    host whose auth layer rewrites a 401 into a sign-in redirect gets a resolved 200 against the
    sign-in HTML. `response.ok` reads true, the caller navigates, and the user lands in a console with
    no session — indistinguishable from a permissions bug. The helper detects the redirect (browser
    opaque response _and_ Node/undici 3xx) and throws a message naming the likely cause.

  ```ts
  import { openTelescopeConsole } from "@dudousxd/nestjs-telescope-ui/client";

  await openTelescopeConsole({
    headers: () => ({ Authorization: `Bearer ${token()}` }),
  });
  ```

  No UI: the host owns the button, the page and the copy. `headers` accepts a sync or async function
  so a refreshing token is read at call time rather than captured at wiring time. `fetch` and
  `navigate` are injectable (tests, routers, non-browser callers). A refused mint throws
  `ConsoleSessionError` (carrying `status` and `url`) and **does not navigate** — a denied user gets a
  real error instead of the console's "no session" page.

  Additive only: nothing existing changes.

## 1.17.0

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

## 1.16.1

### Patch Changes

- [`c07d42a`](https://github.com/DavideCarvalho/nestjs-telescope/commit/c07d42a756e77b54ec92db4249ec060d9556e21c) - Docs + regression tests confirming `dashboardAuth`'s `login` hook already receives the submitted password verbatim end-to-end — including an empty string, since the built-in login screen never marks the field `required` and the auth controller only checks it's a string, not a non-empty one. No code path was blocking empty passwords; this closes the gap for hosts whose `login` hook gates on username alone (e.g. email must be an active admin) and deliberately ignores the password. Documented the pass-through in the `dashboardAuth` reference and added tests asserting: the hook is called with `''`, a hook rejecting an empty password still uniform-fails with `401`, and a hook accepting one mints the session.

## 1.16.0

### Minor Changes

- [`46f6bd4`](https://github.com/DavideCarvalho/nestjs-telescope/commit/46f6bd491c962f694ed41066f47da4da29671c3f) - First-class `guards` (+ `imports`) options for the Telescope console, mirroring `@dudousxd/nestjs-agent`'s dashboard module: `TelescopeModule.forRoot`/`forRootAsync` and `TelescopeUiModule.forRoot`/`forRootAsync` now accept `guards: Array<Type<CanActivate> | CanActivate>` fronting the console's controllers, plus `imports` resolving a class guard's own dependencies.

  This closes the auth seam for hosts with header-only auth: a full-page navigation to the dashboard carries no `Authorization` header, so there was previously no way to hang a cookie/session guard on the page itself. Pass the SAME `guards` (and `imports`) to both modules — they're independent options in separate packages. On core, `guards` **appends** to (never replaces) the existing `TelescopeGuard` gate (`authorizer` / `dashboardAuth` / dev-open-prod-closed default); on `-ui`, `TelescopeUiController` had no guard of its own, so it's a plain replace. See the new "Securing the console with your own guards" docs section.

## 1.15.0

### Minor Changes

- [`dbaf8d2`](https://github.com/DavideCarvalho/nestjs-telescope/commit/dbaf8d2c00c08bc03c8df874cabc0c48741d712f) - Ext-dashboard tables paginate: a table panel may declare `paged: true` — the renderer adds
  prev/next + "Page X of Y" and re-resolves the provider with `query.page`/`query.limit`, expecting
  `{ rows, total, page, limit }`. Non-paged tables are byte-identical. `LinkSpec` documents the two
  href conventions (in-app hash routes — including the trace view at `#/traces/{traceId}` — vs host
  console paths); hash hrefs already navigate in-app.

## 1.14.0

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

## 1.13.0

### Minor Changes

- [#31](https://github.com/DavideCarvalho/nestjs-telescope/pull/31) [`53c944f`](https://github.com/DavideCarvalho/nestjs-telescope/commit/53c944f8dd66540813c1ea45fa751b192a0946b3) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Cross-link entries and harden extension empty states. The entry detail view gains
  a "Related" panel — jump to every entry of the same family, to the originating
  request a non-request entry was recorded under, or to the queue console for a job.
  Extension dashboard `table` and `topN` panels now render an explicit "No data in
  this window" state instead of a blank/broken-looking panel.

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

## 1.12.1

### Patch Changes

- [#29](https://github.com/DavideCarvalho/nestjs-telescope/pull/29) [`a79c3fa`](https://github.com/DavideCarvalho/nestjs-telescope/commit/a79c3fa6f77c8d02a4150325f082d66d9fdc9227) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Ship TanStack Intent agent skills (SKILL.md) inside the package.

## 1.12.0

### Minor Changes

- [`74a6563`](https://github.com/DavideCarvalho/nestjs-telescope/commit/74a6563557521edec413b0691a011f9568e140cc) - Surface the Inertia v3 render metadata in the entry detail UI: new **Prepend** and **Rescued** prop rows, a **Once cache** section (cache key → prop, with expiry), a **Scroll** section showing the infinite-scroll cursor (`prev ← current → next`, reset), and **except-once** chips on the partial-reload panel. All fields are read defensively, so older diagnostic payloads still render.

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

### Patch Changes

- [`895ebf2`](https://github.com/DavideCarvalho/nestjs-telescope/commit/895ebf2adb0342a3c648f5c22b27df94328a08da) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Add a **Workflows** nav tab for durable-workflow entries. The dashboard now knows the `durable`
  entry type (recorded by `@dudousxd/nestjs-durable-telescope`'s watcher), so when a host registers
  that watcher the sidebar shows a "Workflows" tab listing every workflow run/step lifecycle event,
  tagged by `workflow:<name>` / `kind:<local|remote|sleep|signal>`. Without the watcher registered the
  tab stays hidden, like every other watcher-driven nav item.

## 1.7.0

### Minor Changes

- [`4a610c3`](https://github.com/DavideCarvalho/nestjs-telescope/commit/4a610c3a3b71d1daa4180da0e92a88a2d7b10472) - Add the Inertia debug panel. The dashboard now renders a rich detail view for
  `inertia` entries (`InertiaBody`): rendered component header with status/partial
  badges, a red version-mismatch (409) callout, the partial-reload Kept/Excluded
  columns, prop classification chips (shared/final/optional/once/merge/deep-merge
  with `matchPropsOn` annotations), deferred groups, the resolved-props tree
  (showing the Recorder's redaction/truncation markers verbatim), history flags and
  page size. Adds `InertiaBadge` (409 / partial / deferred / size chips), an
  `inertia` list summary, and an `Inertia` nav tab that self-hides until the
  `InertiaWatcher` is installed.

### Patch Changes

- [`10c76f1`](https://github.com/DavideCarvalho/nestjs-telescope/commit/10c76f1c0d9c1034e5bffca2d9775cd16e553200) - Inertia panel polish: log on record failure (was silently swallowed) and warn once on
  an unsupported diagnostic version; collapse `InertiaContent` to
  `Omit<InertiaRenderDiagnostic, …>` with a destructure-rest copy; make the
  `isInertiaDiagnostic` guard honest about what it proves; render the Inertia badge in
  the entries table (parity with the cache badge); data-drive the props rows. Adds a
  committed cross-repo wire-contract fixture (`inertia-render.v1.json`) so producer
  drift fails a test.

## 1.6.0

## 1.5.0

### Minor Changes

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

- [`bc3a0df`](https://github.com/DavideCarvalho/nestjs-telescope/commit/bc3a0df784f31a82753725d9c5e86d75380fee13) - Client error ingestion — Telescope as the frontend error reporter.

  A new **public** endpoint, `POST <telescope>/api/client-errors`, lets browsers report errors directly to Telescope instead of a hand-rolled reporter. Reports are recorded as `client_exception` entries through the normal pipeline, so they compose with everything: the `new-exception` alert, per-type prune/archive, and the dashboard.

  - **Opt-in & ungated.** Configure via `clientErrors: { enabled, maxBodyBytes?, rateLimit?, authorize? }`. Disabled by default (a public surface is opt-in) — while off the endpoint returns 404. It carries no dashboard guard (ordinary users' browsers hit it).
  - **Untrusted-body validation.** Dependency-free structural validation: `message` required, every other field optional with type checks + length caps (message ≤ 2 KB, stack/componentStack ≤ 16 KB, url/userAgent ≤ 2 KB). Invalid → 400 with no echo of the payload. Over the byte cap → 413.
  - **Per-IP rate limit.** A bounded in-memory token bucket (default 60/min, ~10k IPs with oldest-IP eviction). Over the limit → 429. Per-pod best-effort (the effective limit is `perMinute × pods` in a multi-replica deployment).
  - **`authorize` hook.** Runs first; `false` → 403 (a throw is a fail-closed denial). Lets hosts validate a session cookie/header.
  - **Composes.** Records `type: client_exception` with a family hash from name + message + top stack frame (the server exception interceptor now uses the same scheme, so both sources group identically), the `failed` / `client` / `user:<id>` tags, and the captured client IP. The `new-exception` rule now fires for `client_exception` too, using the browser URL and user-agent in place of a server route.
  - **Dashboard.** A new watcher-driven **Client errors** tab (shown only when `clientErrors` is enabled) with a detail view rendering message, stack, component stack, URL, and user-agent.

  See the new recipe: _Reporting frontend errors_.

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

## 1.2.0

### Minor Changes

- [`0ba0c24`](https://github.com/DavideCarvalho/nestjs-telescope/commit/0ba0c24ac68c34ad75fe51775dc7089e308c3126) - Three dashboard improvements:

  - **Criticality-first Overview.** The Overview is reorganized so operational triage sits above the fold: a focused stat row (Requests, **Error rate** = exceptions ÷ requests over the window — red above 5%, Failed jobs, and **Slow requests** = routes over their p99 budget), then Recent failures, a newly-mounted **N+1 query hotspots** card, Slowest, and a **Queues needing attention** card that lists only queues with failed jobs or a large pending backlog (and says "All queues healthy" when clean). Trends and Telescope self-health (throughput, by-type, server, health, retention) move below. All figures derive from data already served by `/pulse` and `/queues` — no new endpoints.
  - **Watcher-driven navigation.** The sidebar Watchers list renders only types whose watcher is registered (from `meta.watchers`); `request` and `exception` always show, direct URLs to hidden types still work, and everything shows while `meta` is loading (no flash of hidden nav).
  - **Dedicated User filter.** The entries filter bar gains a User combobox over the `user:` tag namespace (bare ids + counts); selecting one applies the `tag=user:<id>` filter but renders as a `User: <id>` chip, and a `user:` tag arriving via `?tag=` (the entries-table pivot links) is recognized and shown in the User control instead of the generic tag chip.

## 1.1.0

### Minor Changes

- [`8d91d59`](https://github.com/DavideCarvalho/nestjs-telescope/commit/8d91d59563d731e9125bef65a38651c96ec06e0b) - Gate the dashboard SPA behind `dashboardAuth` when the host enables it.

  On boot the SPA calls `GET /auth/me` and branches three ways:

  - **disabled** (auth not configured → `404`): renders the dashboard exactly as
    before, with no auth UI.
  - **authenticated** (`200`): renders the dashboard plus a **Sign out** button in
    the header (next to the theme/live-tail toggles).
  - **unauthenticated** (`401`): renders an **AuthScreen** chosen from the modes in
    the `401` body — a username/password **Sign in** form (`login` mode, inline
    "Invalid credentials" on failure) or an "Open Telescope from your application"
    instruction card with a **Retry** button (`session`-only mode).

  A `401` from any API call mid-session (expired cookie) flips the app back to the
  AuthScreen automatically. The client gains `auth.me()`/`auth.login()`/
  `auth.logout()`; cookies ride along on the existing same-origin `fetch`, so
  there are no transport changes. With `dashboardAuth` unset, behavior is
  unchanged.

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

### Patch Changes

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

- Updated dependencies [[`c2423f3`](https://github.com/DavideCarvalho/nestjs-telescope/commit/c2423f330be3f9b92c0dbf2348220bf8740dab86), [`d8173d4`](https://github.com/DavideCarvalho/nestjs-telescope/commit/d8173d4c5d362814aa0fcdb0bfb35fd353b3d1a8), [`d200d15`](https://github.com/DavideCarvalho/nestjs-telescope/commit/d200d158f927e6a67396e594b32bfd0a0b3424e4), [`953ae12`](https://github.com/DavideCarvalho/nestjs-telescope/commit/953ae12fd35e42df3b806d6bbec6b49e3e3c71fb), [`4ceb884`](https://github.com/DavideCarvalho/nestjs-telescope/commit/4ceb8846b7307cf522d841c909d7eaf7fcb1aa4e), [`15e3e90`](https://github.com/DavideCarvalho/nestjs-telescope/commit/15e3e903d82616966342feeb966fbd44ad6a2631)]:
  - @dudousxd/nestjs-telescope@2.0.0

## 1.0.0

### Minor Changes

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

- [`d3ccf7d`](https://github.com/DavideCarvalho/nestjs-telescope/commit/d3ccf7dfdbe515b7efe134ca0d7d0cfb901bc8a2) - Add a "Telescope health" card to the Overview page rendering `GET /health`:
  per-capture cost (µs), buffer pressure + high-water, flush durations, and dropped
  count (green when keeping up, red with an overflow/store breakdown when shedding).
  Makes Telescope's own overhead visible at a glance.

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

- [`9b6f12f`](https://github.com/DavideCarvalho/nestjs-telescope/commit/9b6f12f8b00f847f52c1adaa043c1e32d0b64598) - Add the live queue management console. The Queues area now leads with a
  master-detail manager (`#/queues`): a live queue list with per-state count
  badges and paused indicators, state tabs, a dense job table with cursor-based
  "Load more", and a slide-over job detail drawer (pretty-printed payload/opts,
  timestamps, attempts, and stacktrace for failures). Retry / remove / promote
  and "Retry all failed" actions render only when the driver advertises the
  action and `mutationsEnabled` is true (server-side default-deny still enforced;
  403s surface a friendly "Not authorized" hint). The Phase-3 throughput/runtime
  metrics now live under a `Metrics` sub-tab (`#/queues/metrics`) so there is a
  single, coherent "Queues" nav entry.

- [`ba7eeae`](https://github.com/DavideCarvalho/nestjs-telescope/commit/ba7eeaeb23da9d054f5ef40b769f7738607305e6) - Add a gated "Redrive DLQ" action to the queue management UI. On the failed tab /
  queue header, `RedriveDlqButton` is shown only when the driver advertises
  `'redrive'` (`capabilities.actionsByDriver[driver]`) and `mutationsEnabled` is
  true — so it surfaces for SQS-style DLQ drivers and stays hidden for BullMQ. It
  confirms before firing (it moves messages back to the source queue) via the
  existing `useQueueAction()` with `action: 'redrive'`, and a 403 surfaces inline as
  "Not authorized".

- [`3778c8d`](https://github.com/DavideCarvalho/nestjs-telescope/commit/3778c8d9fbbfeb96e0e32b5ebed63751a9debcd7) - Add Laravel-Telescope-style per-type navigation and entry filtering to the
  dashboard UI. The chrome is now a left sidebar with the existing top-level nav
  (Overview, Entries, Pulse, Queues) plus a grouped "Watchers" section linking to
  each entry type (Requests, Queries, Exceptions, Jobs, Mail, Cache, Schedule,
  HTTP Client), each with a per-type color dot and routing to the entries list
  pre-filtered to that type via `#/entries/<type>`. The entries list gains a
  compact filter bar: an active-type chip with a clear affordance, a tag text
  filter wired into the backend-supported `tag` query param, a "Clear filters"
  control, and type/tag-aware empty states. Entry detail moves to
  `#/entries/view/:id` to disambiguate from the per-type list route.

- [`25fcff4`](https://github.com/DavideCarvalho/nestjs-telescope/commit/25fcff41ea9783d8a8085f5a2b7358464d3d74be) - Add a Horizon-style Overview landing page (now the index route `#/`) with a stat
  cards row (entries, requests, exceptions, jobs, jobs/min, failed jobs), a
  throughput area chart, a by-type stacked-area chart, and recent-failures /
  slowest lists linking to entry detail. Introduce dark-themed Recharts chart
  primitives (`AreaChartCard`, `StackedAreaChartCard`, `BarChartCard` + shared
  `chart-theme`), exported from `/react`, with all Recharts imports isolated to
  `src/react/components/charts/*`. Re-skin the Pulse throughput-by-type and the
  Queues failure-rate visualizations onto the new charts.

- [`c0804b9`](https://github.com/DavideCarvalho/nestjs-telescope/commit/c0804b96523deeb92762a03aa6b1ccee16598cef) - Add a global live-tail pause/resume toggle to the dashboard. A `Live`/`Paused`
  control in the header freezes all polling so you can inspect a moment in time.
  `TelescopeProvider` now exposes a live-tail flag via `useLiveTail()`/`usePaused()`,
  and every polling query hook (entries, meta, pulse, stats, queues, timeseries,
  traces, live queues, queue jobs) sets `refetchInterval: false` while paused and
  resumes at the normal interval when live. Default is live (unchanged behavior).
  Manual navigation/clicks still fetch — only the interval is gated.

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

- [`f144584`](https://github.com/DavideCarvalho/nestjs-telescope/commit/f144584f7be7bda2a1189ddfd0b9fd461d2e1e86) - Turn the entries tag filter into an accessible autocomplete. Typing now queries
  `GET /telescope/api/tags?prefix=` and surfaces matching tags with their entry
  counts (top 10, sorted by count desc); picking one applies it as the active tag
  filter and shows a clearable chip. Adds a `tags(prefix?)` client method and a
  `useTags(prefix)` hook (non-polling reference data) plus the `TagCount` type.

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

- [`205eabe`](https://github.com/DavideCarvalho/nestjs-telescope/commit/205eabe2c3a34496f2dea608e89887407f4997df) - Add a Cmd+K / Ctrl+K command palette and a light/dark theme toggle to the
  dashboard. The palette is a centered modal (backdrop/Escape close, focus-trapped
  input, ArrowUp/Down wrapping highlight, Enter to navigate via the hash router)
  whose action list is built from `ENTRY_TYPES` plus the static page targets so it
  stays in sync. A header "⌘K" badge also opens it. The theme toggle (dark default)
  persists to `localStorage`, restores on load, and applies a `light`/`dark` root
  class; a scoped `.light` stylesheet flips the most common dark surfaces, text, and
  borders for a usable light mode (full per-component theming is a follow-up).

- [`7797a2a`](https://github.com/DavideCarvalho/nestjs-telescope/commit/7797a2a1554aff49bb59f5ca1b204974a7e04a41) - Render the new `event` and `log` entry types: nav entries (Events/Logs), an event
  detail (name + pretty payload + listener count) and a log detail (level badge +
  message + context), plus table summaries (`event` name / `[level] message`).

- [`8dcded2`](https://github.com/DavideCarvalho/nestjs-telescope/commit/8dcded2a46582799e8176a83136a56cd1ac1f7fb) - Richer dashboard charts: per-type stacked-bar throughput (with a legend) on the
  Pulse page, and a per-queue throughput sparkline column on the Queues page (via
  a `tag`-filtered timeseries). New `StackedBars` / `QueueSparkline` components +
  `stackedBarLayout`/`deriveTypes`/`colorForType` helpers exported at `/react`;
  `QueuesPanel` gains an optional `sparkline` render-prop.

- [`d4c3986`](https://github.com/DavideCarvalho/nestjs-telescope/commit/d4c398631c2a77867b26a4b9bc86db073d9dd8c3) - Complete the dashboard with Pulse (per-type counts, slowest entries, top
  exceptions, N+1 hotspots) and Queues (throughput, failure rate, runtime/wait
  percentiles) views, each with a window selector. Typed the `pulse()`/`queues()`
  client responses and exported `PulsePanel`/`QueuesPanel`/`WindowSelect` at
  `/react`. Added an e2e that serves the real built bundle.

- [`e995e26`](https://github.com/DavideCarvalho/nestjs-telescope/commit/e995e266c87673f865164e76c7c930eb5170f6ac) - Show a request's batch as a compact timeline/waterfall in the entry detail. When
  viewing a `request` entry that captured children (queries, cache, jobs, …), a new
  `RequestTimeline` renders one row per batch entry ordered by `sequence`: a type
  dot, a short label, a horizontal duration bar scaled to the slowest entry in the
  batch, and the `durationMs`. Each row links to that child's detail. This makes
  "where did the time go in this request" obvious without leaving for a trace
  viewer. Null-duration children render with a minimal bar, and large batches cap
  at 50 rows with a "+N more" note.

### Patch Changes

- [`da0aa24`](https://github.com/DavideCarvalho/nestjs-telescope/commit/da0aa245b4efac6b95037339b0b81b50305bf9d9) - Serve the dashboard `index.html` with `Cache-Control: no-store` and the hashed
  asset bundles with a long immutable cache. Previously index.html had no cache
  headers, so browsers kept loading a stale bundle across upgrades — the classic
  "a widget is stuck loading / shows old labels after deploying a new version".
- Updated dependencies [[`73b50ad`](https://github.com/DavideCarvalho/nestjs-telescope/commit/73b50ad00193127271fdec36ad080d2858045922), [`9126bb0`](https://github.com/DavideCarvalho/nestjs-telescope/commit/9126bb04777cdaec6af3b0a1c5fe6f91d055ce82), [`1f00e62`](https://github.com/DavideCarvalho/nestjs-telescope/commit/1f00e62c8e60482b64251813680a5f866ef1619a), [`090cd1f`](https://github.com/DavideCarvalho/nestjs-telescope/commit/090cd1ff871dbe46c1c877a26f90496550b5304c), [`b7326b3`](https://github.com/DavideCarvalho/nestjs-telescope/commit/b7326b33d8d55b5f1ac5de4256f5e1980278699e), [`bfc0e26`](https://github.com/DavideCarvalho/nestjs-telescope/commit/bfc0e268388b5563d05c24e4de6ff99c74d1201a), [`7797a2a`](https://github.com/DavideCarvalho/nestjs-telescope/commit/7797a2a1554aff49bb59f5ca1b204974a7e04a41), [`6817fe6`](https://github.com/DavideCarvalho/nestjs-telescope/commit/6817fe62775b1ff847fdb1038d3298e7709569e0), [`20ceb87`](https://github.com/DavideCarvalho/nestjs-telescope/commit/20ceb878cd4495dfbc7a3c71d882ae216a633757), [`1dd4db0`](https://github.com/DavideCarvalho/nestjs-telescope/commit/1dd4db0f3cd46d04b35ac112343cfb424c2d3190), [`a9f517c`](https://github.com/DavideCarvalho/nestjs-telescope/commit/a9f517c076461aef55cfb90d072ec38427ace91b), [`9d8eb65`](https://github.com/DavideCarvalho/nestjs-telescope/commit/9d8eb6562a7584801d5aa8b74491091f0fade5f9), [`418f1f0`](https://github.com/DavideCarvalho/nestjs-telescope/commit/418f1f0421948b40b25f845441a716fa4c6655c2), [`e76980d`](https://github.com/DavideCarvalho/nestjs-telescope/commit/e76980ddd7ee740f1b337a422a98ca98d97a007e), [`80c8f97`](https://github.com/DavideCarvalho/nestjs-telescope/commit/80c8f9769c8ab9ee724635086740910bc4d44ea3), [`e14ac60`](https://github.com/DavideCarvalho/nestjs-telescope/commit/e14ac603551372fc3767c63a349c509582b5e6ab), [`6fa0946`](https://github.com/DavideCarvalho/nestjs-telescope/commit/6fa0946f5543868704864af2e32793eb448ac827), [`d507547`](https://github.com/DavideCarvalho/nestjs-telescope/commit/d507547df3c13e76e90b8a97c4e3e1d8aef25bd1), [`affd07e`](https://github.com/DavideCarvalho/nestjs-telescope/commit/affd07e4cb9ee85cfabaabed424833e8c638d04a), [`6a4d8d5`](https://github.com/DavideCarvalho/nestjs-telescope/commit/6a4d8d56321d3840fe64e646130ccfdafcfb1bdd), [`c1f1ec9`](https://github.com/DavideCarvalho/nestjs-telescope/commit/c1f1ec903d470d6b884924e2713de305b61b7481), [`cad6dae`](https://github.com/DavideCarvalho/nestjs-telescope/commit/cad6dae0dba4f22e476d78c23ce2f74f7f6848e4), [`c8596c8`](https://github.com/DavideCarvalho/nestjs-telescope/commit/c8596c85712880cb235e8cce059a1d93d339e9bd), [`c4222b1`](https://github.com/DavideCarvalho/nestjs-telescope/commit/c4222b16ef4c0fc9c61694eb67033f03369ff24e), [`de29d2f`](https://github.com/DavideCarvalho/nestjs-telescope/commit/de29d2f519b1f25bc702c9dcc737d99b4751c8c9), [`10a3bc2`](https://github.com/DavideCarvalho/nestjs-telescope/commit/10a3bc224f6e0b1a237e1e7631acad70493b4c12), [`abde392`](https://github.com/DavideCarvalho/nestjs-telescope/commit/abde39264effb31b0524cc4fa89a335276c8dccb), [`8ff32a2`](https://github.com/DavideCarvalho/nestjs-telescope/commit/8ff32a2cc95775224eea3377460d91674dfda47f), [`5f2eddd`](https://github.com/DavideCarvalho/nestjs-telescope/commit/5f2eddd0ed5d72bf1de323b45870d7ddcaf64349), [`b14a201`](https://github.com/DavideCarvalho/nestjs-telescope/commit/b14a20175eae3d3017e8cbc068d367a03f634175), [`a90ef56`](https://github.com/DavideCarvalho/nestjs-telescope/commit/a90ef569ba12484bece07d8de2045e13ff2ff528), [`593bcc8`](https://github.com/DavideCarvalho/nestjs-telescope/commit/593bcc85ad6558040c62ba66bd1e5e0cbe5a6ac7), [`7b6636b`](https://github.com/DavideCarvalho/nestjs-telescope/commit/7b6636b54438427cd53ea0cbedd186b77d807169), [`e64f35a`](https://github.com/DavideCarvalho/nestjs-telescope/commit/e64f35a1bb7cae15b2ef24404888463d04f81eef), [`4892ef6`](https://github.com/DavideCarvalho/nestjs-telescope/commit/4892ef61e45e5486d34c7ec82764e6767fe8233d)]:
  - @dudousxd/nestjs-telescope@1.0.0
