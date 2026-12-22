import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
  Optional,
} from '@nestjs/common';
import { DiagnosisCoordinator } from '../ai/diagnosis-coordinator.js';
import type { FleetSource } from '../alerts/fleet-rules.js';
import { resolveAlerts } from '../alerts/resolve-alerts.js';
import { TelescopeAlerter } from '../alerts/telescope-alerter.js';
import type { ResolvedCoreConfig } from '../config/options.js';
import { samplingCanDrop, samplingRates } from '../config/sampling.js';
import { querySamplingCanDrop } from '../config/volume.js';
import { createBatch } from '../context/batch.js';
import { CONTEXT_ACCESSOR, type ContextAccessor } from '../context/context-accessor.js';
import { TelescopeContext } from '../context/telescope-context.js';
import { lenientTenancy, readTenancy, tenantTagPrefix } from '../context/tenancy.js';
import { setTelescopeDump } from '../dump/telescope-dump.js';
import { type BatchOrigin, type Entry, EntryType, type RecordInput } from '../entry/entry.js';
import { entryId } from '../entry/entry-id.js';
import { ExtensionRegistry } from '../extension/registry.js';
import type {
  DashboardSection,
  ExtensionActionInfo,
  ExtensionContext,
  Panel,
} from '../extension/types.js';
import {
  coveredEntryType,
  isTelescopeSpanProcessorActive,
  reportCoveredOutcome,
  telescopeRuntime,
} from '../otel/telescope-runtime.js';
import { setTelescopeRecordSink } from '../record/telescope-record.js';
import { Recorder, type RecorderSelfMetrics } from '../recorder/recorder.js';
import { EntryEvents } from '../sse/entry-events.js';
import type { StorageProvider } from '../storage/storage-provider.js';
import { intersectViews, type TenantView, tenantViewOf } from '../storage/tenant-scoped-storage.js';
// packages/core/src/nest/telescope.service.ts
import { isTracingActive } from '../tracing/runtime.js';
import { appOfEntry, appViewOf } from './console-app-scope.js';
import { captureException, type ExceptionCaptureDetails } from './exception-capture.js';
import {
  TELESCOPE_CONFIG,
  TELESCOPE_EXTENSIONS,
  TELESCOPE_OPTIONS,
  TELESCOPE_STORAGE,
  type TelescopeModuleOptions,
} from './telescope.options.js';
import type { BatchHandle } from './watcher.js';

export interface TelescopeMeta {
  enabled: boolean;
  droppedCount: number;
  /**
   * The watchers that recorded the entries in view, so a panel can tell "nothing happened" from
   * "nothing is measured". This process's own on a standalone app; on a control plane the union of
   * what the instances of the apps in view report with their heartbeats. Absent when unknown (an
   * app in view runs a version that does not report them, or the fleet is off).
   */
  watchers?: string[];
  traceLink: string | null;
  /**
   * Whether the host wired a `traceContext` provider. When `false`, every entry's
   * `trace_id` is null, so the dashboard's Traces page is permanently empty — the
   * UI hides that nav item, mirroring how unregistered watchers hide their types.
   */
  tracesEnabled: boolean;
  /** Resolved retention window from `prune`, or `null` when unbounded. */
  retention: { afterMs: number; keepLast: number | null } | null;
  /**
   * Whether on-demand pruning is available from the dashboard: requires both a
   * configured retention window (`prune`) AND mutations enabled (`mutations: true`,
   * the same switch the queue mutations use). When `false`,
   * the dashboard hides/disables the "Prune now" control.
   */
  pruneEnabled: boolean;
  /**
   * Whether the query EXPLAIN feature is available (the host configured an
   * `explainQuery` hook). When `false`, the dashboard hides the "Explain" button.
   */
  explainEnabled: boolean;
  /** Resolved per-type sample rates (0..1). Empty when no sampling configured. */
  sampling: Record<string, number>;
  /**
   * Webhook alerting state: whether `alerts` is configured and how many rules
   * are armed. The dashboard surfaces this as a read-only "Alerts: N rules" badge.
   */
  alerts: { enabled: boolean; ruleCount: number };
  /**
   * AI exception-diagnosis state. `enabled` is true when the host configured a
   * `diagnoser`; the dashboard renders the "Diagnose with AI" button on exception
   * detail pages only then. `mode` mirrors the configured mode (`'on-demand'` by
   * default), purely informational for the UI.
   */
  ai: { enabled: boolean; mode: 'auto' | 'on-demand' | null };
  /**
   * CPU flamegraph profiling state. `enabled` gates the dashboard's Profiles tab;
   * `sampleRate` is surfaced as a read-only badge. Both come straight from the
   * resolved config (off by default).
   */
  profiling: { enabled: boolean; sampleRate: number };
  /** Entry types contributed by extensions (id/label/dot) — feeds the UI nav. */
  entryTypes: { id: string; label: string; dot: string }[];
  /** Dashboards contributed by extensions — feeds the UI nav + routes + panel rendering. */
  dashboards: {
    id: string;
    label: string;
    navGroup?: string;
    panels: Panel[];
    sections?: DashboardSection[];
  }[];
  /** Write actions extensions expose to their dashboards (`run` omitted). */
  actions: ExtensionActionInfo[];
  /** Whether mutations (queue actions, prune, extension actions…) are on (`mutations: true`). */
  mutations: boolean;
  /** Whether this telescope keeps a fleet (a control plane, or `fleet: true`): the Fleet page. */
  fleet: boolean;
}

