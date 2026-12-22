// packages/core/src/nest/telescope.module.ts
import 'reflect-metadata';
import {
  type DynamicModule,
  Inject,
  type InjectionToken,
  Logger,
  type MiddlewareConsumer,
  Module,
  type NestModule,
  type OptionalFactoryDependency,
  type Provider,
  RequestMethod,
  type Type,
} from '@nestjs/common';
import { APP_INTERCEPTOR, DiscoveryModule, ModuleRef } from '@nestjs/core';
import { AiUsageService } from '../agent-metrics/ai-usage.service.js';
import { normalizeTelescopePath } from '../config/normalize-path.js';
import type { ResolvedCoreConfig } from '../config/options.js';
import { resolveConfig } from '../config/resolve-config.js';
import { TelescopeDiscoveryController } from '../discovery/discovery.controller.js';
import { TelescopeDiscovery } from '../discovery/discovery.service.js';
import { ExtensionRegistry } from '../extension/registry.js';
import { resolveFederation } from '../federation/config.js';
import { FederatedStorage } from '../federation/federated-storage.js';
import { TelescopeFleet } from '../fleet/fleet.service.js';
import { TelescopeProbesController } from '../fleet/probes.controller.js';
import { QueueMetricsService } from '../metrics/queue-metrics.service.js';
import { ServerStatsService } from '../metrics/server-stats.service.js';
import { StatsService } from '../metrics/stats.service.js';
import { TimeseriesService } from '../metrics/timeseries.service.js';
import { TracesService } from '../metrics/traces.service.js';
import { asTelescopeWorkStorage } from '../otel/telescope-runtime.js';
import { ProfilerService } from '../profiling/profiler.service.js';
import { PulseService } from '../pulse/pulse.service.js';
import { QueueManagerRegistry } from '../queue/queue-manager.registry.js';
import { ScheduleManagerRegistry } from '../schedule/schedule-manager.registry.js';
import { EntryEvents } from '../sse/entry-events.js';
import { StreamController } from '../sse/stream.controller.js';
import { SqliteStorageProvider } from '../storage/sqlite-storage-provider.js';
import type { StorageProvider } from '../storage/storage-provider.js';
import { asTenantScopedStorage } from '../storage/tenant-scoped-storage.js';
import { resolveTopology } from '../topology/config.js';
import { TelescopeIngestController } from '../topology/ingest.controller.js';
import { TelescopeIngest } from '../topology/ingest.service.js';
import { TelescopeKnownApps } from '../topology/known-apps.js';
import { RemoteTelescopeStore } from '../topology/remote-store.js';
import { TelescopeTracing } from '../tracing/tracing.service.js';
import { withStaticOptions } from './async-static-options.js';
import { ClientErrorController } from './client-error.controller.js';
import { UseConsoleAuthorize } from './console-authorize.guard.js';
import { consoleAuthorizeMissingWarning } from './console-authorize.js';
import { TelescopeConsolesController } from './console-switcher.js';
import { TELESCOPE_ROUTES_MOUNTED, TelescopeDevToolsRegistration } from './dev-tools.js';
import { dynamicController } from './dynamic-controller.js';
import { createExtensionContext } from './extension-context.factory.js';
import { TelescopeController } from './telescope.controller.js';
import {
  TELESCOPE_CONFIG,
  TELESCOPE_EXTENSIONS,
  TELESCOPE_OPTIONS,
  TELESCOPE_STORAGE,
  type TelescopeModuleOptions,
} from './telescope.options.js';
import { TelescopeService } from './telescope.service.js';
import { TelescopeCrashCapture } from './telescope-crash-capture.service.js';
import { TelescopeExceptionInterceptor } from './telescope-exception.interceptor.js';
import { TelescopeOverloadGuard } from './telescope-overload-guard.service.js';
import { TelescopePruner } from './telescope-pruner.service.js';
import { TelescopeRequestMiddleware } from './telescope-request.middleware.js';
import { TelescopeTools } from './telescope-tools.js';
import { TelescopeWatcherRegistrar } from './telescope-watcher-registrar.service.js';

/** The defined keys of `source` among `keys`. */
function pick<T extends object, K extends keyof T>(source: T, keys: K[]): Partial<Pick<T, K>> {
  const out: Partial<Pick<T, K>> = {};
  for (const key of keys) if (source[key] !== undefined) out[key] = source[key];
  return out;
}

