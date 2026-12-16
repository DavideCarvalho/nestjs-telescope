// packages/bullmq/src/index.ts

export { BullMqQueueManager } from './bull-mq-queue-manager.js';
export type { BullMqJobWatcherOptions } from './bullmq-job.watcher.js';
export { BullMqJobWatcher } from './bullmq-job.watcher.js';
export type { JobLike, JobStatus } from './job-content.js';
export { buildJobContent } from './job-content.js';
export type { QueueLike } from './queue-discovery.js';
export { discoverQueues, isQueueLike } from './queue-discovery.js';
