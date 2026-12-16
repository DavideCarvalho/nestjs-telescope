// packages/core/src/federation/index.ts
export * from './config.js';
export {
  decodeMergedCursor,
  encodeMergedCursor,
  FederatedStorage,
  isFederatedStorage,
  mergeAggregates,
  mergeRollups,
} from './federated-storage.js';
export {
  activeFederationScope,
  type FederationMember,
  type FederationScope,
  federationScopeOf,
  withFederationScope,
} from './scope.js';