/** Logs the "no `authorize`" warning once at boot, mounted routes or not (`routes: false`). */
const CONSOLE_AUTHORIZE_WARNING = Symbol('TELESCOPE_CONSOLE_AUTHORIZE_WARNING');
/** Which registration the app used (`TelescopeModule.forRoot()` / `.forRootAsync()`), named by the warning. */
const TELESCOPE_REGISTRATION = Symbol('TELESCOPE_REGISTRATION');

const SHARED_PROVIDERS: Provider[] = [
  {
    provide: CONSOLE_AUTHORIZE_WARNING,
    useFactory: (options: TelescopeModuleOptions, registration: string): true => {
      if (options.authorize === undefined) {
        new Logger('TelescopeModule').warn(
          consoleAuthorizeMissingWarning('@dudousxd/nestjs-telescope', registration),
        );
      }
      return true;
    },
    inject: [TELESCOPE_OPTIONS, TELESCOPE_REGISTRATION],
  },
  {
    provide: TELESCOPE_CONFIG,
    useFactory: (options: TelescopeModuleOptions) => resolveConfig(options),
    inject: [TELESCOPE_OPTIONS],
  },
  {
    provide: TELESCOPE_STORAGE,
    // Every storage call runs as Telescope's own work: no OpenTelemetry spans for it in the
    // app's traces, and nothing it causes is ingested by the span processor.
    // With tenancy on, a console call's reads only see the organization it shows (a no-op otherwise).
    // `topology: 'tenant'`: the store ships every entry to the control plane (innermost, so
    // redaction, sampling and tags already ran), keeping a local copy only with `tenant.local`.
    useFactory: (options: TelescopeModuleOptions): StorageProvider => {
      const topology = resolveTopology(options);
      const base =
        topology.kind === 'tenant'
          ? new RemoteTelescopeStore({
              transport: topology.transport,
              partition: topology.partition,
              token: topology.token,
              ...pick(topology.options, [
                'local',
                'relay',
                'bufferSize',
                'batchSize',
                'maxBatchBytes',
                'intervalMs',
              ]),
            })
          : (options.storage ?? new SqliteStorageProvider());
      const scoped = (store: StorageProvider): StorageProvider => {
        const storage = asTelescopeWorkStorage(store);
        return options.tenancy === false ? storage : asTenantScopedStorage(storage);
      };
      // `federation`: the console also reads other apps' own stores, each wrapped as this one is.
      const federation = resolveFederation(options);
      return federation === undefined
        ? scoped(base)
        : new FederatedStorage(scoped(base), federation.apps, scoped);
    },
    inject: [TELESCOPE_OPTIONS],
  },
  {
    provide: TELESCOPE_EXTENSIONS,
    useFactory: (
      options: TelescopeModuleOptions,
      config: ResolvedCoreConfig,
      moduleRef: ModuleRef,
    ): ExtensionRegistry =>
      new ExtensionRegistry(options.extensions ?? [], createExtensionContext(moduleRef, config)),
    inject: [TELESCOPE_OPTIONS, TELESCOPE_CONFIG, ModuleRef],
  },
  EntryEvents,
  TelescopeService,
  TelescopePruner,
  QueueMetricsService,
  TimeseriesService,
  TracesService,
  StatsService,
  AiUsageService,
  {
    // Factory (not a bare class) so the host's `pulse` config — notably the
    // `slowRouteMs` slow-route hotspot threshold — reaches PulseService's
    // @Optional() options param. A bare class provider leaves it undefined.
    provide: PulseService,
    useFactory: (options: TelescopeModuleOptions, storage: StorageProvider) =>
      new PulseService(storage, options.pulse),
    inject: [TELESCOPE_OPTIONS, TELESCOPE_STORAGE],
  },
  ServerStatsService,
  {
    // What telescope's tools on the Aviary dev-tools endpoint (`/mcp/aviary`) run.
    provide: TelescopeTools,
    useFactory: (storage: StorageProvider, service: TelescopeService, pulse: PulseService) =>
      new TelescopeTools(storage, service, pulse),
    inject: [TELESCOPE_STORAGE, TelescopeService, PulseService],
  },
  TelescopeDevToolsRegistration,
  {
    // Factory so the resolved profiling config + the TelescopeService record sink
    // reach the service. Constructed unconditionally (cheap); it NEVER builds a
    // profiler or loads `node:inspector` while `profiling.enabled` is false.
    provide: ProfilerService,
    useFactory: (config: ResolvedCoreConfig, service: TelescopeService) =>
      new ProfilerService(config.profiling, {
        record: (input) => service.record(input),
      }),
    inject: [TELESCOPE_CONFIG, TelescopeService],
  },
  TelescopeRequestMiddleware,
  TelescopeWatcherRegistrar,
  // Process-level crash capture. Constructed unconditionally (cheap); it
  // registers NO process listeners unless `exceptions.processCrashes.enabled`
  // is true, because attaching them changes the host's crash semantics.
  TelescopeCrashCapture,
  TelescopeOverloadGuard,
  QueueManagerRegistry,
  ScheduleManagerRegistry,
  // A control plane's ingest handler (HTTP route and broker consumer); idle elsewhere.
  TelescopeIngest,
  // The apps a control plane has seen, for the App picker.
  TelescopeKnownApps,
  // Checks, heartbeats and (control plane, or `fleet: true`) the fleet; idle when off.
  TelescopeFleet,
  // Tracing across apps (`propagation`); installs nothing when nothing is configured.
  TelescopeTracing,
  // Service discovery (`fetch('http://billing/…')`); installs nothing with nothing to resolve.
  TelescopeDiscovery,
];

