// Boots one Nest (Express) app from a built checkout and measures what a request costs in it.
// One mode per process, so no mode inherits another's JIT state or globals.
//
//   node bench/lib/app.mjs <root> <mode> <store>     mode: none | enabled | sampled | disabled
//                                                    store: noop | sqlite
// Prints one JSON line. Driven by `overhead.mjs`.
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [root, mode, store] = process.argv.slice(2);
const load = (from, name) =>
  import(pathToFileURL(createRequire(join(root, from, 'package.json')).resolve(name)).href);
const dist = (pkg) => import(pathToFileURL(join(root, 'packages', pkg, 'dist/index.js')).href);

await load('packages/core', 'reflect-metadata');
const { Controller, Get, Module } = await load('packages/core', '@nestjs/common');
const { NestFactory } = await load('packages/core', '@nestjs/core');
const { default: Database } = await load('packages/core', 'better-sqlite3');
const drizzle = await load('packages/drizzle', 'drizzle-orm/sqlite-proxy');
const { sql } = await load('packages/drizzle', 'drizzle-orm');
const telescope = await dist('core');
const { telescopeDrizzleLogger } = await dist('drizzle');
const platform = createRequire(
  createRequire(join(root, 'packages/core/package.json')).resolve(
    '@nestjs/platform-fastify/package.json',
  ),
);
const { default: inject } = await import(pathToFileURL(platform.resolve('light-my-request')).href);

const QUERIES = 20;
const db = new Database(':memory:');
db.exec('create table users (id integer primary key, name text, email text)');
db.prepare("insert into users values (1, 'Ada', 'ada@example.com')").run();
const statements = new Map();
const orm = drizzle.drizzle(
  async (text, params) => {
    let statement = statements.get(text);
    if (statement === undefined) {
      statement = db.prepare(text).raw();
      statements.set(text, statement);
    }
    return { rows: statement.all(...params) };
  },
  mode === 'none' ? {} : { logger: telescopeDrizzleLogger() },
);

class AppController {
  plain() {
    return { ok: true };
  }
  async queries() {
    let last;
    for (let id = 0; id < QUERIES; id++) {
      last = await orm.all(
        sql`select "id", "name", "email" from "users" where "users"."id" = ${id} and "users"."name" is not null order by "users"."id" limit ${10}`,
      );
    }
    return { ok: true, last };
  }
}
const decorate = (name, decorator) =>
  decorator(
    AppController.prototype,
    name,
    Object.getOwnPropertyDescriptor(AppController.prototype, name),
  );
decorate('plain', Get('plain/:id'));
decorate('queries', Get('queries/:id'));
Controller('api')(AppController);

let stored = 0;
const noopStore = {
  store: async (entries) => {
    stored += entries.length;
  },
  update: async () => {},
  find: async () => null,
  get: async () => ({ data: [], nextCursor: null }),
  batch: async () => [],
  tags: async () => [],
  prune: async () => 0,
  clear: async () => {},
};
const imports =
  mode === 'none'
    ? []
    : [
        telescope.TelescopeModule.forRoot({
          enabled: mode !== 'disabled',
          authorize: () => true,
          prune: { after: '1h' },
          storage: store === 'noop' ? noopStore : new telescope.SqliteStorageProvider(),
          ...(mode === 'sampled' ? { sampling: { default: 0.1 } } : {}),
        }),
      ];
class AppModule {}
Module({ imports, controllers: [AppController] })(AppModule);

const app = await NestFactory.create(AppModule, { logger: false });
await app.init();
const service = mode === 'none' ? null : app.get(telescope.TelescopeService);
const handler = app.getHttpAdapter().getInstance();
const headers = {
  'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/140.0 Safari/537.36',
  accept: 'application/json, text/plain, */*',
  'accept-language': 'en-US,en;q=0.9',
  'accept-encoding': 'gzip, deflate, br',
  authorization: 'Bearer aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
  cookie: 'sid=bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb; theme=dark',
  referer: 'https://app.example.com/dashboard',
  'x-request-id': '6f1c9a52-7f0e-4c1b-9a51-0c3c1f6f3f11',
};

/** Runs `count` requests one after another, flushing as the timer would; CPU µs per request. */
async function run(route, count, flushEvery) {
  const start = process.cpuUsage();
  for (let index = 0; index < count; index++) {
    const response = await inject(handler, {
      method: 'GET',
      url: `/api/${route}/${index}`,
      headers,
    });
    if (response.statusCode !== 200) throw new Error(`${route}: ${response.statusCode}`);
    if (index % flushEvery === flushEvery - 1) await service?.flush();
  }
  await service?.flush();
  const used = process.cpuUsage(start);
  return (used.user + used.system) / count;
}

await run('plain', 2_000, 200);
await run('queries', 1_000, 50);
const result = {
  plain: await run('plain', 4_000, 200),
  queries: await run('queries', 1_000, 50),
  stored,
  dropped: service?.getHealth().droppedCount ?? 0,
  recorded: service?.getHealth().recorded ?? 0,
};
result.perQuery = (result.queries - result.plain) / QUERIES;
console.log(JSON.stringify(result));
await app.close();
process.exit(0);