/**
 * Self-observability snapshot for surfacing Telescope's OWN overhead. Combines
 * the Recorder's cheap self-metrics with whether capture is enabled and an
 * on-demand micro-benchmark of the per-capture cost (never measured on the live
 * `record()` path).
 */
export interface TelescopeHealth extends RecorderSelfMetrics {
  /** Whether capture is currently enabled (from config). */
  enabled: boolean;
  /** Mean nanoseconds per capture, from an on-demand micro-benchmark. */
  captureCostNanos: number;
}

/** Iterations used by the on-demand capture-cost micro-benchmark. */
const CAPTURE_COST_BENCHMARK_ITERATIONS = 1000;
/** How long one capture-cost measurement is reported before /health re-measures. */
const CAPTURE_COST_TTL_MS = 60_000;

@Injectable()
export class TelescopeService implements OnModuleInit, OnApplicationShutdown {
  readonly context = new TelescopeContext();
  private readonly recorder: Recorder;
  private readonly logger = new Logger(TelescopeService.name);
  private flushTimer: ReturnType<typeof setInterval> | null = null;
  private watcherTypes: string[] = [];
  /** Resolved (boot-validated) alerting config, or `null` when unconfigured. */
  private readonly alerts: ReturnType<typeof resolveAlerts>;
  private alerter: TelescopeAlerter | null = null;
  /** AI exception-diagnosis coordinator, or `null` when `ai` is unconfigured. */
  private readonly diagnosis: DiagnosisCoordinator | null;
  private captureCost: { nanos: number; measuredAtMs: number } | null = null;

