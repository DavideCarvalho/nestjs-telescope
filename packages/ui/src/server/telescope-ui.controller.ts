import { existsSync, readFileSync } from 'node:fs';
import { basename, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import {
  ConsolePage,
  consoleSwitcherConfig,
  normalizeTelescopePath,
  readAviaryConsoles,
  TELESCOPE_CONSOLE_ID,
} from '@dudousxd/nestjs-telescope';
import {
  Controller,
  Get,
  Header,
  Inject,
  NotFoundException,
  Param,
  Req,
  Res,
  StreamableFile,
} from '@nestjs/common';
import { resolveConsoleSignOut, resolveConsoleViewer } from './console-shell.js';
import { TELESCOPE_UI_OPTIONS, type TelescopeUiModuleOptions } from './telescope-ui.options.js';

/** dist/server/telescope-ui.controller.js -> ../spa */
function defaultAssetsDir(): string {
  return fileURLToPath(new URL('../spa', import.meta.url));
}

const CONTENT_TYPES: Record<string, string> = {
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
};

/** Assets worth compressing (fonts already are). */
const COMPRESSIBLE = new Set(['.js', '.css', '.svg', '.json', '.map']);

interface HeaderResponse {
  header(name: string, value: string): unknown;
  getHeader?(name: string): unknown;
}

/** Adds `Accept-Encoding` to `Vary`, keeping what the host's middleware (CORS) put there. */
function varyOnEncoding(response: HeaderResponse): void {
  const current = response.getHeader?.('Vary');
  const values = (Array.isArray(current) ? current : [current])
    .filter((value) => typeof value === 'string' && value !== '')
    .join(', ');
  if (values === '*' || /\baccept-encoding\b/i.test(values)) return;
  response.header('Vary', values === '' ? 'Accept-Encoding' : `${values}, Accept-Encoding`);
}

/** Express and Fastify responses both set a header with `header(name, value)`. */
function canSetHeader(response: unknown): response is HeaderResponse {
  return typeof (response as { header?: unknown } | undefined)?.header === 'function';
}

function acceptsGzip(request: unknown): boolean {
  const accepted = (request as { headers?: Record<string, unknown> } | undefined)?.headers?.[
    'accept-encoding'
  ];
  return (
    typeof accepted === 'string' && /\bgzip\b(?!\s*;\s*q=0(?:\.0*)?\s*(?:,|$))/i.test(accepted)
  );
}

/**
 * The SPA is built once with a fixed Vite `base` of `/telescope/`, so every
 * asset URL in the built index.html is hardcoded to that placeholder. When the
 * dashboard is mounted under a custom path we rewrite those occurrences at serve
 * time instead of rebuilding the bundle per-path. When the path is the default
 * `'telescope'` the source and target strings are identical, so this is a no-op.
 */
function rewriteAssetBase(html: string, path: string, config: string): string {
  const injectedBase = `<script>window.__TELESCOPE_BASE__ = ${JSON.stringify(`/${path}`)};</script>${config}`;
  const rebased = html.split('/telescope/').join(`/${path}/`);
  // Expose the runtime base before the bundle so the client can derive API URLs.
  if (rebased.includes('</head>')) {
    return rebased.replace('</head>', `${injectedBase}</head>`);
  }
  return `${injectedBase}${rebased}`;
}

/** The id of the page's JSON config block. */
export const TELESCOPE_DASHBOARD_CONFIG_ID = 'telescope-dashboard-config';

/**
 * The page's JSON config block (`telescope-dashboard-config`, CSP-safe: data, not script). It
 * carries `switcher` only when another Aviary console is registered; `search` (⌘K, answering per
 * console too) whenever this console is in the registry; `viewer` and `signOut` for the sidebar
 * footer when they resolve (see `TelescopeUiModuleOptions.viewer` / `signOut`).
 */
async function configBlock(
  path: string,
  request: unknown,
  options: Pick<TelescopeUiModuleOptions, 'viewer' | 'signOut'>,
): Promise<string> {
  const api = `/${path}/api`;
  const switcher = consoleSwitcherConfig(TELESCOPE_CONSOLE_ID, `${api}/consoles`);
  const registry = readAviaryConsoles();
  const registered = registry?.entries.some((entry) => entry.id === TELESCOPE_CONSOLE_ID);
  const viewer = await resolveConsoleViewer(request, options.viewer);
  const signOut = resolveConsoleSignOut(request, options.signOut, registry);
  const json = JSON.stringify({
    base: `/${path}`,
    ...(switcher !== undefined ? { switcher } : {}),
    ...(registered
      ? { search: { endpoint: `${api}/consoles/search`, self: TELESCOPE_CONSOLE_ID } }
      : {}),
    ...(viewer ? { viewer } : {}),
    ...(signOut ? { signOut } : {}),
  }).replaceAll('<', '\\u003c');
  return `<script type="application/json" id="${TELESCOPE_DASHBOARD_CONFIG_ID}">${json}</script>`;
}

// A denied browser navigation gets a page (or a redirect), not JSON.
@ConsolePage()
@Controller()
export class TelescopeUiController {
  private readonly assetsDir: string;
  private readonly path: string;
  /** Gzipped text assets, by file name (a name is a content hash). */
  private readonly gzipped = new Map<string, Buffer>();

  constructor(@Inject(TELESCOPE_UI_OPTIONS) private readonly options: TelescopeUiModuleOptions) {
    this.assetsDir = options.assetsDir ?? defaultAssetsDir();
    this.path = normalizeTelescopePath(options.path);
  }

  // index.html references hash-named asset bundles. It MUST NOT be cached, or a
  // browser keeps loading a stale bundle across deploys (the classic "one widget
  // stuck loading / old labels after an upgrade"). The hashed assets below are
  // immutable and cached forever instead.
  @Get()
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Cache-Control', 'no-store, must-revalidate')
  async index(@Req() request?: unknown): Promise<string> {
    const indexPath = join(this.assetsDir, 'index.html');
    if (!existsSync(indexPath)) {
      throw new NotFoundException('Telescope UI is not built. Run the package build.');
    }
    const config = await configBlock(this.path, request, this.options);
    return rewriteAssetBase(readFileSync(indexPath, 'utf8'), this.path, config);
  }

  // Asset filenames are content-hashed by the build, so they're safe to cache
  // forever — a new bundle gets a new filename referenced by the (uncached) index.
  @Get('assets/:file')
  @Header('Cache-Control', 'public, max-age=31536000, immutable')
  asset(
    @Param('file') file: string,
    @Req() request?: unknown,
    @Res({ passthrough: true }) response?: unknown,
  ): StreamableFile {
    // Trust assumption: assetsDir holds build-produced files (not user-writable).
    // The basename + resolved-prefix checks below still prevent escaping assets/.
    // basename strips any path components, defeating traversal (../, nested, encoded).
    const safe = basename(file);
    if (safe !== file) throw new NotFoundException();
    const root = resolve(this.assetsDir, 'assets');
    const assetPath = resolve(root, safe);
    if (!assetPath.startsWith(root + sep) || !existsSync(assetPath)) {
      throw new NotFoundException();
    }
    const type = CONTENT_TYPES[extname(safe)] ?? 'application/octet-stream';
    if (COMPRESSIBLE.has(extname(safe)) && canSetHeader(response)) {
      varyOnEncoding(response);
      if (acceptsGzip(request)) {
        response.header('Content-Encoding', 'gzip');
        let body = this.gzipped.get(safe);
        if (body === undefined) {
          body = gzipSync(readFileSync(assetPath));
          this.gzipped.set(safe, body);
        }
        return new StreamableFile(body, { type });
      }
    }
    return new StreamableFile(readFileSync(assetPath), { type });
  }
}
