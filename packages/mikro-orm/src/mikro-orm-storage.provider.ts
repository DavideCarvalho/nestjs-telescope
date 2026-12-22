import { createHash } from 'node:crypto';
// packages/mikro-orm/src/mikro-orm-storage.provider.ts
//
// A StorageProvider that persists Telescope entries to MySQL/SQLite via MikroORM.
//
// Connection ownership:
//
//  - This provider OWNS a dedicated MikroORM instance scoped to ONLY the
//    `TelescopeEntry` entity, running on its OWN connection. The connection
//    config is, by default, DERIVED from a host `MikroORM` the caller passes
//    (we copy only the connection-relevant keys), or it can be supplied
//    explicitly as MikroORM options. Either way the provider forces
//    `entities: [TelescopeEntry, TelescopeRollup]`.
//
//  - Why a dedicated, single-entity ORM rather than reusing the host's:
//      (a) Schema self-heal: `schema.update()` has no per-entity filter, so it
//          diffs the WHOLE metadata against the WHOLE database. Running it on an
//          ORM whose metadata is only `TelescopeEntry` guarantees the diff can
//          never create, alter, or drop any of the host's other tables.
//      (b) No self-capture loop: the host ORM has Telescope's query logger wired
//          in. If storage I/O ran on it, every `INSERT INTO telescope_entries`
//          during a flush would be captured as a `query` entry, recorded,
//          flushed, and re-captured — a feedback loop. A separate connection the
//          host's loggerFactory never wraps eliminates this entirely.
//
//  - Boot lifecycle: `init()` (called once before first use) creates the owned
//    ORM and, when `ensureSchema` is on, ensures the database exists and runs an
//    ADDITIVE-only schema update (`{ safe: true }` — no DROP of tables or
//    columns). `close()` (called once at shutdown after the final flush) closes
//    the owned ORM.
//
// I/O design notes (unchanged):
//
//  - Per-op `em.fork()`: storage runs OUTSIDE the request scope (entries are
//    flushed from a background buffer, pruned by a scheduler, etc.), so every
//    method forks a fresh EntityManager. A fork has an empty identity map, which
//    avoids leaking stale managed entities across unrelated operations and is
//    safe for concurrent use across pods/requests.
//
//  - Keyset pagination: `get` returns entries newest-first (createdAt DESC, id
//    DESC tiebreak). A cursor encodes a (createdAt, id) POSITION — not an id
//    lookup — so "strictly older than the cursor" is expressed as the $or
//    `[{ createdAt < d }, { createdAt = d, id < cursorId }]`. Because it is a
//    position, pagination resumes correctly even if the cursor's original entry
//    was pruned. We fetch limit+1 rows to decide whether a next page exists.
//
//  - tagsText LIKE tag filtering: JSON-array querying is not portable across
//    MySQL and SQLite, so tag filters run against the space-padded `tagsText`
//    column via `LIKE '% <tag> %'`. The leading/trailing spaces make the first
//    and last tag matchable and prevent substring false-positives ('slow' must
//    not match 'slowest'). The `tags` JSON column stays the source of truth.
//
import type {
  BoundedPruneCapable,
  BoundedPruneResult,
  BoundedPruneScope,
  Entry,
  EntryAggregateResult,
  EntryAggregation,
  EntryQuery,
  EntryWithBatch,
  LeaseCapableStorage,
  Page,
  PruneScope,
  RollupBucket,
  RollupDelta,
  RollupStore,
  TagCount,
  TagQuery,
} from '@dudousxd/nestjs-telescope';
import {
  decodeCursor,
  encodeCursor,
  HISTOGRAM_BUCKET_COUNT,
  isBatchOrigin,
  mergeHistograms,
  normalizeHistogram,
} from '@dudousxd/nestjs-telescope';
import type { EntityManager, EntityMetadata, FilterQuery, Options } from '@mikro-orm/core';
import { MikroORM, raw } from '@mikro-orm/core';
import { aggregateSql } from './aggregate-sql.js';
import {
  keepForeignIndexes,
  OVERVIEW_INDEX_NAMES,
  overviewIndexStatements,
} from './overview-indexes.js';
import { TelescopeEntry, type TelescopeEntryRow } from './telescope-entry.entity.js';
import { TelescopeLease } from './telescope-lease.entity.js';
import { TelescopeRollup, type TelescopeRollupRow } from './telescope-rollup.entity.js';
import { TelescopeSchemaMeta } from './telescope-schema-meta.entity.js';

const DEFAULT_LIMIT = 50;

/**
 * Hand-bump escape hatch for DDL changes that are NOT visible in entity metadata
 * (e.g. a collation tweak, an index expression, anything `schema.update` would
 * emit but the fingerprint inputs below can't see). Incrementing this forces
 * every pod to re-run the additive `schema.update` once, then re-cache.
 */
// 2: `created_at` became `datetime(3)`. Bumped so every existing install re-runs
// `schema.update` and gets the column altered, whatever the driver reports in metadata.
const SCHEMA_REVISION = 2;

/** Stable PK of the single fingerprint marker row. */
const SCHEMA_META_ID = 'mikro-orm';

/**
 * Cross-driver DDL for the fingerprint marker table. `if not exists` keeps it
 * idempotent and introspection-free (no `information_schema` round-trip), and
 * the unquoted lowercase identifiers + portable `varchar`/`bigint` types parse
 * on MySQL, PostgreSQL, and SQLite alike. Mirrors `TelescopeSchemaMeta`.
 */
function createSchemaMetaTableSql(table: string): string {
  return `create table if not exists ${table} (id varchar(32) not null, fingerprint varchar(64) not null, applied_at bigint not null, primary key (id))`;
}

/** A shared advisory-lock name/key both lock dialects derive from. */
const SCHEMA_LOCK_NAME = 'telescope_schema';

/**
 * Every persisted column EXCEPT `content`, used as the MikroORM `fields`
 * projection for content-less aggregate scans (omitContent). Selecting these
 * keeps the heavy `content` JSON blob out of the result set entirely — the main
 * perf win on MySQL where pulse/timeseries otherwise read every content blob.
 */
const CONTENTLESS_FIELDS = [
  'id',
  'batchId',
  'type',
  'familyHash',
  'tags',
  'tagsText',
  'sequence',
  'durationMs',
  'origin',
  'instanceId',
  'traceId',
  'spanId',
  'createdAt',
] as const;

/**
 * The owned ORM runs under a dedicated MikroORM `contextName` so it is isolated
 * from the HOST app's `RequestContext`. Without this, a host that wraps requests
 * in its own MikroORM context (e.g. `@mikro-orm/nestjs`'s `MikroOrmMiddleware`,
 * which runs on every route) would make our `em.find()` resolve against the
 * HOST's EntityManager — the host ORM doesn't know `TelescopeEntry`, so MikroORM
 * crashes looking up its (missing) metadata. A unique context name means our em
 * never collides with the host's entry in the shared `RequestContext` map.
 */
