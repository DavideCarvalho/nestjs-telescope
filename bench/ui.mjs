// What the console downloads for a page's first load: the entry script, its stylesheet and the
// page's chunks, following static imports. Bytes as sent before (raw) and as sent now (gzip).
//
//   pnpm build && node bench/ui.mjs [--base <built base checkout>]
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { gzipSync } from 'node:zlib';

const { values } = parseArgs({ options: { base: { type: 'string' } } });
const kb = (bytes) => `${(bytes / 1000).toFixed(0)} kB`;

function load(root, page) {
  const dir = join(root, 'packages/ui/dist/spa');
  const files = readdirSync(join(dir, 'assets'));
  const html = readFileSync(join(dir, 'index.html'), 'utf8');
  const wanted = new Set([...html.matchAll(/assets\/([\w.-]+\.(?:js|css))/g)].map((m) => m[1]));
  const chunk = files.find((file) => file.startsWith(`${page}-`) && file.endsWith('.js'));
  if (chunk !== undefined) wanted.add(chunk);
  for (const file of wanted) {
    if (!file.endsWith('.js')) continue;
    const source = readFileSync(join(dir, 'assets', file), 'utf8');
    for (const [, name] of source.matchAll(/(?:from|import)\s*["'`]\.\/([\w.-]+\.js)["'`]/g)) {
      wanted.add(name);
    }
  }
  const contents = [...wanted].map((file) => readFileSync(join(dir, 'assets', file)));
  return {
    raw: contents.reduce((sum, content) => sum + content.length, 0),
    gzip: contents.reduce((sum, content) => sum + gzipSync(content).length, 0),
  };
}

const here = join(import.meta.dirname, '..');
console.log('| page | base raw | branch raw | branch gzip |\n|---|---|---|---|');
for (const page of ['entries-page', 'entry-page', 'traces-page', 'OverviewPage']) {
  const base = values.base === undefined ? undefined : load(values.base, page);
  const branch = load(here, page);
  console.log(
    `| ${page} | ${base ? kb(base.raw) : '–'} | ${kb(branch.raw)} | ${kb(branch.gzip)} |`,
  );
}