  constructor(
    @Inject(TELESCOPE_CONFIG) private readonly config: ResolvedCoreConfig,
    @Inject(TELESCOPE_STORAGE) private readonly storage: StorageProvider,
    @Inject(TELESCOPE_OPTIONS) private readonly options: TelescopeModuleOptions,
    @Inject(TELESCOPE_EXTENSIONS)
    private readonly extensions: ExtensionRegistry = new ExtensionRegistry(
      [],
      {} as ExtensionContext,
    ),
    // Soft-detected `@dudousxd/nestjs-context` accessor: an OPTIONAL peer. When
    // the app imports nestjs-context, its provider binds the shared
    // CONTEXT_ACCESSOR symbol and DI resolves it here; otherwise it stays
    // undefined and entries are enriched exactly as before. No hard import.
    @Optional()
    @Inject(CONTEXT_ACCESSOR)
    private readonly contextAccessor: ContextAccessor | undefined = undefined,
    @Inject(EntryEvents)
    private readonly entryEvents: EntryEvents = new EntryEvents(),
  ) {
    // Boot-validate alerts FIRST (fail-closed at provider instantiation): no destination / empty rules / bad duration throws.
    this.alerts = resolveAlerts(this.options.alerts);
    // Build the AI coordinator (if configured) BEFORE the Recorder so its
    // auto-mode flush hook can be wired into `onFlushStored` below. The
    // coordinator is a no-op on the flush path in on-demand mode.
    this.diagnosis =
      this.options.ai !== undefined
        ? new DiagnosisCoordinator(this.options.ai, this.storage, {
            // Tenancy on: a diagnosis is cached and built per organization.
            tenancy: { viewOfEntry: (entry) => this.tenantViewOfEntry(entry) },
          })
        : null;
    this.recorder = new Recorder({
      storage,
      context: this.context,
      instanceId: config.instanceId,
      taggers: config.taggers,
      redact: config.redact,
      sampling: config.sampling,
      bufferSize: config.recorder.bufferSize,
      flushBatchSize: config.recorder.flushBatchSize,
      retryDelayMs: config.recorder.retryDelayMs,
      idFactory: entryId,
      ...(config.filter ? { filter: config.filter } : {}),
      ...(config.ignoreQueries ? { ignoreQueries: config.ignoreQueries } : {}),
      ...(config.query ? { query: config.query } : {}),
      ...(config.cache ? { cache: config.cache } : {}),
      ...(config.traceContext ? { traceContext: config.traceContext } : {}),
      // Additive, opt-in context enrichment (traceId fallback + user/tenant
      // tags). Present only when nestjs-context bound the shared accessor token.
      ...(this.contextAccessor ? { contextAccessor: this.contextAccessor } : {}),
      // Tenancy on: the tenant tag comes from the context's tenant filter instead.
      ...(this.options.tenancy !== undefined ? { tenancy: this.options.tenancy } : {}),
      // Complete-count metrics tap: fan every record out to extension observers
      // (e.g. the OTel exporter) before sampling, so exported counters are honest.
      onRecorded: (input) => this.extensions.notifyRecord(input),
      // Tells the OpenTelemetry span processor whether a covered call's entry was kept, so it
      // shows the call's span only when sampling dropped the entry.
      onSampled: (input, kept) => reportCoveredOutcome(input.type, kept),
      // Per-flush new-exception evaluation: cheap map lookup per stored exception,
      // batch-context fetch only on a real fire. Delegates to the alerter built
      // just below; the closure reads `this.alerter` at flush time (always set by
      // then). Never throws into the flush — the alerter swallows failures.
      // The same path drives AI auto-mode: a NEW family kicks off a fire-and-
      // forget diagnosis (no-op in on-demand mode / when AI is off).
      onFlushStored: (entries) => {
        this.diagnosis?.observeFlush(entries);
        this.entryEvents.emitEntries(entries);
        // Exception alerts queue behind the flush (the alerter serializes them
        // and never rejects), so a slow channel cannot stall the next flush.
        void this.alerter?.evaluateFlush(entries);
        // Span/trace export and any other extension flush consumers. Awaited so
        // the flush chain settles them; the registry isolates each (never throws).
        return this.extensions.notifyFlush(entries);
      },
    });
    // Construct the alerter AFTER the Recorder so its `droppedCount` baseline can
    // be read. The interval is started later in onModuleInit; the new-exception
    // hook above is already wired and becomes live as soon as this is assigned.
    if (this.alerts !== null) {
      this.alerter = new TelescopeAlerter({
        alerts: this.alerts,
        storage: this.storage,
        instanceId: this.config.instanceId,
        droppedCount: () => this.recorder.droppedCount,
        // The fleet rules read the fleet once `TelescopeFleet` hands it over.
        fleet: () => this.fleetSource,
        // In auto-mode, let a firing new-exception alert briefly await the AI
        // diagnosis and attach it. on-demand / off → no hook, no enrichment.
        ...(this.diagnosis?.isAuto
          ? {
              diagnosisFor: (_familyHash: string, entry: Entry) =>
                this.diagnosis?.awaitForAlert(entry) ?? Promise.resolve(null),
            }
          : {}),
      });
    }
    // Wire the global dump sink so `telescopeDump(value, label)` can be called
    // anywhere without injecting this service. Cleared on shutdown.
    if (config.enabled) setTelescopeDump((value, label) => this.dump(value, label));
    // Wire the global record sink so `telescopeRecord(input)` can be called
    // from boot-time integrations (e.g. a MikroORM query logger, constructed
    // at `MikroORM.init()` before Nest DI has this service) without
    // injecting it. Cleared on shutdown.
    if (config.enabled) setTelescopeRecordSink((input) => this.record(input));
    // Hand the same sink to code outside DI that reads the global runtime (the OpenTelemetry
    // span processor). Cleared on shutdown.
    if (this.config.enabled) {
      const runtime = telescopeRuntime();
      runtime.record = (input) => this.record(input);
      runtime.isPaused = () => this.recorder.isPaused;
      runtime.selfPath = `/${this.config.path}`;
      runtime.isSampled = (operation) =>
        samplingCanDrop(this.config.sampling, coveredEntryType(operation)) ||
        (operation === 'query' && querySamplingCanDrop(this.config.query));
      runtime.captureBatch = () => this.context.captureState();
      runtime.recordInBatch = (batch, input) =>
        this.context.runInState(batch, () => this.record(input));
    }
  }