const TELESCOPE_CONTEXT_NAME = 'nestjs-telescope';

/**
 * Options for the dedicated, single-entity ORM the provider owns. These are
 * standard MikroORM `Options` (connection config) plus an optional
 * `ensureSchema` flag. Partial, mirroring `MikroORM.init()`'s own `Partial<Options>`
 * signature — callers only need to supply connection fields (e.g. `driver`,
 * `dbName`); `buildOrmOptions()` below treats `source` as partial and fills in the
 * rest. Any `entities` provided here is overridden — the provider always forces
 * `entities: [TelescopeEntry, TelescopeRollup]`.
 */
export type MikroOrmStorageProviderOptions = Partial<Options> & { ensureSchema?: boolean };

/**
 * The second argument of the provider. `schema` puts telescope's tables in their own database
 * schema (PostgreSQL) or database (MySQL / MariaDB), written into every statement; it wins over a
 * `schema` in the connection options or the host ORM's config. SQLite has no schemas: setting one
 * fails at `init()`.
 */
export interface MikroOrmStorageProviderSettings {
  ensureSchema?: boolean;
  schema?: string;
}

type Dialect = 'postgres' | 'mysql' | 'sqlite' | 'other';

function dialectOf(orm: MikroORM): Dialect {
  const platform = orm.em.getPlatform().constructor.name.toLowerCase();
  if (platform.includes('postgre')) return 'postgres';
  if (platform.includes('mysql') || platform.includes('maria')) return 'mysql';
  if (platform.includes('sqlite') || platform.includes('libsql')) return 'sqlite';
  return 'other';
}

/** The configured schema, or `undefined` for the connection's default. */
function schemaOf(orm: MikroORM): string | undefined {
  const schema = orm.config.get('schema');
  return typeof schema === 'string' && schema !== '' ? schema : undefined;
}

/** `table`, qualified with the configured schema when there is one. */
function qualifiedTable(orm: MikroORM, table: string): string {
  const platform = orm.em.getPlatform();
  const schema = schemaOf(orm);
  return schema === undefined
    ? table
    : `${platform.quoteIdentifier(schema)}.${platform.quoteIdentifier(table)}`;
}

function padTags(tags: string[]): string {
  return tags.length ? ` ${tags.join(' ')} ` : ' ';
}

/** A row that may have had `content` projected away (omitContent scans). */
type RowMaybeContentless = Omit<TelescopeEntryRow, 'content'> & { content?: unknown };

function rowToEntry(row: RowMaybeContentless, omitContent = false): Entry {
  return {
    id: row.id,
    batchId: row.batchId,
    type: row.type,
    familyHash: row.familyHash,
    content: omitContent ? null : (row.content ?? null),
    tags: row.tags,
    sequence: row.sequence,
    durationMs: row.durationMs,
    origin: isBatchOrigin(row.origin) ? row.origin : 'manual',
    instanceId: row.instanceId,
    traceId: row.traceId ?? null,
    spanId: row.spanId ?? null,
    createdAt: row.createdAt,
  };
}

function entryToRowData(entry: Entry): TelescopeEntryRow {
  return { ...entry, tagsText: padTags(entry.tags) };
}

/**
 * `createdAt < before` plus the type selector (single type, or all-except a set,
 * or — when neither is given — no type filter). MikroORM renders the type clause
 * to `type = ?` / `type not in (?, …)` on every driver. Shared by the unbounded
 * and the batched prune so the two can never select different rows.
 */
function scopedWhere(scope: {
  before: Date;
  type?: string;
  excludeTypes?: string[];
}): FilterQuery<TelescopeEntryRow> {
  const where: FilterQuery<TelescopeEntryRow> = { createdAt: { $lt: scope.before } };
  if (scope.type !== undefined) {
    where.type = scope.type;
  } else if (scope.excludeTypes !== undefined && scope.excludeTypes.length > 0) {
    where.type = { $nin: scope.excludeTypes };
  }
  return where;
}

/**
 * The oldest `limit` rows of `where`, deleted: SELECT their ids, then DELETE BY PRIMARY KEY.
 *
 * This shape is chosen for PORTABILITY, and the obvious alternative is not portable: `DELETE ...
 * ORDER BY created_at LIMIT n` is MySQL/MariaDB-only. PostgreSQL has no ORDER BY/LIMIT on DELETE at
 * all (it needs exactly this subquery on the primary key), SQLite only has it when compiled with
 * SQLITE_ENABLE_UPDATE_DELETE_LIMIT, and SQL Server spells it `DELETE TOP (n)` with no ordering.
 * Expressed at the ORM level as find-then-delete it renders correctly on every driver MikroORM
 * supports, takes no row locks to read, and the DELETE touches exactly those primary keys.
 *
 * With a `type = ?` filter the read is a range of the `(type, created_at, id)` index, already in
 * the ORDER BY's order: it starts at that type's oldest row, stops after `limit` matches, and costs
 * one index seek when nothing of that type has expired. Without it the planner sorts or walks
 * another index past the rows of every other type, on PostgreSQL every row of the table.
 *
 * `hasMore` comes from what was SELECTED, not from what was deleted: another pruner racing us can
 * delete some of these rows first, which lowers `deleted` while saying nothing about whether work
 * remains.
 */
async function pruneOldestBatch(
  em: EntityManager,
  where: FilterQuery<TelescopeEntryRow>,
  limit: number,
): Promise<BoundedPruneResult> {
  const doomed = await em.find(TelescopeEntry, where, {
    orderBy: { createdAt: 'asc', id: 'asc' },
    limit,
    fields: ['id'],
  });
  if (doomed.length === 0) return { deleted: 0, hasMore: false };
  const deleted = await em.nativeDelete(TelescopeEntry, {
    id: { $in: doomed.map((row) => row.id) },
  });
  return { deleted, hasMore: doomed.length === limit };
}

/**
 * Every `type` present, one index seek each (`type > ?`, first in order): a skip scan by hand, since
 * a plain `DISTINCT` reads the whole index on engines without one (PostgreSQL before 18).
 */
async function distinctTypes(em: EntityManager): Promise<string[]> {
  const types: string[] = [];
  for (;;) {
    const previous = types[types.length - 1];
    const [next] = await em.find(
      TelescopeEntry,
      previous === undefined ? {} : { type: { $gt: previous } },
      { orderBy: { type: 'asc' }, fields: ['type'], limit: 1 },
    );
    if (!next) return types;
    types.push(next.type);
  }
}

