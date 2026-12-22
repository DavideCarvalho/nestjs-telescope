// The store work of one flush, one console page and one prune batch, on a table that already holds
// many entries, for each adapter: base checkout and branch take turns on the same machine.
//
//   docker run -d --rm -p 127.0.0.1:0:5432 -e POSTGRES_PASSWORD=bench postgres:16-alpine
//   docker run -d --rm -p 127.0.0.1:0:6379 redis:7-alpine
//   node bench/stores.mjs <sqlite|drizzle|mikro-orm|redis> --base <built base checkout> \
//     [--url postgres://postgres:bench@127.0.0.1:5432/postgres | redis://127.0.0.1:6379] [--rows 200000]
//
// Milliseconds per call, median [min–max] over the rounds; for Redis also commands per call, from
// `INFO commandstats` (a MULTI's commands count one by one).
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { cell, delta, median } from './lib/stats.mjs';

const { values: args, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    base: { type: 'string' },
    url: { type: 'string' },
    rows: { type: 'string', default: '200000' },
    rounds: { type: 'string', default: '7' },
  },
});
const adapter = positionals[0];
const here = join(import.meta.dirname, '..');
const total = Number(args.rows);
const rounds = Number(args.rounds);
const START = Date.now() - 3_600_000;
const SPAN = 3_500_000;

const load = (root, pkg, name) =>
  import(
    pathToFileURL(createRequire(join(root, 'packages', pkg, 'package.json')).resolve(name)).href
  );
const dist = (root, pkg) =>
  import(pathToFileURL(join(root, 'packages', pkg, 'dist/index.js')).href);

let serial = 0;
/** 60% durable (kept longer), 25% query, 10% cache, 5% request; 40 query families; ids in time order. */
function entry(createdAt) {
  const n = serial++;
  const kind = n % 20;
  const type = kind < 12 ? 'durable' : kind < 17 ? 'query' : kind < 19 ? 'cache' : 'request';
  return {
    id: `${String(n).padStart(12, '0')}-${type}`,
    batchId: `batch-${Math.floor(n / 25)}`,
    type,
    familyHash: `${type}-${n % 40}`,
    content: {
      sql: `select * from "orders" where "id" = $1 and "n" = ${n}`,
      bindings: [n],
      took: 3,
    },
    tags: [type, `user:${n % 200}`, `tenant:${n % 10}`],
    sequence: n % 25,
    durationMs: n % 400,
    origin: 'http',
    instanceId: 'pod-1',
    traceId: `trace-${Math.floor(n / 25)}`,
    spanId: null,
    createdAt: new Date(createdAt),
  };
}

let redis = null;
/** One store per build, each over its own database, schema or key prefix. */
async function open(root, build) {
  switch (adapter) {
    case 'sqlite': {
      const { SqliteStorageProvider } = await dist(root, 'core');
      return new SqliteStorageProvider();
    }
    case 'drizzle': {
      const { DrizzleStorageProvider } = await dist(root, 'drizzle');
      return new DrizzleStorageProvider({ connectionString: args.url }, { schema: `d_${build}` });
    }
    case 'mikro-orm': {
      const { MikroOrmStorageProvider } = await dist(root, 'mikro-orm');
      const { PostgreSqlDriver } = await load(root, 'mikro-orm', '@mikro-orm/postgresql');
      return new MikroOrmStorageProvider(
        { driver: PostgreSqlDriver, clientUrl: args.url },
        { schema: `m_${build}` },
      );
    }
    case 'redis': {
      const { RedisStorageProvider } = await dist(root, 'redis');
      const { Redis } = await load(root, 'redis', 'ioredis');
      const client = new Redis(args.url);
      redis ??= client;
      return new RedisStorageProvider(client, { keyPrefix: `${build}:` });
    }
    default:
      throw new Error(`unknown adapter ${adapter}`);
  }
}

async function commands() {
  if (redis === null) return 0;
  const info = await redis.info('commandstats');
  let calls = 0;
  for (const [, name, count] of info.matchAll(/cmdstat_([^:]+):calls=(\d+)/g)) {
    if (!['info', 'multi', 'exec'].includes(name)) calls += Number(count);
  }
  return calls;
}

