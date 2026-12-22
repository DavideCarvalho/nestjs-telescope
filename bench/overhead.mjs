// The overhead telescope adds to each request and to each captured query, against the same app
// without telescope: enabled, sampled (`sampling: { default: 0.1 }`) and disabled.
//
//   pnpm build
//   node bench/overhead.mjs [--base <built checkout of the base commit>] [--rounds 5] [--store noop]
//
// CPU µs (user + system, whole process) per request, requests injected in process into the real
// Express app, so no socket noise. Every mode runs in its own process; rounds alternate the order.
import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { parseArgs, promisify } from 'node:util';
import { cell, delta, median } from './lib/stats.mjs';

const { values } = parseArgs({
  options: {
    base: { type: 'string' },
    rounds: { type: 'string', default: '5' },
    store: { type: 'string', default: 'noop' },
  },
});
const exec = promisify(execFile);
const here = join(import.meta.dirname, '..');
const app = join(import.meta.dirname, 'lib/app.mjs');
const builds = values.base === undefined ? { branch: here } : { base: values.base, branch: here };
const modes = values.store === 'noop' ? ['enabled', 'sampled', 'disabled'] : ['enabled'];

const jobs = [{ key: 'none', root: here, mode: 'none' }];
for (const mode of modes) {
  for (const [build, root] of Object.entries(builds)) {
    jobs.push({ key: `${mode}:${build}`, root, mode });
  }
}
const samples = new Map(jobs.map((job) => [job.key, []]));
for (let round = 0; round < Number(values.rounds); round++) {
  for (const job of round % 2 === 0 ? jobs : [...jobs].reverse()) {
    const { stdout } = await exec('node', [app, job.root, job.mode, values.store]);
    const result = JSON.parse(stdout.trim().split('\n').at(-1));
    if (result.dropped > 0) throw new Error(`${job.key} dropped ${result.dropped} entries`);
    samples.get(job.key).push(result);
  }
}

const field = (key, name) => samples.get(key).map((sample) => sample[name]);
console.log(`store: ${values.store}, ${values.rounds} rounds, CPU µs, median [min–max]\n`);
console.log('| mode | build | request | overhead per request | query | overhead per query |');
console.log('|---|---|---|---|---|---|');
const plainNone = median(field('none', 'plain'));
const queryNone = median(field('none', 'perQuery'));
console.log(
  `| none | – | ${cell(field('none', 'plain'))} | – | ${cell(field('none', 'perQuery'))} | – |`,
);
for (const mode of modes) {
  const over = {};
  for (const build of Object.keys(builds)) {
    const key = `${mode}:${build}`;
    over[build] = {
      plain: median(field(key, 'plain')) - plainNone,
      query: median(field(key, 'perQuery')) - queryNone,
    };
    const change = (name) =>
      build === 'branch' && over.base ? ` (${delta(over.base[name], over.branch[name])})` : '';
    console.log(
      `| ${mode} | ${build} | ${cell(field(key, 'plain'))} | **${over[build].plain.toFixed(1)}**${change('plain')} | ${cell(field(key, 'perQuery'))} | **${over[build].query.toFixed(1)}**${change('query')} |`,
    );
  }
}