/** Global, so every route handler runs inside it: left out when telescope is known to be off. */
const EXCEPTION_INTERCEPTOR: Provider = {
  provide: APP_INTERCEPTOR,
  useClass: TelescopeExceptionInterceptor,
};

/**
 * Everything a host controller needs to serve Telescope's routes itself
 * (`routes: false`, or extending the exported controller classes): each
 * controller's dependencies, plus the services hosts already used.
 */
const TELESCOPE_EXPORTS = [
  TelescopeService,
  TELESCOPE_STORAGE,
  TELESCOPE_EXTENSIONS,
  TELESCOPE_OPTIONS,
  TELESCOPE_CONFIG,
  EntryEvents,
  TelescopePruner,
  QueueMetricsService,
  TimeseriesService,
  TracesService,
  StatsService,
  AiUsageService,
  PulseService,
  ServerStatsService,
  ProfilerService,
  QueueManagerRegistry,
  ScheduleManagerRegistry,
  TelescopeIngest,
  TelescopeKnownApps,
  TelescopeFleet,
  TelescopeTracing,
  TelescopeDiscovery,
];

@Module({})
export class TelescopeModule implements NestModule {
  constructor(@Inject(TELESCOPE_OPTIONS) private readonly moduleOptions: TelescopeModuleOptions) {}

  configure(consumer: MiddlewareConsumer): void {
    // Hosts that call `setGlobalPrefix(...)` should set
    // `registerRequestMiddleware: false` and instead register the capture
    // globally in their bootstrap via `app.use(telescopeRequestCapture(app.get(TelescopeService)))`.
    // Reason: NestJS scopes module middleware (even a `{*splat}` catch-all) to
    // the global-prefix's route table, so only `/` ends up captured. A raw
    // `app.use` runs before all route handlers regardless of prefix.
    if (this.moduleOptions.registerRequestMiddleware === false) {
      return;
    }
    // Disabled telescope records nothing: no middleware, so requests cost what they do without it.
    if (this.moduleOptions.enabled === false) return;
    // NestJS 11 / path-to-regexp v8 route syntax: {*splat} is the optional catch-all (the '*' and '(.*)' forms throw). Requires @nestjs/common >= 11 for the middleware path matching.
    // No .exclude(): under a global prefix .exclude() doesn't work with the catch-all route — it
    // forces NestJS into route-by-route matching so only '/' is captured. Telescope's own routes
    // (the /telescope dashboard, API and assets) are skipped inside TelescopeRequestMiddleware instead.
    consumer
      .apply(TelescopeRequestMiddleware)
      .forRoutes({ path: '{*splat}', method: RequestMethod.ALL });
  }

  static forRoot(options: TelescopeModuleOptions = {}): DynamicModule {
    return TelescopeModule.build(
      options,
      { provide: TELESCOPE_OPTIONS, useValue: options },
      'TelescopeModule.forRoot()',
    );
  }

