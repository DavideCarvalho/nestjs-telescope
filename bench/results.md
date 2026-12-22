# Performance sweep, 2026-12

Base `596d7262` against this branch, Node 24.22.2, a shared 8-core machine under other load, so read
the ranges along with the medians. Base and branch take turns in every round. Counts (Redis
commands, bytes) do not depend on load.

    pnpm build   # here and in a checkout of the base
    node bench/overhead.mjs --base <base> --rounds 11
    node bench/overhead.mjs --base <base> --rounds 7 --store sqlite
    node bench/watchers.mjs --base <base>
    node bench/stores.mjs sqlite|redis|drizzle|mikro-orm --base <base> [--url ...]
    node bench/ui.mjs --base <base>

## Overhead against the same app without telescope

CPU (user + system, whole process) of a GET in a Nest Express app, injected in process. "Request" is a
route with no query. "Query" is the extra CPU per query of a route running 20 Drizzle queries.
Sampled is `sampling: { default: 0.1 }`. The flush is included. The `noop` store discards entries, so
that table is capture alone; the `sqlite` one adds the default in-memory store.

`noop` store, 11 rounds, CPU µs, median [min–max]:

| mode | build | request | overhead per request | query | overhead per query |
|---|---|---|---|---|---|
| none | – | 81.8 [69.9–101.8] | – | 9.3 [6.5–12.3] | – |
| enabled | base | 126.0 [111.9–148.4] | **44.2** | 15.8 [13.8–18.7] | **6.6** |
| enabled | branch | 112.3 [98.1–132.8] | **30.5** (−31%) | 11.9 [8.4–14.7] | **2.7** (−59%) |
| sampled | base | 128.3 [101.3–142.7] | **46.5** | 12.9 [9.8–15.4] | **3.6** |
| sampled | branch | 123.9 [98.6–170.8] | **42.1** (−9%) | 11.3 [7.3–16.8] | **2.0** (−44%) |
| disabled | base | 116.9 [97.1–129.9] | **35.1** | 10.8 [8.1–12.7] | **1.6** |
| disabled | branch | 76.4 [60.7–112.5] | **-5.4** (−115%) | 11.3 [7.8–12.4] | **2.1** (+30%) |

`sqlite` store, 7 rounds:

| mode | build | request | overhead per request | query | overhead per query |
|---|---|---|---|---|---|
| none | – | 86.6 [66.4–92.2] | – | 9.6 [6.9–10.8] | – |
| enabled | base | 136.3 [116.2–157.3] | **49.6** | 24.3 [21.0–27.0] | **14.7** |
| enabled | branch | 123.0 [106.4–156.4] | **36.4** (−27%) | 19.5 [17.6–23.1] | **9.9** (−33%) |

Read these as small differences between larger numbers: the ranges of the totals overlap. A disabled
telescope below zero means no overhead that this can measure (now it adds no middleware), and the
per-query figures of the disabled mode are noise around the logger call the app itself installs.

## One captured event, per watcher

CPU µs per event, 7 rounds, recorder included, storage excluded.

| watcher | base | branch | change |
|---|---|---|---|
| redis, kept | 4.64 [4.48–6.71] | 1.91 [1.61–6.84] | −59% |
| cache, kept | 4.24 [4.10–5.41] | 1.46 [1.02–5.39] | −66% |
| typeorm, kept | 7.46 [6.55–7.78] | 1.97 [1.60–5.33] | −74% |
| drizzle, kept | 7.53 [6.77–8.20] | 1.90 [1.68–5.74] | −75% |
| prisma, kept | 7.43 [6.84–8.17] | 2.21 [1.83–5.78] | −70% |
| redis, sampled out | 0.31 [0.23–0.51] | 0.40 [0.22–0.75] | +30% |
| cache, sampled out | 0.16 [0.08–0.21] | 0.14 [0.08–0.27] | −12% |
| typeorm, sampled out | 0.47 [0.38–0.62] | 0.29 [0.23–0.42] | −37% |
| drizzle, sampled out | 0.62 [0.56–0.83] | 0.29 [0.22–0.65] | −53% |
| prisma, sampled out | 0.62 [0.53–1.22] | 0.93 [0.52–2.05] | +51% |

## Stores

### sqlite: 200000 entries, 7 rounds, ms per call, median [min–max]

| operation | base | branch | time |
|---|---|---|---|
| store a flush of 500 entries | 3.80 [3.46–13.31] | 4.07 [3.41–24.88] | +7% |
| list: first page | 0.13 [0.10–0.57] | 0.15 [0.10–0.37] | +11% |
| list: page 90% down | 0.14 [0.11–0.25] | 0.17 [0.11–0.28] | +22% |
| list one type: page 90% down | 0.05 [0.03–0.13] | 0.04 [0.03–0.11] | −23% |
| list one tag | 3.96 [3.20–8.44] | 3.49 [2.94–4.54] | −12% |
| list one type and tag | 1.43 [1.02–1.65] | 1.16 [1.03–1.39] | −19% |
| list one family | 6.88 [4.23–15.96] | 0.38 [0.20–1.60] | −95% |
| list one batch | 0.09 [0.06–0.69] | 0.14 [0.06–0.18] | +51% |
| prune tick with nothing due, one type kept longer | 8.85 [8.13–13.99] | 0.40 [0.12–0.51] | −95% |
| prune 1000, one type kept longer | 13.81 [11.52–18.37] | 5.81 [4.86–6.71] | −58% |

### redis: 50000 entries, 7 rounds, ms per call, median [min–max]