  /**
   * Record a developer debug dump into the Dumps tab. The value is redacted by
   * the Recorder and correlated to the active batch automatically. Prefer the
   * free `telescopeDump()` at call sites that don't already inject this service.
   */
  /** The fleet the fleet alert rules read (set by `TelescopeFleet`). */
  private fleetSource: FleetSource | null = null;

  /** @internal Hands the fleet to the alerter's fleet rules. */
  setFleetSource(source: FleetSource | null): void {
    this.fleetSource = source;
  }

  dump(value: unknown, label?: string): void {
    this.record({ type: EntryType.Dump, content: { label: label ?? null, value } });
  }

  /** Normalized mount segment (no leading/trailing slash). Default `'telescope'`. */
  get path(): string {
    return this.config.path;
  }

  /**
   * Host-supplied hook to resolve the authenticated user from a raw request
   * (used by the request middleware). `undefined` when the host didn't supply
   * one — the middleware then falls back to reading `request.user`.
   */
  get resolveUser(): ((request: unknown) => unknown) | undefined {
    return this.options.resolveUser;
  }

  async onModuleInit(): Promise<void> {
    if (!this.config.enabled) return;
    // Retention guardrail: without `prune`, the entry table grows unbounded and
    // the windowed analytics scans (pulse/timeseries/stats) get slower over time.
    // Warn once at boot so hosts opt into a retention window (and/or `sampling`
    // for noisy request floods) rather than discovering the slowdown in prod.
    // A tenant without a local copy keeps nothing: retention is the control plane's.
    const keepsNothing =
      this.options.topology === 'tenant' && this.options.tenant?.local === undefined;
    if (this.config.prune === undefined && !keepsNothing) {
      this.logger.warn(
        'No `prune` configured — Telescope entries accumulate without bound, ' +
          'slowing analytics over time. Set e.g. `prune: { after: "1h" }` ' +
          '(and/or `sampling` to down-sample noisy request volume).',
      );
    } else if (!keepsNothing && Object.keys(this.config.sampling).length === 0) {
      // Retention is set, but with no `sampling` every captured entry is kept —
      // the retained working set is `prune.after × ingest rate × entry size`.
      // High-volume streams (cache hits especially) dominate that product, so
      // nudge hosts toward per-type sampling. INFO, single line, non-noisy.
      this.logger.log(
        'No `sampling` configured — high-volume streams (e.g. cache) are kept in full. ' +
          'Add per-type rates to bound store volume, e.g. `sampling: { cache: 0.1 }`.',
      );
    }
    // Let the storage acquire resources / ensure its schema before first use.
    await this.storage.init?.();
    this.flushTimer = setInterval(() => {
      this.recorder.flush().catch((error: unknown) => {
        this.logger.warn(`Telescope flush failed: ${(error as Error).message}`);
      });
    }, this.config.recorder.flushIntervalMs);
    // Don't keep the event loop alive solely for the flush timer.
    this.flushTimer.unref?.();
    // Start alerting when configured (unref'd interval for the rate rules; the
    // new-exception rule already runs via the Recorder's onFlushStored hook).
    // Never crashes the host — failures are swallowed inside the alerter.
    this.alerter?.start();
  }

