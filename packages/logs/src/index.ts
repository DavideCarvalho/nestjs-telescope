// packages/logs/src/index.ts

export type { LogSinkInput } from './log-sink.js';
export { emitTelescopeLog, setTelescopeLogSink } from './log-sink.js';
export type { LogsWatcherOptions } from './logs.watcher.js';
export { LogsWatcher } from './logs.watcher.js';
export { TelescopeConsoleLogger } from './telescope-console.logger.js';