| operation | base | branch | time | commands base → branch |
|---|---|---|---|---|
| store a flush of 500 entries | 26.12 [24.79–30.67] | 11.40 [11.06–16.97] | −56% | 6000 → 496 |
| list: first page | 2.28 [1.99–2.73] | 2.53 [2.02–5.75] | +11% | 20 → 20 |
| list: page 90% down | 0.50 [0.40–0.87] | 0.43 [0.40–0.63] | −14% | 4 → 4 |
| list one type: page 90% down | 0.06 [0.05–0.15] | 0.06 [0.04–0.13] | −2% | 1 → 1 |
| list one tag | 0.47 [0.36–1.51] | 0.44 [0.38–0.77] | −6% | 4 → 4 |
| list one type and tag | 18.25 [14.97–29.27] | 14.59 [9.26–46.00] | −20% | 100 → 13 |
| list one family | 0.60 [0.41–3.37] | 1.44 [0.51–2.87] | +138% | 4 → 4 |
| list one batch | 336.00 [313.14–515.22] | 0.31 [0.14–0.65] | −100% | 1804 → 2 |
| prune tick with nothing due, one type kept longer | 49.59 [38.35–55.14] | 0.45 [0.26–0.74] | −99% | 25 → 10 |
| prune 1000, one type kept longer (returned 868 → 1000) | 87.26 [75.57–133.16] | 16.26 [12.03–29.33] | −81% | 7356 → 298 |

### drizzle: 200000 entries, 7 rounds, ms per call, median [min–max]

| operation | base | branch | time |
|---|---|---|---|
| store a flush of 500 entries | 40.09 [36.13–56.09] | 42.99 [38.22–97.19] | +7% |
| list: first page | 2.79 [1.01–5.88] | 2.23 [1.77–4.07] | −20% |
| list: page 90% down | 27.79 [24.63–37.09] | 2.47 [1.08–8.01] | −91% |
| list one type: page 90% down | 20.59 [14.94–28.62] | 3.83 [2.25–17.88] | −81% |
| list one tag | 32.14 [28.26–36.49] | 40.76 [31.66–46.68] | +27% |
| list one type and tag | 25.02 [19.78–39.88] | 29.57 [22.30–41.35] | +18% |
| list one family | 1.86 [1.61–3.76] | 2.32 [1.57–6.14] | +25% |
| list one batch | 0.84 [0.76–2.30] | 1.00 [0.61–3.69] | +19% |
| prune tick with nothing due, one type kept longer | 7.03 [4.02–14.87] | 6.64 [3.30–13.41] | −6% |
| prune 1000, one type kept longer | 29.83 [21.41–87.83] | 30.68 [18.37–111.49] | +3% |

### mikro-orm: 100000 entries, 7 rounds, ms per call, median [min–max]

| operation | base | branch | time |
|---|---|---|---|
| store a flush of 500 entries | 26.42 [24.32–31.63] | 28.83 [26.53–43.15] | +9% |
| list: first page | 4.16 [3.13–5.49] | 5.11 [3.55–7.01] | +23% |
| list: page 90% down | 18.07 [15.20–21.58] | 5.89 [2.33–8.56] | −67% |
| list one type: page 90% down | 15.25 [14.19–20.23] | 4.29 [3.37–6.41] | −72% |
| list one tag | 5.53 [4.10–9.01] | 22.36 [21.41–25.94] | +304% |
| list one type and tag | 15.87 [12.42–23.12] | 20.86 [11.85–27.31] | +31% |
| list one family | 8.42 [6.71–17.77] | 6.10 [2.85–26.62] | −28% |
| list one batch | 3.15 [2.43–7.64] | 3.75 [2.02–6.47] | +19% |
| prune tick with nothing due, one type kept longer | 21.01 [10.36–26.28] | 11.54 [8.31–13.08] | −45% |
| prune 1000, one type kept longer | 37.14 [27.31–59.64] | 48.98 [27.61–68.25] | +32% |

The tag rows of the PostgreSQL tables are not an effect of the branch: base and branch each have their
own table, and PostgreSQL's random `ANALYZE` sample gave them different plans. The query is the same.
Both builds run against one MikroORM table (20 rounds): one tag 8.56 ms base, 9.59 ms branch; type and
tag 18.35 ms base, 17.33 ms branch, ranges overlapping.

ClickHouse got the same cursor bound; its tests pass, its speed was not measured.

## Console, first load of a page

| page | base raw | branch raw | branch gzip |
|---|---|---|---|
| entries-page | 1539 kB | 833 kB | 245 kB |
| entry-page | 1539 kB | 812 kB | 233 kB |
| traces-page | 1539 kB | 835 kB | 246 kB |
| OverviewPage | 1539 kB | 1289 kB | 373 kB |

"Raw" is what the asset route sent before, unless the host compresses responses itself. Re-reading an
entry list renders only its new rows (a unit test counts them); before, every row rendered.

## What did not improve

- Writing a flush: SQLite, Drizzle and MikroORM take the same time as before.
- First pages, and lists by one tag: unchanged.
- Sampled at 10%, the cost per request is within noise of the base.
- Events sampled out were already cheap and stay so. Deferring the Redis watcher's argument redaction
  made them dearer, so it was dropped.
- The seekable cursor made no difference on SQLite, so it is not there.
- Redaction itself is unchanged; only the merge of `perType` bounds moved to boot.

## Tried for the next major, and dropped

`telescope_entries_type_index` is a prefix of `(type, created_at, id)`. Without it (Drizzle on
PostgreSQL, 200,000 entries, 21 rounds) a flush of 500 took 50.67 ms [36.61–89.31] instead of 52.77
[37.93–81.20], within noise; the indexes took 41 MB instead of 42; and a prune tick with nothing due
went from 16.18 to 26.43 ms. Not worth a breaking schema change, so there is no `perf/next-major`.
