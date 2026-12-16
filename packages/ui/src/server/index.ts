// The console access contract, re-exported from core so the UI's `authorize`
// can be written from this entry point.
export {
  anyAuthorize,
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
export { TelescopeConsoleRegistration } from './console-registration.js';
// The console shell's sidebar footer: who is signed in, and how to sign out.
export * from './console-shell.js';
export {
  TELESCOPE_DASHBOARD_CONFIG_ID,
  TelescopeUiController,
} from './telescope-ui.controller.js';
export { TelescopeUiModule } from './telescope-ui.module.js';
export { TELESCOPE_UI_OPTIONS, type TelescopeUiModuleOptions } from './telescope-ui.options.js';