  static forRootAsync(config: {
    useFactory: (...args: unknown[]) => Promise<TelescopeModuleOptions> | TelescopeModuleOptions;
    inject?: (InjectionToken | OptionalFactoryDependency)[];
    imports?: DynamicModule['imports'];
    /**
     * Mount path for the dashboard + API. Must be passed statically here (not
     * via the async factory) because the controller route is bound at
     * module-build time. Defaults to `'telescope'`.
     */
    path?: string;
    /**
     * Class decorators applied to the console controllers the module mounts. Must be
     * passed HERE (not inside the async-resolved options) because they shape the
     * routes at module-build time, before any factory runs — the SAME constraint
     * as `path` above. See {@link TelescopeModuleOptions.decorators}.
     */
    decorators?: ClassDecorator[];
    /**
     * `false` mounts no controller (serve the routes from your own). Must be
     * passed HERE (not inside the async-resolved options): which controllers
     * exist is decided at module-build time — the SAME constraint as `path`
     * above. See {@link TelescopeModuleOptions.routes}.
     */
    routes?: boolean;
  }): DynamicModule {
    // `config` carries the build-time fields under the same names. The
    // resolved options get the static `path` (so capture and the UI agree with
    // the mount), and build-time fields the factory returned are logged.
    return TelescopeModule.build(
      config,
      {
        provide: TELESCOPE_OPTIONS,
        useFactory: async (...args: unknown[]) =>
          withStaticOptions(await config.useFactory(...args), config),
        inject: config.inject ?? [],
      },
      'TelescopeModule.forRootAsync()',
    );
  }

  /**
   * Shared by `forRoot` / `forRootAsync`. `staticOptions` carries only what is
   * read at module-build time (`path`, `decorators`, `routes`, `imports`, `enabled`); everything else reaches the providers through `optionsProvider`.
   */
  private static build(
    staticOptions: Pick<
      TelescopeModuleOptions,
      'path' | 'decorators' | 'routes' | 'imports' | 'enabled'
    >,
    optionsProvider: Provider,
    registration: string,
  ): DynamicModule {
    return {
      module: TelescopeModule,
      imports: [DiscoveryModule, ...(staticOptions.imports ?? [])],
      controllers: staticOptions.routes === false ? [] : TelescopeModule.controllers(staticOptions),
      providers: [
        optionsProvider,
        { provide: TELESCOPE_REGISTRATION, useValue: registration },
        { provide: TELESCOPE_ROUTES_MOUNTED, useValue: staticOptions.routes !== false },
        ...SHARED_PROVIDERS,
        // `forRootAsync` learns `enabled` too late to decide here; the interceptor checks it itself.
        ...(staticOptions.enabled === false ? [] : [EXCEPTION_INTERCEPTOR]),
      ],
      exports: TELESCOPE_EXPORTS,
    };
  }

  /** The controllers mounted when `routes` is not `false`, in mount order. */
  private static controllers(
    staticOptions: Pick<TelescopeModuleOptions, 'path' | 'decorators'>,
  ): Type[] {
    const path = normalizeTelescopePath(staticOptions.path);
    const decorators = staticOptions.decorators ?? [];
    // `authorize` is read once the options resolve (it may come from an async
    // factory), so the guards look it up from TELESCOPE_OPTIONS at init. They
    // run after the host's `decorators`, so its authentication sets the user first.
    // The module logs the "no `authorize`" warning itself, so the guards stay quiet.
    const consoleAccess = UseConsoleAuthorize({
      from: { token: TELESCOPE_OPTIONS, select: (o) => (o as TelescopeModuleOptions).authorize },
      warn: false,
    });
    return [
      // Public front-end error beacon: guests' browsers must reach it, so it
      // takes NO `decorators` (only the Can.Anyone mark). It 404s while
      // `clientErrors.enabled` is off. Mounts before the catch-all controller.
      dynamicController(ClientErrorController, `${path}/api/client-errors`),
      // Where tenant apps send their entries (a 404 unless `topology: 'control-plane'`). Public
      // like the beacon: the tenant's token is checked by `verifyTenant`, not by `authorize`.
      dynamicController(TelescopeIngestController, `${path}/api/ingest`),
      // Readiness / liveness probes (a 404 unless `health: { probes: true }`), public like the beacon.
      dynamicController(TelescopeProbesController, `${path}/api/probes`),
      // The control plane's app name → URL map, for tenants (a 404 elsewhere). Public like the
      // ingest route: the tenant's token is checked by `verifyTenant`.
      dynamicController(TelescopeDiscoveryController, `${path}/api/discovery`),
      dynamicController(TelescopeConsolesController, `${path}/api`, [...decorators, consoleAccess]),
      dynamicController(TelescopeController, `${path}/api`, [...decorators, consoleAccess]),
      dynamicController(StreamController, `${path}/api`, [...decorators, consoleAccess]),
    ];
  }
}