function resolveLimit(limit: number | undefined): number {
  return typeof limit === 'number' && Number.isInteger(limit) && limit > 0 ? limit : DEFAULT_LIMIT;
}

/**
 * Connection-relevant keys copied from a host MikroORM's resolved config when
 * deriving the owned ORM's connection. Deliberately EXCLUDES entities,
 * migrations, seeder, subscribers, extensions, and discovery so the owned ORM
 * sees only `TelescopeEntry` and never inherits the host's metadata or wiring.
 */
function pickHostConnection(hostConfig: Options): Partial<Options> {
  const connection: Partial<Options> = {};
  if (hostConfig.driver !== undefined) connection.driver = hostConfig.driver;
  if (hostConfig.dbName !== undefined) connection.dbName = hostConfig.dbName;
  if (hostConfig.clientUrl !== undefined) connection.clientUrl = hostConfig.clientUrl;
  if (hostConfig.host !== undefined) connection.host = hostConfig.host;
  if (hostConfig.port !== undefined) connection.port = hostConfig.port;
  if (hostConfig.user !== undefined) connection.user = hostConfig.user;
  if (hostConfig.password !== undefined) connection.password = hostConfig.password;
  if (hostConfig.schema !== undefined) connection.schema = hostConfig.schema;
  if (hostConfig.driverOptions !== undefined) connection.driverOptions = hostConfig.driverOptions;
  if (hostConfig.pool !== undefined) connection.pool = hostConfig.pool;
  if (hostConfig.charset !== undefined) connection.charset = hostConfig.charset;
  if (hostConfig.collate !== undefined) connection.collate = hostConfig.collate;
  if (hostConfig.forceUtcTimezone !== undefined) {
    connection.forceUtcTimezone = hostConfig.forceUtcTimezone;
  }
  if (hostConfig.timezone !== undefined) connection.timezone = hostConfig.timezone;
  return connection;
}

// ── Schema fingerprint gate ──────────────────────────────────────────────────
//
// `schema.update({ safe: true })` introspects the WHOLE database's
// `information_schema` to diff it against telescope's two entities, emitting zero
// DDL in steady state — ~1.5–3s of round-trips on a remote DB on EVERY boot. The
// gate replaces that with: (1) ensure the `telescope_schema_meta` marker exists,
// (2) read its one fingerprint row, (3) compute the expected fingerprint purely
// in memory from entity metadata. When they match we SKIP `schema.update`
// entirely; only an absent/mismatched fingerprint (fresh DB, entity change, or
// SCHEMA_REVISION bump) pays for the introspection, then re-caches the marker.

/** One column's identity inside the fingerprint. Keys authored alphabetically so
 * `JSON.stringify` (insertion-order) emits a canonical, sorted-key string. */
interface ColumnFingerprint {
  autoincrement: boolean;
  default: string | number | boolean | null;
  name: string;
  nullable: boolean;
  primary: boolean;
  type: string;
}

/** One index's identity. `properties` is the sorted list of indexed columns. */
interface IndexFingerprint {
  name: string;
  properties: string[];
}

/** One table's identity: name plus its sorted columns and sorted indexes. */
interface TableFingerprint {
  columns: ColumnFingerprint[];
  indexes: IndexFingerprint[];
  tableName: string;
}

/** The full canonical payload hashed into the fingerprint. */
interface SchemaFingerprintPayload {
  schema?: string;
  collate: string | null;
  platform: string;
  revision: number;
  tables: TableFingerprint[];
}

/**
 * Table names the gate owns and fingerprints — `telescope_entries`,
 * `telescope_rollups`, and `telescope_leases`. Derived from metadata (never
 * hardcoded) so a future tableName rename flows through automatically.
 * Deliberately EXCLUDES the marker table, whose own shape must never invalidate
 * the gate.
 *
 * `telescope_leases` is INSIDE the fingerprint on purpose: that is what makes an
 * existing deployment notice the new table and create it on the next boot,
 * through the same additive `schema.update` path as any other schema change. If
 * it were excluded, the fingerprint would still match and the lease table would
 * never be created.
 */
function collectOwnedTableNames(orm: MikroORM): string[] {
  const metadata = orm.getMetadata();
  return [
    metadata.get(TelescopeEntry).tableName,
    metadata.get(TelescopeRollup).tableName,
    metadata.get(TelescopeLease).tableName,
  ];
}

