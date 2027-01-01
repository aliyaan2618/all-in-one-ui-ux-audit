#!/usr/bin/env node
// Everything a script can do, in the right order, with one command. Each step can also be run alone.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { LOCAL, address } from './shared.mjs';

const VALUED = new Set(['--out', '--config', '--widths', '--max-links', '--storage-state', '--parallel', '--test-site', '--source', '--previous']);

export function steps(argv) {
  const urls = [], passed = [], hosts = [], sources = [];
  let out = join('audit-report', new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')), resume = false, config, previous;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { const u = address(a); if (!urls.includes(u)) urls.push(u); continue; }
    if (a === '--resume') { resume = true; continue; }
    const value = VALUED.has(a) ? argv[++i] : null;
    if (value === undefined) throw new Error(`${a} needs a value`);
    if (a === '--out') out = value;
    else if (a === '--test-site') hosts.push(value);
    else if (a === '--source') sources.push('--source', value);
    else if (a === '--previous') previous = value;
    else { if (a === '--config') config = value; passed.push(a, ...(value === null ? [] : [value])); }
  }
  if (!urls.length) throw new Error('give at least one URL');
  if (previous && !existsSync(join(previous, 'report.html'))) throw new Error(`${previous} holds no finished audit`);
  // Files of an older run would be taken for results of this one.
  if (!resume && existsSync(join(out, 'styles.json'))) throw new Error(`${out} already holds an audit. Use a new folder, or --resume to go on with a stopped one`);
  const captured = resume && existsSync(join(out, 'styles.json')) && !existsSync(join(out, 'parts'));
  const again = resume ? ['--resume'] : [], signedIn = passed.includes('--storage-state');
  const pressable = urls.filter((u) => { const host = new URL(u).hostname; return LOCAL.test(host) || hosts.includes(host); }), sites = hosts.flatMap((h) => ['--test-site', h]);
  return {
    out,
    list: [
      ...(captured ? [] : [['capture.mjs', ...urls, '--cross-browser', '--out', out, ...passed, ...again]]),
      ['analyze.mjs', out, ...(config ? ['--config', config] : [])],
      // These open the page without a sign-in, so they would measure the sign-in page instead.
      ...(signedIn ? [] : [['modes.mjs', ...urls, '--out', out, ...again], ['probe.mjs', ...urls, '--out', out, ...again]]),
      ...(pressable.length && !signedIn ? [['press.mjs', ...pressable, '--out', out, ...sites, ...again], ['interact.mjs', ...pressable, '--out', out, ...sites]] : []),
      ...(signedIn ? [] : [['quality.mjs', ...urls, '--out', out, ...sources]]),
      ['sheets.mjs', out],
      ...(previous ? [['previous.mjs', previous, out]] : []),
      ...(existsSync(join(out, 'report.json')) ? [] : [['report.mjs', out, '--start'], ['marks.mjs', out]]),
    ],
    skipped: urls.length - pressable.length,
  };
}

const here = fileURLToPath(new URL('.', import.meta.url));
const run = ([script, ...args]) => new Promise((ok) => {
  const started = Date.now(), child = spawn(process.execPath, [join(here, script), ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
  let said = '', trouble = '';
  child.stdout.on('data', (d) => { said += d; });
  child.stderr.on('data', (d) => { trouble = (trouble + d).slice(-2000); });
  child.on('close', (code) => {
    console.log(`\n== ${script}\n${said.trimEnd()}\n   ${Math.round((Date.now() - started) / 1000)}s${code ? `, exit code ${code}. Last messages:\n${trouble.trim().split('\n').slice(-4).join('\n')}` : ''}`);
    ok(code);
  });
});
// These two need one browser each and do not measure speed, so they can share the time.
const TOGETHER = ['modes.mjs', 'probe.mjs'];

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  let todo;
  try { todo = steps(process.argv.slice(2)); } catch (e) {
    console.error(`${e.message}\nusage: audit.mjs <url...> --out <report-dir> [--source <page-folder>]... [--previous <earlier-report-dir>] [--external-links] [--headers] [--test-site host] [--resume] [options of capture.mjs]`);
    process.exit(2);
  }
  const failed = [];
  const work = [];
  for (const step of todo.list) { if (step[0] === TOGETHER[1] && work.at(-1)?.[0][0] === TOGETHER[0]) work.at(-1).push(step); else work.push([step]); }
  for (const group of work) {
    const codes = await Promise.all(group.map(run));
    codes.forEach((code, i) => { if (code) failed.push(group[i][0]); });
    // Without a page to work on, everything after this would only look like a result.
    if (codes[0] && group[0][0] === 'analyze.mjs') process.exit(1);
  }
  if (todo.skipped) console.log(`\n${todo.skipped} page(s) are not on a test site: buttons, dialogs and forms were not tried there.`);
  if (failed.length) console.log(`\nLook at: ${failed.join(', ')}. What they could not measure stays open in the checklist. Run them again with --resume.`);
}
