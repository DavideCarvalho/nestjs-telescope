// CPU one captured event costs in each watcher, recorder included, kept and sampled out
// (`sampling: { default: 0 }`): base checkout and branch, each run in its own process.
//
//   pnpm build && node bench/watchers.mjs --base <built base checkout> [--rounds 7]
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { cell, delta, median } from './lib/stats.mjs';

const EVENTS = 40_000;

async function measure(root) {
  const dist = (pkg) => import(pathToFileURL(join(root, 'packages', pkg, 'dist/index.js')).href);
  const core = await dist('core');
  const { RedisCommandWatcher } = await dist('redis-watcher');
  const { CacheWatcher } = await dist('cache');
  const { TelescopeTypeOrmLogger } = await dist('typeorm');
  const { TelescopeDrizzleLogger } = await dist('drizzle');
  const { PrismaQueryWatcher } = await dist('prisma');
  const sql =
    'select "o"."id", "o"."total", "u"."name" from "orders" "o" inner join "users" "u" on "u"."id" = "o"."user_id" where "o"."tenant_id" = $1 and "o"."status" = $2 order by "o"."created_at" desc limit 20';
  const make = (sampling) => {
    let id = 0;
    const storage = { store: async () => {} };
    const service = new core.TelescopeService(
      core.resolveConfig({ sampling, prune: { after: '1h' }, recorder: { bufferSize: 1_000 } }),
      storage,
      {},
    );
    const record = (input) => service.record(input);
    const ctx = { record, runInBatch: (_, fn) => fn(), config: {}, moduleRef: {} };
    const redis = { sendCommand: () => 1 };
    new RedisCommandWatcher(redis).register(ctx);
    let emit;
    new CacheWatcher({ instrument: (use) => (emit = use) }).register(ctx);
    let query;
    new PrismaQueryWatcher({ $on: (_, callback) => (query = callback) }).register(ctx);
    const typeorm = new TelescopeTypeOrmLogger(record);
    const drizzle = new TelescopeDrizzleLogger(record);
    return {
      redis: () => redis.sendCommand({ name: 'mset', args: [`k${id++}`, 'v', 'a', 'v', 'b', 'v'] }),
      cache: () => emit({ operation: 'get', key: `user:${id++ % 500}`, hit: true, store: 'l1' }),
      typeorm: () => typeorm.logQuery(sql, [id++, 'paid']),
      drizzle: () => drizzle.logQuery(sql, [id++, 'paid']),
      prisma: () => query({ query: sql, params: '[1,"paid"]', duration: 3 }),
    };
  };
  const out = {};
  for (const [mode, sampling] of [
    ['kept', {}],
    ['sampled out', { default: 0 }],
  ]) {
    for (const [name, run] of Object.entries(make(sampling))) {
      for (let i = 0; i < EVENTS; i++) run();
      const start = process.cpuUsage();
      for (let i = 0; i < EVENTS; i++) run();
      const used = process.cpuUsage(start);
      out[`${name}, ${mode}`] = (used.user + used.system) / EVENTS;
    }
  }
  return out;
}

if (process.argv[2] === '--run') {
  console.log(JSON.stringify(await measure(process.argv[3])));
  process.exit(0);
}
const option = (name, fallback) => {
  const at = process.argv.indexOf(`--${name}`);
  return at === -1 ? fallback : process.argv[at + 1];
};
const roots = { base: option('base'), branch: join(import.meta.dirname, '..') };
const samples = { base: [], branch: [] };
for (let round = 0; round < Number(option('rounds', '7')); round++) {
  for (const build of round % 2 === 0 ? ['base', 'branch'] : ['branch', 'base']) {
    const stdout = execFileSync('node', [import.meta.filename, '--run', roots[build]]);
    samples[build].push(JSON.parse(String(stdout).trim().split('\n').at(-1)));
  }
}
console.log('CPU µs per event, median [min–max]\n');
console.log('| watcher | base | branch | change |\n|---|---|---|---|');
for (const name of Object.keys(samples.base[0])) {
  const [base, branch] = ['base', 'branch'].map((build) => samples[build].map((s) => s[name]));
  console.log(
    `| ${name} | ${cell(base, 2)} | ${cell(branch, 2)} | ${delta(median(base), median(branch))} |`,
  );
}
