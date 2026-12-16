// packages/otel/src/index.ts

// The console access contract, re-exported from core so `/metrics`'s
// `authorize` can be written from this entry point.
export {
  authorizeByToken,
  ConsoleAccessDenied,
  type ConsoleAuthorize,
  ConsoleAuthorizeFilter,
  ConsoleAuthorizeGuard,
  type ConsoleAuthorizeResult,
  type ConsoleAuthorizer,
  type ConsoleAuthorizerClass,
  type ConsoleDecide,
  type ConsoleDecision,
  ConsolePage,
  type ConsolePolicyCheck,
  normalizeConsoleResult,
  resolveConsoleAuthorize,
  UseConsoleAuthorize,
  type UseConsoleAuthorizeOptions,
} from '@dudousxd/nestjs-telescope';
export {
  TelescopeAiMetricsExporter,
  type TelescopeAiMetricsExporterOptions,
} from './ai-metrics-exporter.js';
export { entryToSpan, type SpanShape } from './entry-to-span.js';
export { type MetricSample, MetricStore, mapInput } from './instrument-map.js';
export { TELESCOPE_OTEL_EXPORTER, TelescopeOtelMetricsController } from './metrics.controller.js';
export * from './otel-trace-context-provider.js';
export {
  type ReadableSpanLike,
  type StartedSpanLike,
  type TelescopeSpanProcessor,
  type TelescopeSpanProcessorOptions,
  telescopeSpanProcessor,
} from './span-processor.js';
export {
  TelescopeOtelExporter,
  type TelescopeOtelExporterOptions,
} from './telescope-otel-exporter.js';
export {
  TelescopeOtelMetricsModule,
  type TelescopeOtelMetricsModuleOptions,
} from './telescope-otel-metrics.module.js';
