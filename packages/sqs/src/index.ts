// packages/sqs/src/index.ts

export type { SqsClientLike } from './aws-sqs-ops.js';
export { createAwsSqsOps } from './aws-sqs-ops.js';
export type {
  SqsApproximateCounts,
  SqsDlqMessage,
  SqsOps,
  SqsQueueConfig,
} from './sqs-client.js';
export type { SqsQueueManagerOptions } from './sqs-queue-manager.js';
export { SqsQueueManager } from './sqs-queue-manager.js';