function compareStrings(left: string, right: string): number {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

/** Maps an entity's properties to per-column fingerprints, expanding any
 * multi-column property by its `fieldNames`. Columns are sorted by name. */
function columnsOf(meta: EntityMetadata): ColumnFingerprint[] {
  const columns: ColumnFingerprint[] = [];
  for (const prop of meta.props) {
    prop.fieldNames.forEach((fieldName, index) => {
      columns.push({
        autoincrement: prop.autoincrement === true,
        default: prop.default ?? null,
        name: fieldName,
        nullable: prop.nullable === true,
        primary: prop.primary === true,
        type: prop.columnTypes[index] ?? prop.columnTypes[0] ?? prop.type,
      });
    });
  }
  return columns.sort((left, right) => compareStrings(left.name, right.name));
}

function indexNameFromFlag(flag: boolean | string | undefined): string {
  return typeof flag === 'string' ? flag : '';
}

/**
 * Index fingerprints from BOTH property-level flags (`{ index: true }` /
 * `{ unique: true }`, which is how the telescope entities declare every index)
 * AND any entity-level `meta.indexes`. Without the property-level pass, flipping
 * an existing column to indexed (no new column) would slip past the gate. Sorted
 * by name then properties for determinism.
 */
function indexesOf(meta: EntityMetadata): IndexFingerprint[] {
  const indexes: IndexFingerprint[] = [];
  for (const prop of meta.props) {
    if (prop.index) {
      indexes.push({
        name: indexNameFromFlag(prop.index),
        properties: [...prop.fieldNames].sort(),
      });
    }
    if (prop.unique) {
      indexes.push({
        name: indexNameFromFlag(prop.unique),
        properties: [...prop.fieldNames].sort(),
      });
    }
  }
  for (const index of meta.indexes) {
    const declared = index.properties;
    const properties = Array.isArray(declared)
      ? [...declared]
      : declared !== undefined
        ? [declared]
        : [];
    indexes.push({ name: index.name ?? '', properties: properties.map(String).sort() });
  }
  return indexes.sort(
    (left, right) =>
      compareStrings(left.name, right.name) ||
      compareStrings(left.properties.join(','), right.properties.join(',')),
  );
}

/**
 * Pure, in-memory sha256 of a CANONICAL serialization of the owned tables' shape
 * (sorted tables, sorted columns, sorted indexes; object keys authored
 * alphabetically so `JSON.stringify` is order-stable). The platform name is
 * folded in so a SQLite CI marker can never satisfy a MySQL boot, the configured
 * collation so a collation change re-heals, and SCHEMA_REVISION as the manual
 * escape hatch. Never reads enumeration order — everything is sorted.
 */
function computeExpectedFingerprint(orm: MikroORM, ownedTableNames: string[]): string {
  const schema = schemaOf(orm);
  const owned = new Set(ownedTableNames);
  const tables: TableFingerprint[] = [];
  for (const meta of orm.getMetadata()) {
    if (!owned.has(meta.tableName)) continue;
    tables.push({ columns: columnsOf(meta), indexes: indexesOf(meta), tableName: meta.tableName });
  }
  tables.sort((left, right) => compareStrings(left.tableName, right.tableName));

  const collate = orm.config.get('collate');
  const payload: SchemaFingerprintPayload = {
    collate: collate ?? null,
    platform: orm.em.getPlatform().constructor.name,
    revision: SCHEMA_REVISION,
    // Only with a schema, so a default-schema install keeps its fingerprint (and skips the heal).
    ...(schema !== undefined ? { schema } : {}),
    tables,
  };
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

/** Reads the single stored fingerprint, or null when the marker row is absent. */
async function readStoredFingerprint(orm: MikroORM): Promise<string | null> {
  const em = orm.em.fork();
  const row = await em.findOne(TelescopeSchemaMeta, { id: SCHEMA_META_ID });
  return row ? row.fingerprint : null;
}

/** Driver-agnostic upsert of the single marker row with the reconciled fingerprint. */
async function writeStoredFingerprint(orm: MikroORM, fingerprint: string): Promise<void> {
  const em = orm.em.fork();
  await em.upsert(TelescopeSchemaMeta, {
    id: SCHEMA_META_ID,
    fingerprint,
    appliedAt: Date.now(),
  });
}

/** Releasable handle for the best-effort schema advisory lock. */
interface SchemaLock {
  release: () => Promise<void>;
}

/**
 * Best-effort advisory lock so concurrent pods serialize the one-time heal
 * instead of all introspecting at once. MySQL/MariaDB use `GET_LOCK`,
 * PostgreSQL `pg_advisory_lock(hashtext(...))`; SQLite and unknown drivers get a
 * no-op (single-writer or unsupported). Acquisition failures (permissions,
 * timeout) degrade to a no-op so the heal still proceeds — the re-SELECT after
 * locking is what actually prevents duplicate work, the lock just reduces it.
 */
async function acquireSchemaLock(orm: MikroORM): Promise<SchemaLock> {
  const platform = orm.em.getPlatform().constructor.name.toLowerCase();
  const connection = orm.em.getConnection();
  // One lock per schema: telescope installs in two schemas of one database heal independently.
  const schema = schemaOf(orm);
  const lockName =
    schema === undefined ? SCHEMA_LOCK_NAME : `${SCHEMA_LOCK_NAME}:${schema.replace(/'/g, "''")}`;
  const noop: SchemaLock = {
    release: async () => {
      /* nothing acquired */
    },
  };
  try {
    if (platform.includes('mysql') || platform.includes('maria')) {
      await connection.execute(`select get_lock('${lockName}', 10) as locked`);
      return {
        release: async () => {
          try {
            await connection.execute(`select release_lock('${lockName}')`);
          } catch {
            /* lock auto-releases on connection close */
          }
        },
      };
    }
    if (platform.includes('postgre')) {
      await connection.execute(`select pg_advisory_lock(hashtext('${lockName}'))`);
      return {
        release: async () => {
          try {
            await connection.execute(`select pg_advisory_unlock(hashtext('${lockName}'))`);
          } catch {
            /* lock auto-releases on connection close */
          }
        },
      };
    }
  } catch {
    /* advisory lock unavailable → proceed without it */
  }
  return noop;
}

/**
 * Creates the configured PostgreSQL schema when it does not exist yet. Looks it up in the catalog
 * by name first (never `current_schema()`), so a role without CREATE rights on the database works
 * against a schema that already exists.
 */
async function ensureNamespace(orm: MikroORM): Promise<void> {
  const schema = schemaOf(orm);
  if (schema === undefined) return;
  // MySQL / MariaDB: the schema is the connection's database, created by `ensureDatabase()`.
  if (dialectOf(orm) !== 'postgres') return;
  const connection = orm.em.getConnection();
  const found = await connection.execute(
    'select 1 as found from information_schema.schemata where schema_name = ?',
    [schema],
  );
  if (Array.isArray(found) && found.length > 0) return;
  await connection.execute(
    `create schema if not exists ${orm.em.getPlatform().quoteIdentifier(schema)}`,
  );
}

/**
 * Declared against {@link BoundedPruneCapable} and {@link LeaseCapableStorage}
 * (both extend `StorageProvider`) so dropping either capability is a compile
 * error rather than a silent fall back to unbounded, unlocked pruning.
 */
export class MikroOrmStorageProvider
  implements BoundedPruneCapable, LeaseCapableStorage, RollupStore
{
  private readonly source: MikroORM | MikroOrmStorageProviderOptions;
  private readonly ensureSchema: boolean;
  private readonly schema: string | undefined;
  private orm: MikroORM | null = null;
  /** `server_version_num` of a PostgreSQL connection (read once, on the first aggregation). */
  private postgresVersion: number | null = null;
  /** The type that filled the last "all types but some" prune batch; the next one starts after it. */
  private lastPrunedType: string | null = null;

  constructor(
    source: MikroORM | MikroOrmStorageProviderOptions,
    opts?: MikroOrmStorageProviderSettings,
  ) {
    this.source = source;
    this.schema = opts?.schema;
    if (opts?.ensureSchema !== undefined) {
      this.ensureSchema = opts.ensureSchema;
    } else if (!(source instanceof MikroORM) && source.ensureSchema !== undefined) {
      this.ensureSchema = source.ensureSchema;
    } else {
      this.ensureSchema = true;
    }
  }

  private buildOrmOptions(): Partial<Options> {
    if (this.source instanceof MikroORM) {
      const connection = pickHostConnection(this.source.config.getAll());
      return {
        ...connection,
        ...(this.schema !== undefined ? { schema: this.schema } : {}),
        entities: [TelescopeEntry, TelescopeRollup, TelescopeSchemaMeta, TelescopeLease],
        contextName: TELESCOPE_CONTEXT_NAME,
        allowGlobalContext: true,
      };
    }

    const { ensureSchema: _ensureSchema, entities: _entities, ...rest } = this.source;
    return {
      ...rest,
      ...(this.schema !== undefined ? { schema: this.schema } : {}),
      entities: [TelescopeEntry, TelescopeRollup, TelescopeSchemaMeta, TelescopeLease],
      contextName: TELESCOPE_CONTEXT_NAME,
      allowGlobalContext: true,
    };
  }

  async init(): Promise<void> {
    if (this.orm) return;
    const options = this.buildOrmOptions();
    let orm = await MikroORM.init(options);
    const schema = schemaOf(orm);
    const dialect = dialectOf(orm);
    if (schema !== undefined && dialect === 'sqlite') {
      await orm.close(true);
      throw new Error(
        `MikroOrmStorageProvider: \`schema\` ("${schema}") is not supported on SQLite, which has no schemas. Remove it, or use PostgreSQL or MySQL.`,
      );
    }
    if (schema !== undefined && dialect === 'mysql') {
      // On MySQL / MariaDB a schema IS a database, and MikroORM's schema diff only introspects the
      // connection's own database. The provider's connection is dedicated, so it opens the
      // telescope database itself: every statement then targets it, and the app's connections
      // are never touched.
      await orm.close(true);
      const { schema: _schema, ...rest } = options;
      orm = await MikroORM.init({ ...rest, dbName: schema });
    }
    this.orm = orm;
    if (this.ensureSchema) {
      await this.reconcileSchema(orm);
    }
  }

  /**
   * Fingerprint-gated schema reconciliation. Replaces a bare
   * `ensureDatabase(); schema.update()` so steady-state boots skip the
   * whole-database introspection (see the gate notes above the helpers).
   *
   * FRESH-DB ORDERING: `ensureDatabase()` runs FIRST, before the marker table is
   * touched. The provider owns a DEDICATED connection, so on a brand-new DB the
   * database itself may not exist yet — a `create table telescope_schema_meta`
   * issued before `ensureDatabase()` would hit "unknown database" on MySQL/PG.
   * `ensureDatabase()` creates it when missing and is a single cheap existence
   * check when it already exists (the common case: the host app is already
   * connected to that database), so paying for it every boot is negligible next
   * to the multi-second `schema.update` introspection the gate eliminates.
   */
  private async reconcileSchema(orm: MikroORM): Promise<void> {
    // (0) Create the database if the owned connection points at one that does
    //     not exist yet. MUST precede any statement on the connection.
    await orm.schema.ensureDatabase();
    await ensureNamespace(orm);

    const ownedTableNames = collectOwnedTableNames(orm);

    // (1) Idempotent, introspection-free marker table (empty-DB safe).
    await orm.em
      .getConnection()
      .execute(createSchemaMetaTableSql(qualifiedTable(orm, 'telescope_schema_meta')));

    // (2) One PK read + (3) in-memory expected fingerprint.
    const stored = await readStoredFingerprint(orm);
    const expected = computeExpectedFingerprint(orm, ownedTableNames);

    // (4) Steady state: identical fingerprint ⇒ skip the whole-DB schema.update.
    if (stored === expected) return;

    // (5) Absent/mismatch ⇒ heal once, under a best-effort advisory lock so
    //     concurrent pods don't all introspect.
    const lock = await acquireSchemaLock(orm);
    try {
      // Another pod may have healed between our SELECT and the lock; re-check.
      const reStored = await readStoredFingerprint(orm);
      if (reStored === expected) return;

      // `{ safe: true }` disables BOTH table and column dropping, but not index dropping: the
      // diff drops every index the entities do not declare. Those statements are taken out, so
      // the update is additive-only and keeps the opt-in Overview indexes (and any index a host
      // added) — see `keepForeignIndexes`.
      const sql = keepForeignIndexes(await orm.schema.getUpdateSchemaSQL({ safe: true }));
      if (sql.trim() !== '') await orm.schema.execute(sql);
      await writeStoredFingerprint(orm, expected);
    } finally {
      await lock.release();
    }
  }

  /**
   * Creates the opt-in indexes the console's Overview and Pulse read through (see
   * {@link overviewIndexStatements}), skipping those that exist. Run it once, from a migration or a
   * one-off script, never on every boot: on PostgreSQL the indexes build `CONCURRENTLY` (writes go
   * on), on MySQL online, on SQLite with writes blocked while they build. They add about half to
   * the size of the table's indexes. Returns the names it created; a run that creates none
   * changes nothing (PostgreSQL's autovacuum thresholds are set along with the indexes).
   */
  async createOverviewIndexes(): Promise<string[]> {
    await this.init();
    const orm = this.orm;
    if (orm === null) throw new Error('MikroOrmStorageProvider: init() must run before use');
    const dialect = dialectOf(orm);
    if (dialect === 'other') {
      throw new Error(
        'MikroOrmStorageProvider: Overview indexes exist for PostgreSQL, MySQL and SQLite only',
      );
    }
    const schema = schemaOf(orm);
    const connection = orm.em.getConnection();
    const existing = new Set<string>(
      (
        (await connection.execute(
          dialect === 'postgres'
            ? 'select indexname as name from pg_indexes where tablename = ? and schemaname = coalesce(?, current_schema())'
            : dialect === 'mysql'
              ? 'select distinct index_name as name from information_schema.statistics where table_name = ? and table_schema = coalesce(?, database())'
              : `select name from sqlite_master where type = 'index' and tbl_name = ? and ? is null`,
          [TelescopeEntry.tableName, schema ?? null],
        )) as { name: string }[]
      ).map((row) => row.name),
    );
    const created: string[] = [];
    const statements = overviewIndexStatements(dialect, schema !== undefined ? { schema } : {});
    for (const statement of statements) {
      const name = OVERVIEW_INDEX_NAMES.find((candidate) => statement.includes(candidate));
      // The table setting that goes with them (PostgreSQL's autovacuum thresholds) is applied
      // with the indexes it serves: a run that creates nothing changes nothing.
      if (name === undefined ? created.length === 0 : existing.has(name)) continue;
      await connection.execute(statement);
      if (name !== undefined) created.push(name);
    }
    return created;
  }

  async close(): Promise<void> {
    if (this.orm) {
      await this.orm.close(true);
      this.orm = null;
    }
  }

  private forkEm(): EntityManager {
    if (!this.orm) {
      throw new Error('MikroOrmStorageProvider: init() must run before use');
    }
    return this.orm.em.fork();
  }

  /**
   * Plain multi-row INSERTs, not `em.create()` + `flush()`: entries are write-once, so managed
   * entities and change sets bought nothing and cost several times the INSERT itself on a busy
   * host. Chunked by the ORM's `batchSize` so a large flush stays under every driver's
   * bound-parameter limit; a flush spanning several chunks runs in one transaction so it lands
   * whole or not at all, and the recorder's retry never re-inserts rows a failed attempt wrote.
   */
  async store(entries: Entry[]): Promise<void> {
    if (entries.length === 0) return;
    const em = this.forkEm();
    const chunk = em.config.get('batchSize');
    if (entries.length <= chunk) {
      await em.insertMany(TelescopeEntry, entries.map(entryToRowData));
      return;
    }
    await em.transactional(async (tx) => {
      for (let offset = 0; offset < entries.length; offset += chunk) {
        await tx.insertMany(
          TelescopeEntry,
          entries.slice(offset, offset + chunk).map(entryToRowData),
        );
      }
    });
  }

  async update(id: string, patch: Partial<Entry>): Promise<void> {
    const em = this.forkEm();
    const row = await em.findOne(TelescopeEntry, { id });
    if (!row) return;

    const { id: _ignoredId, ...rest } = patch;
    const patchData: Partial<TelescopeEntryRow> = { ...rest };
    if (patch.tags !== undefined) {
      patchData.tagsText = padTags(patch.tags);
    }
    em.assign(row, patchData);
    await em.flush();
  }

  async find(id: string): Promise<EntryWithBatch | null> {
    const em = this.forkEm();
    const row = await em.findOne(TelescopeEntry, { id });
    if (!row) return null;
    const batch = await this.batch(row.batchId);
    return { ...rowToEntry(row), batch };
  }

  async get(query: EntryQuery): Promise<Page<Entry>> {
    const em = this.forkEm();
    const where: FilterQuery<TelescopeEntryRow> = {};

    if (query.ids !== undefined) {
      // Empty id set ⇒ no rows (an `id IN ()` would match nothing anyway, but we
      // skip the round-trip entirely).
      if (query.ids.length === 0) {
        return { data: [], nextCursor: null };
      }
      where.id = { $in: query.ids };
    }
    // Presence-based, not truthy: an explicit empty-string filter must still
    // apply (matching the in-memory/sqlite/redis providers, which all use
    // `!== undefined`). A truthy check would silently drop a `type: ''` filter.
    if (query.type !== undefined) where.type = query.type;
    if (query.familyHash !== undefined) where.familyHash = query.familyHash;
    if (query.batchId !== undefined) where.batchId = query.batchId;
    if (query.traceId !== undefined) where.traceId = query.traceId;
    if (query.tag !== undefined) where.tagsText = { $like: `% ${query.tag} %` };

    if (query.before || query.after) {
      where.createdAt = {
        ...(query.after && { $gt: query.after }),
        ...(query.before && { $lt: query.before }),
      };
    }

    const cursor = query.cursor ? decodeCursor(query.cursor) : null;
    if (cursor) {
      const cursorDate = new Date(cursor.createdAt);
      where.$or = [
        { createdAt: { $lt: cursorDate } },
        { createdAt: cursorDate, id: { $lt: cursor.id } },
      ];
      // Says nothing the `$or` does not, but it is the term an index can seek to: on the `$or`
      // alone a deep page walks every newer row.
      where.$and = [{ createdAt: { $lte: cursorDate } }];
    }

    // Free-text scan over the stored content JSON, ANDed with every other filter
    // (and the cursor keyset). `content` is a JSON property, so a plain
    // `{ content: { $like } }` would JSON-encode the operand to `'"%term%"'` and
    // never match; `raw('content')` references the underlying text column directly,
    // yielding `content LIKE '%term%'`. The LIKE runs in SQL over the column, so it
    // is independent of the omitContent field projection. Wrapped in `$and` so it
    // composes with the cursor's own `$or` clause without clobbering it.
    const finalWhere: FilterQuery<TelescopeEntryRow> =
      query.search !== undefined
        ? { $and: [where, { [raw('content')]: { $like: `%${query.search}%` } }] }
        : where;

    const limit = resolveLimit(query.limit);
    const rows = await em.find(TelescopeEntry, finalWhere, {
      orderBy: { createdAt: 'desc', id: 'desc' },
      limit: limit + 1,
      // omitContent: project every column except the heavy content blob so the
      // driver never SELECTs/materializes it.
      ...(query.omitContent ? { fields: [...CONTENTLESS_FIELDS] } : {}),
    });

    const hasMore = rows.length > limit;
    const slice = rows.slice(0, limit);
    const last = slice.at(-1);
    const nextCursor = hasMore && last ? encodeCursor(last.createdAt.getTime(), last.id) : null;

    return { data: slice.map((row) => rowToEntry(row, query.omitContent === true)), nextCursor };
  }

  async batch(batchId: string): Promise<Entry[]> {
    const em = this.forkEm();
    const rows = await em.find(TelescopeEntry, { batchId }, { orderBy: { sequence: 'asc' } });
    return rows.map((row) => rowToEntry(row));
  }

  async tags(prefix?: string, query?: TagQuery): Promise<TagCount[]> {
    const em = this.forkEm();
    const rows = await em.find(
      TelescopeEntry,
      {},
      {
        orderBy: { createdAt: 'desc', id: 'desc' },
        // The newest 10 000 rows at most; fewer when the caller asks for fewer (`recent`).
        limit: query?.recent !== undefined ? Math.max(0, Math.min(10000, query.recent)) : 10000,
        fields: ['tags'],
      },
    );

    const search = query?.search?.trim().toLowerCase();
    const counts = new Map<string, number>();
    for (const row of rows) {
      for (const tag of row.tags) {
        if (prefix && !tag.startsWith(prefix)) continue;
        if (search && !tag.toLowerCase().includes(search)) continue;
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }
    // Count descending, ties by tag: the total order `offset` pages over.
    const ordered = [...counts.entries()]
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count || (a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : 0));
    if (query?.limit === undefined) return ordered;
    const offset = query.offset ?? 0;
    return ordered.slice(offset, offset + query.limit);
  }

  async prune(olderThan: Date, keepLast?: number): Promise<number> {
    const em = this.forkEm();
    if (keepLast === undefined) {
      return em.nativeDelete(TelescopeEntry, { createdAt: { $lt: olderThan } });
    }

    const older = await em.find(
      TelescopeEntry,
      { createdAt: { $lt: olderThan } },
      { orderBy: { createdAt: 'desc', id: 'desc' }, fields: ['id'] },
    );
    const toDelete = older.slice(keepLast).map((row) => row.id);
    if (toDelete.length === 0) return 0;
    return em.nativeDelete(TelescopeEntry, { id: { $in: toDelete } });
  }

  async pruneScopedBatch(input: BoundedPruneScope): Promise<BoundedPruneResult> {
    const em = this.forkEm();
    const limit = input.limit;
    if (input.type !== undefined || !input.excludeTypes?.length) {
      return pruneOldestBatch(em, scopedWhere(input), limit);
    }
    // All types but some, one type at a time. As one `type NOT IN (…)` query the planner walks the
    // `created_at` index from the oldest row and steps over every row of the excluded types, which
    // are excluded because they are kept longer: on a table where they hold most of the rows, each
    // batch read the whole retained backlog to find a few hundred rows (10 s for 1,000 rows next to
    // 2.8M kept `durable` entries). Per type it reads only that type's expired rows.
    const excluded = new Set(input.excludeTypes);
    let deleted = 0;
    for (const type of startingAfter(await distinctTypes(em), this.lastPrunedType)) {
      if (excluded.has(type)) continue;
      const batch = await pruneOldestBatch(
        em,
        scopedWhere({ before: input.before, type }),
        limit - deleted,
      );
      deleted += batch.deleted;
      if (batch.hasMore) {
        this.lastPrunedType = type;
        return { deleted, hasMore: true };
      }
    }
    return { deleted, hasMore: false };
  }

  async tryAcquireLease(
    key: string,
    owner: string,
    ttlMs: number,
    nowMs: number,
  ): Promise<boolean> {
    const em = this.forkEm();
    const expiresAt = nowMs + ttlMs;
    // Atomicity comes from the CONDITIONAL UPDATE, not from the transaction
    // isolation level: `update ... where key = ? and (expires_at <= ? or owner = ?)`
    // is a single statement that takes a row lock, so exactly one of two racing
    // pods can match. Whoever matches gets the lease; the other's update affects
    // zero rows.
    return em.transactional(async (tx) => {
      const updated = await tx.nativeUpdate(
        TelescopeLease,
        { key, $or: [{ expiresAt: { $lte: nowMs } }, { owner }] },
        { owner, expiresAt },
      );
      if (updated > 0) return true;
      // No row matched: either somebody else holds a live lease, or there is no
      // row at all. Distinguish by trying the insert — the primary key makes a
      // concurrent double-insert impossible, and a duplicate-key failure simply
      // means the other pod won the race.
      const existing = await tx.findOne(TelescopeLease, { key });
      if (existing !== null) return false;
      try {
        await tx.insert(TelescopeLease, { key, owner, expiresAt });
        return true;
      } catch {
        return false;
      }
    });
  }

  async releaseLease(key: string, owner: string): Promise<void> {
    const em = this.forkEm();
    // Owner-scoped: a holder whose lease already expired and was re-granted must
    // not delete the new holder's row.
    await em.nativeDelete(TelescopeLease, { key, owner });
  }

  async pruneScoped(input: PruneScope): Promise<number> {
    const em = this.forkEm();
    const where = scopedWhere(input);
    if (input.keepLast === undefined) {
      return em.nativeDelete(TelescopeEntry, where);
    }

    const older = await em.find(TelescopeEntry, where, {
      orderBy: { createdAt: 'desc', id: 'desc' },
      fields: ['id'],
    });
    const toDelete = older.slice(input.keepLast).map((row) => row.id);
    if (toDelete.length === 0) return 0;
    return em.nativeDelete(TelescopeEntry, { id: { $in: toDelete } });
  }

  async clear(): Promise<void> {
    const em = this.forkEm();
    await em.nativeDelete(TelescopeEntry, {});
    await em.nativeDelete(TelescopeRollup, {});
  }

  // ── RollupStore SPI ────────────────────────────────────────────────────────

  /**
   * Additively merge deltas into `telescope_rollups`: count/sum accumulate, `max`
   * keeps the running maximum and the histogram adds element-wise, per
   * (metric, bucketStart).
   *
   * On MySQL/MariaDB, PostgreSQL and SQLite this is one native upsert per chunk
   * of buckets, with every merge done by the database against the row as it is
   * at write time, so concurrent writers (other pods) never lose each other's
   * increments. Buckets are written in key order, so two writers touching the
   * same buckets lock them in the same order. Other drivers fall back to a
   * transactional read-modify-write.
   */
  async recordRollups(deltas: RollupDelta[]): Promise<void> {
    if (deltas.length === 0) return;
    const em = this.forkEm();
    const platform = em.getPlatform();
    const dialect = rollupUpsertDialect(platform.constructor.name);
    if (dialect === null) {
      await this.recordRollupsReadModifyWrite(em, deltas);
      return;
    }
    const tableName = em.getMetadata().get(TelescopeRollup).tableName;
    const schema = this.orm ? schemaOf(this.orm) : undefined;
    const quote = (identifier: string): string => platform.quoteIdentifier(identifier);
    const buckets = mergeDeltasByBucket(deltas);
    const connection = em.getConnection();
    for (let offset = 0; offset < buckets.length; offset += ROLLUP_UPSERT_CHUNK) {
      const chunk = buckets.slice(offset, offset + ROLLUP_UPSERT_CHUNK);
      await connection.execute(
        rollupUpsertSql(dialect, quote, tableName, chunk.length, schema),
        chunk.flatMap((delta) => [
          delta.metric,
          delta.bucketStart,
          delta.count,
          delta.sum,
          delta.max,
          JSON.stringify(normalizeHistogram(delta.histogram)),
        ]),
        'run',
      );
    }
  }

  private async recordRollupsReadModifyWrite(
    em: EntityManager,
    deltas: RollupDelta[],
  ): Promise<void> {
    await em.transactional(async (tx) => {
      for (const delta of deltas) {
        const existing = await tx.findOne(TelescopeRollup, {
          metric: delta.metric,
          bucketStart: delta.bucketStart,
        });
        if (existing) {
          existing.count += delta.count;
          existing.sum += delta.sum;
          existing.max = Math.max(existing.max, delta.max);
          // Element-wise histogram merge; legacy null reads back as zeros.
          existing.histogram = mergeHistograms(
            normalizeHistogram(existing.histogram),
            delta.histogram,
          );
        } else {
          tx.create(TelescopeRollup, {
            metric: delta.metric,
            bucketStart: delta.bucketStart,
            count: delta.count,
            sum: delta.sum,
            max: delta.max,
            histogram: normalizeHistogram(delta.histogram),
          });
        }
      }
    });
  }

  /**
   * Window aggregation in SQL (pulse, timeseries) on SQLite, MySQL/MariaDB and PostgreSQL: a few
   * GROUP BYs instead of paging the window into Node. Other drivers throw, and the core scans.
   */
  async aggregate(request: EntryAggregation): Promise<EntryAggregateResult> {
    const em = this.forkEm();
    const dialect = this.orm ? dialectOf(this.orm) : 'other';
    if (dialect === 'other') {
      throw new Error('MikroOrmStorageProvider: aggregate needs SQLite, MySQL or PostgreSQL');
    }
    const platform = em.getPlatform();
    const tableName = em.getMetadata().get(TelescopeEntry).tableName;
    const schema = this.orm ? schemaOf(this.orm) : undefined;
    const quote = (identifier: string): string => platform.quoteIdentifier(identifier);
    const connection = em.getConnection();
    if (dialect === 'postgres' && this.postgresVersion === null) {
      try {
        const [row] = (await connection.execute('show server_version_num', [], 'all')) as {
          server_version_num?: string;
        }[];
        this.postgresVersion = Number(row?.server_version_num ?? 0);
      } catch {
        this.postgresVersion = 0;
      }
    }
    return aggregateSql(
      {
        dialect,
        dateBin: dialect === 'postgres' && (this.postgresVersion ?? 0) >= 140_000,
        table: schema === undefined ? quote(tableName) : `${quote(schema)}.${quote(tableName)}`,
        date: (value) => platform.processDateProperty(value),
        execute: async (sql, params) =>
          (await connection.execute(sql, params, 'all')) as Record<string, unknown>[],
      },
      request,
    );
  }

  async queryRollups(
    metrics: string[],
    fromBucket: number,
    toBucket: number,
  ): Promise<RollupBucket[]> {
    if (metrics.length === 0) return [];
    const em = this.forkEm();
    const rows = await em.find(TelescopeRollup, {
      metric: { $in: metrics },
      bucketStart: { $gte: fromBucket, $lte: toBucket },
    });
    return rows.map((row: TelescopeRollupRow) => ({
      metric: row.metric,
      bucketStart: row.bucketStart,
      count: row.count,
      sum: row.sum,
      max: row.max,
      histogram: normalizeHistogram(row.histogram),
    }));
  }
}

/** Buckets per rollup upsert statement (6 bound values each). */
const ROLLUP_UPSERT_CHUNK = 100;

type RollupUpsertDialect = 'mysql' | 'postgresql' | 'sqlite';

/** The upsert flavour for a MikroORM platform class name, or null when it has none here. */
function rollupUpsertDialect(platformName: string): RollupUpsertDialect | null {
  const name = platformName.toLowerCase();
  if (name.includes('mysql') || name.includes('maria')) return 'mysql';
  if (name.includes('postgre')) return 'postgresql';
  if (name.includes('sqlite') || name.includes('libsql')) return 'sqlite';
  return null;
}

/** One delta per (metric, bucketStart), sorted by that key: an upsert may touch a row once. */
function mergeDeltasByBucket(deltas: RollupDelta[]): RollupDelta[] {
  const byKey = new Map<string, RollupDelta>();
  for (const delta of deltas) {
    const key = `${delta.metric}\u0000${delta.bucketStart}`;
    const existing = byKey.get(key);
    if (existing === undefined) {
      byKey.set(key, { ...delta, histogram: normalizeHistogram(delta.histogram) });
    } else {
      existing.count += delta.count;
      existing.sum += delta.sum;
      existing.max = Math.max(existing.max, delta.max);
      existing.histogram = mergeHistograms(existing.histogram, delta.histogram);
    }
  }
  return [...byKey.values()].sort(
    (a, b) =>
      (a.metric < b.metric ? -1 : a.metric > b.metric ? 1 : 0) || a.bucketStart - b.bucketStart,
  );
}

/**
 * `INSERT ... ON CONFLICT/ON DUPLICATE KEY UPDATE` for `rows` rollup buckets.
 * The histogram is a fixed-length JSON array, rebuilt cell by cell as the sum
 * of the stored cell (0 when the column is null or short) and the new one.
 */
function rollupUpsertSql(
  dialect: RollupUpsertDialect,
  quote: (identifier: string) => string,
  tableName: string,
  rows: number,
  schema?: string,
): string {
  const table = schema === undefined ? quote(tableName) : `${quote(schema)}.${quote(tableName)}`;
  const columns = ['metric', 'bucket_start', 'count', 'sum', 'max', 'histogram'];
  const values = Array.from({ length: rows }, () => `(${columns.map(() => '?').join(', ')})`);
  const insert = `insert into ${table} (${columns.map(quote).join(', ')}) values ${values.join(', ')}`;
  const [count, sum, max, histogram] = ['count', 'sum', 'max', 'histogram'].map(quote) as [
    string,
    string,
    string,
    string,
  ];
  const cells = Array.from({ length: HISTOGRAM_BUCKET_COUNT }, (_, index) => index);

  if (dialect === 'mysql') {
    const cell = (source: string, index: number): string =>
      `cast(coalesce(json_extract(${source}, '$[${index}]'), 0) as signed)`;
    const merged = cells
      .map((index) => `${cell(histogram, index)} + ${cell(`values(${histogram})`, index)}`)
      .join(', ');
    return `${insert} on duplicate key update ${count} = ${count} + values(${count}), ${sum} = ${sum} + values(${sum}), ${max} = greatest(${max}, values(${max})), ${histogram} = json_array(${merged})`;
  }

  const current = (column: string): string => `${table}.${column}`;
  const incoming = (column: string): string => `excluded.${column}`;
  const conflict = `on conflict (${quote('metric')}, ${quote('bucket_start')}) do update set`;
  const totals = `${count} = ${current(count)} + ${incoming(count)}, ${sum} = ${current(sum)} + ${incoming(sum)}`;

  if (dialect === 'postgresql') {
    const cell = (source: string, index: number): string =>
      `coalesce((${source} ->> ${index})::bigint, 0)`;
    const merged = cells
      .map((index) => `${cell(current(histogram), index)} + ${cell(incoming(histogram), index)}`)
      .join(', ');
    return `${insert} ${conflict} ${totals}, ${max} = greatest(${current(max)}, ${incoming(max)}), ${histogram} = jsonb_build_array(${merged})`;
  }

  const cell = (source: string, index: number): string =>
    `coalesce(json_extract(${source}, '$[${index}]'), 0)`;
  const merged = cells
    .map((index) => `${cell(current(histogram), index)} + ${cell(incoming(histogram), index)}`)
    .join(', ');
  return `${insert} ${conflict} ${totals}, ${max} = max(${current(max)}, ${incoming(max)}), ${histogram} = json_array(${merged})`;
}

/** `types` starting after `last`, so a type with a long backlog takes turns with the others. */
function startingAfter(types: string[], last: string | null): string[] {
  const sorted = [...types].sort();
  const from = last === null ? -1 : sorted.findIndex((type) => type > last);
  return from <= 0 ? sorted : [...sorted.slice(from), ...sorted.slice(0, from)];
}
