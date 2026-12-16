// packages/core/src/tracing/index.ts

export { attachTracingToAxios, injectIntoAxiosConfig } from './axios.js';
export {
  isPropagationTarget,
  type PropagationOptions,
  type ResolvedPropagation,
  resolvePropagation,
} from './config.js';
export { injectIntoClientRequest, injectIntoUndiciRequest } from './outbound.js';
export {
  currentSpanLinks,
  currentTraceId,
  outgoingTraceHeaders,
  TELESCOPE_TRACING_KEY,
  type TelescopeTracingSlot,
  type TraceCarrier,
} from './runtime.js';
export { currentTraceScope, newTraceScope, runInTraceScope, type TraceScope } from './scope.js';
export {
  formatTraceparent,
  isTraceId,
  parseTraceparent,
  parseTracestate,
  type TraceParent,
} from './traceparent.js';
export { TelescopeTracing } from './tracing.service.js';