const builds = args.base === undefined ? { branch: here } : { base: args.base, branch: here };
const stores = {};
for (const [build, root] of Object.entries(builds)) {
  stores[build] = await open(root, build);
  await stores[build].init?.();
  await stores[build].clear();
}
for (let done = 0; done < total; done += 5_000) {
  const rows = Array.from({ length: 5_000 }, (_, i) => entry(START + ((done + i) / total) * SPAN));
  for (const store of Object.values(stores)) await store.store(rows);
}
if (args.url?.startsWith('postgres')) {
  const { default: pg } = await load(here, 'drizzle', 'pg');
  const client = new pg.Client({ connectionString: args.url });
  await client.connect();
  const prefix = adapter === 'drizzle' ? 'd' : 'm';
  for (const build of Object.keys(builds)) {
    await client.query(`vacuum analyze "${prefix}_${build}".telescope_entries`);
  }
  await client.end();
}

const { encodeCursor } = await dist(here, 'core');
const deep = encodeCursor(Math.floor(START + SPAN * 0.1), '0');
// Retention as it settles: what is old is only the type kept longer.
const settled = new Date(START + SPAN * 0.4);
for (const store of Object.values(stores)) {
  await store.pruneScoped({ before: settled, excludeTypes: ['durable'] });
}
let pruneRound = 0;
const operations = {
  'store a flush of 500 entries': (store, shared) => store.store(shared.rows),
  'list: first page': (store) => store.get({ limit: 50 }),
  'list: page 90% down': (store) => store.get({ limit: 50, cursor: deep }),
  'list one type: page 90% down': (store) => store.get({ limit: 50, type: 'query', cursor: deep }),
  'list one tag': (store) => store.get({ limit: 50, tag: 'user:7' }),
  'list one type and tag': (store) => store.get({ limit: 50, type: 'query', tag: 'user:15' }),
  'list one family': (store) => store.get({ limit: 50, familyHash: 'query-12' }),
  'list one batch': (store) => store.get({ limit: 50, batchId: 'batch-40' }),
  'prune tick with nothing due, one type kept longer': (store) =>
    store.pruneScopedBatch({ before: settled, excludeTypes: ['durable'], limit: 1_000 }),
  'prune 1000, one type kept longer': (store, shared) =>
    store.pruneScopedBatch({ before: shared.before, excludeTypes: ['durable'], limit: 1_000 }),
};

const results = {};
for (const [name, run] of Object.entries(operations)) {
  results[name] = Object.fromEntries(
    Object.keys(builds).map((build) => [build, { ms: [], commands: [], size: [] }]),
  );
  for (let round = -1; round < rounds; round++) {
    pruneRound += 1;
    const shared = {
      rows: name.startsWith('store')
        ? Array.from({ length: 500 }, () => entry(START + SPAN + pruneRound))
        : [],
      before: new Date(START + SPAN * 0.8),
    };
    const order = Object.keys(builds);
    if (round % 2 === 0) order.reverse();
    for (const build of order) {
      const before = await commands();
      const start = performance.now();
      const result = await run(stores[build], shared);
      const ms = performance.now() - start;
      const used = (await commands()) - before;
      if (round < 0) continue; // warmup
      results[name][build].ms.push(ms);
      results[name][build].commands.push(used);
      results[name][build].size.push(result?.data?.length ?? result?.deleted ?? 0);
    }
  }
}

console.log(`${adapter}: ${total} entries, ${rounds} rounds, ms per call, median [min–max]\n`);
const withCommands = redis !== null;
console.log(
  `| operation | base | branch | time |${withCommands ? ' commands base → branch |' : ''}`,
);
console.log(`|---|---|---|---|${withCommands ? '---|' : ''}`);
for (const [name, byBuild] of Object.entries(results)) {
  const { base = byBuild.branch, branch } = byBuild;
  const sizes = [median(base.size), median(branch.size)];
  const note = sizes[0] === sizes[1] ? '' : ` (returned ${sizes[0]} → ${sizes[1]})`;
  const count = withCommands ? ` ${median(base.commands)} → ${median(branch.commands)} |` : '';
  console.log(
    `| ${name}${note} | ${cell(base.ms, 2)} | ${cell(branch.ms, 2)} | ${delta(median(base.ms), median(branch.ms))} |${count}`,
  );
}
process.exit(0);