  async onApplicationShutdown(): Promise<void> {
    // Detach the global dump sink so stray post-shutdown calls become no-ops.
    setTelescopeDump(null);
    // Detach the global record sink so stray post-shutdown calls become no-ops.
    setTelescopeRecordSink(null);
    const runtime = telescopeRuntime();
    runtime.record = null;
    runtime.isPaused = () => false;
    runtime.selfPath = null;
    runtime.isSampled = () => false;
    runtime.captureBatch = undefined;
    runtime.recordInBatch = undefined;
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = null;
    }
    if (this.alerter) {
      this.alerter.stop();
      await this.alerter.idle();
      this.alerter = null;
    }
    // Everything recorded so far, including what arrived while a timer flush was running.
    const lost = await this.recorder.close();
    if (lost > 0) {
      this.logger.warn(`Telescope shut down with ${lost} entries it could not store.`);
    }
    // Always close after the final flush. Providers that borrow a host resource no-op close().
    await this.storage.close?.();
  }

  /** Register the set of active watcher type names (for meta). */
  /** @internal Used by TelescopeWatcherRegistrar; not part of the public API. */
  setWatchers(types: string[]): void {
    this.watcherTypes = types;
  }

  /** Whether this telescope captures anything (`enabled`). */
  get isEnabled(): boolean {
    return this.config.enabled;
  }

  record(input: RecordInput): void {
    if (!this.config.enabled) return;
    this.recorder.record(input);
  }

  /**
   * Turn a thrown error into the same `exception` entry the Nest interceptor
   * produces — same family hash, same 4xx control-flow policy, same content
   * shape — for code that runs OFF the Nest execution pipeline: a queue job
   * body, a scheduled callback, a durable workflow step, an event listener.
   *
   * Records into whatever batch is active on the current async context, so an
   * exception thrown inside a watcher's `runInBatch` scope correlates to that
   * job/run instead of standing alone. Never throws (see `captureException`),
   * so a caller on its own failure path can call this immediately before
   * re-throwing the host's error without any risk of replacing it.
   */
  /**
   * Stores entries a tenant app sent (a control plane): already redacted and sampled there, kept
   * with their own ids and times. Rejects when the store fails, so the tenant retries.
   */
  async storeIngested(entries: Entry[]): Promise<void> {
    await this.recorder.storeRecorded(entries);
  }

  recordException(error: unknown, details?: ExceptionCaptureDetails): void {
    if (!this.config.enabled) return;
    captureException(
      (input) => this.recorder.record(input),
      error,
      this.options.exceptions,
      details,
    );
  }

  runInBatch<T>(origin: BatchOrigin, fn: () => Promise<T>): Promise<T> {
    // When disabled, do zero work — no batch, no ALS context.
    if (!this.config.enabled) return fn();
    const batch = createBatch(origin, entryId);
    return this.context.run(batch, fn);
  }

  /**
   * Open a batch and make it active for the current async execution (no
   * callback scope). Returns a handle; `end()` is a no-op today (the async
   * scope ends naturally) but is part of the contract for future cleanup.
   */
  beginBatch(origin: BatchOrigin): BatchHandle {
    const batch = createBatch(origin, entryId);
    if (this.config.enabled) this.context.enterWith(batch);
    return { id: batch.id, end: () => {} };
  }

  async flush(): Promise<void> {
    await this.recorder.flush();
  }

  /**
   * Pause capture (overload protection). While paused the Recorder drops new
   * `record()` calls; flushing continues so the buffer drains. Driven by the
   * OverloadGuard when event-loop lag crosses its threshold.
   */
  pause(): void {
    this.recorder.pause();
  }

  /** Resume capture after a {@link pause}. */
  resume(): void {
    this.recorder.resume();
  }

  /** Whether capture is currently paused by overload protection. */
  get isPaused(): boolean {
    return this.recorder.isPaused;
  }

  /**
   * The entry types this process's watchers record (`span` too while the OpenTelemetry span
   * processor runs, which is not a watcher). What `meta.watchers` lists on a standalone app, and
   * what this process's heartbeat reports.
   */
  enabledWatchers(): string[] {
    return isTelescopeSpanProcessorActive() && !this.watcherTypes.includes(EntryType.Span)
      ? [...this.watcherTypes, EntryType.Span]
      : [...this.watcherTypes];
  }

  /**
   * `watchers`: the watchers behind the entries in view when this process's own are not the
   * answer (a control plane: what the tenants in view report). `null` leaves the field out
   * (unknown), so the console claims nothing about a watcher being off.
   */
  async getMeta(options: { watchers?: string[] | null } = {}): Promise<TelescopeMeta> {
    const watchers = options.watchers === undefined ? this.enabledWatchers() : options.watchers;
    return {
      enabled: this.config.enabled,
      droppedCount: this.recorder.droppedCount,
      ...(watchers !== null ? { watchers } : {}),
      traceLink: this.config.traceLink ?? null,
      // Also on with tracing across apps (`propagation`, a tenant, a control plane): telescope
      // then keeps trace ids itself.
      tracesEnabled: this.config.traceContext !== undefined || isTracingActive(),
      retention: this.config.prune
        ? {
            afterMs: this.config.prune.afterMs,
            keepLast: this.config.prune.keepLast ?? null,
          }
        : null,
      pruneEnabled: this.config.prune !== undefined && this.options.mutations === true,
      explainEnabled: Boolean(this.options.explainQuery),
      sampling: samplingRates(this.config.sampling),
      alerts: {
        enabled: this.alerts !== null,
        ruleCount: this.alerts?.rules.length ?? 0,
      },
      ai: {
        enabled: this.diagnosis !== null,
        mode: this.diagnosis?.mode ?? null,
      },
      profiling: {
        enabled: this.config.profiling.enabled,
        sampleRate: this.config.profiling.sampleRate,
      },
      entryTypes: this.extensions.entryTypes(),
      dashboards: this.extensions.dashboards().map((d) => ({
        id: d.id,
        label: d.label,
        panels: d.panels,
        ...(d.navGroup ? { navGroup: d.navGroup } : {}),
        // Forward the sectioned layout too: extensions that declare their panels
        // under `sections` (with a flat `panels: []`) — e.g. the durable Workflows
        // dashboard — would otherwise render blank, because the UI only falls back
        // to `panels` when `sections` is absent. Dropping `sections` here was why
        // those dashboards showed nothing.
        ...(d.sections ? { sections: d.sections } : {}),
      })),
      actions: this.extensions.actions(),
      mutations: this.options.mutations === true,
      fleet: this.fleetSource !== null,
    };
  }

  /**
   * The view an entry's diagnosis is built and cached in: its organization (tenancy on) and its app
   * (on a control plane), so a diagnosis never mixes occurrences of other organizations or apps.
   * `null` for an entry with neither, as on a standalone app with tenancy off.
   */
  private tenantViewOfEntry(entry: Entry): TenantView | null {
    const app = appOfEntry(entry);
    return intersectViews(
      this.organizationViewOfEntry(entry),
      app === undefined ? null : appViewOf({ kind: 'apps', ids: [app] }),
    );
  }

  /**
   * The organization view of an entry (tenancy on): the most specific organization its tenant
   * tags name (an entry carries one tag per level of its chain, root first).
   * `null` with tenancy off, or for an entry with no organization (or recorded for all of them).
   */
  private organizationViewOfEntry(entry: Entry): TenantView | null {
    const tenancy = readTenancy(lenientTenancy(this.options.tenancy), this.contextAccessor);
    if (!tenancy.enabled) return null;
    const prefix = `${tenantTagPrefix(this.options.tenancy)}:`;
    const tag = [...entry.tags].reverse().find((t) => t.startsWith(prefix) && t !== `${prefix}*`);
    if (tag === undefined || tag === prefix) return null;
    return tenantViewOf(
      { kind: 'tenant', id: tag.slice(prefix.length) },
      tenantTagPrefix(this.options.tenancy),
      tenancy.nullRows,
    );
  }

  /**
   * AI exception-diagnosis coordinator, or `null` when `ai` is unconfigured. The
   * gated controller reads this to run the on-demand `diagnose` endpoint (and to
   * 404 when AI is off).
   */
  get diagnosisCoordinator(): DiagnosisCoordinator | null {
    return this.diagnosis;
  }

  /**
   * Self-observability snapshot: the Recorder's cheap self-metrics plus an
   * on-demand micro-benchmark of the per-capture cost. The benchmark runs the
   * synchronous enrich path on a representative input WITHOUT enqueuing, so it
   * never pollutes the live buffer or taxes real records.
   */
  getHealth(): TelescopeHealth {
    return {
      ...this.recorder.getSelfMetrics(),
      enabled: this.config.enabled,
      captureCostNanos: this.captureCostNanos(),
    };
  }

  /** The capture-cost benchmark, re-run at most once per {@link CAPTURE_COST_TTL_MS}. */
  private captureCostNanos(): number {
    const nowMs = Date.now();
    if (this.captureCost === null || nowMs - this.captureCost.measuredAtMs >= CAPTURE_COST_TTL_MS) {
      this.captureCost = {
        nanos: this.recorder.benchmarkRecordCost(CAPTURE_COST_BENCHMARK_ITERATIONS),
        measuredAtMs: nowMs,
      };
    }
    return this.captureCost.nanos;
  }
}
