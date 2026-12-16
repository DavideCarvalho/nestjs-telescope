// packages/core/src/discovery/index.ts

export { attachDiscoveryToAxios, rewriteAxiosConfig } from './axios.js';
export {
  DiscoveryClient,
  type DiscoveryClientOptions,
  discoveryUrl,
  readSnapshot,
  writeSnapshot,
} from './client.js';
export {
  type DiscoveryOptions,
  defaultSnapshotPath,
  normalizeAppUrl,
  type ResolvedDiscovery,
  resolveDiscovery,
} from './config.js';
export {
  DISCOVERY_SLOT,
  type DiscoveredApp,
  type DiscoveryContract,
  type DiscoveryMap,
  publishDirectory,
  type Resolution,
  ServiceDirectory,
} from './directory.js';
export { TelescopeDiscoveryController } from './discovery.controller.js';
export { TelescopeDiscovery } from './discovery.service.js';
export {
  DiscoveryError,
  type InstalledRewrite,
  installFetchRewrite,
  installNodeHttpRewrite,
  isAppHost,
  type RewriteOptions,
  rewriteTarget,
} from './rewrite.js';
export {
  buildDiscoveryMap,
  DiscoveryPublisher,
  type DiscoveryScope,
  discoveryScopeOf,
  TELESCOPE_DISCOVERY_CAPABILITY,
} from './server.js';
