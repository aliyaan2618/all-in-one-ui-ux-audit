#!/usr/bin/env node
// Everything a script can do, in the right order, with one command. Each step can also be run alone.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs, plan } from './capture.mjs';
import { LOCAL, address, power } from './shared.mjs';

const VALUED = new Set(['--out', '--config', '--widths', '--max-links', '--storage-state', '--parallel', '--test-site', '--source', '--previous', '--part', '--page-types']);
// look: what the first pictures need. rest: everything after it. measure: all but the report, for one part of a large site. finish: the report.
const PARTS = {
  look: ['capture.mjs', 'analyze.mjs', 'sheets.mjs', 'look'], rest: ['modes.mjs', 'probe.mjs', 'press.mjs', 'interact.mjs', 'quality.mjs', 'sheets.mjs', 'previous.mjs', 'report.mjs', 'marks.mjs'],
  measure: ['capture.mjs', 'analyze.mjs', 'modes.mjs', 'probe.mjs', 'press.mjs', 'interact.mjs', 'quality.mjs'], finish: ['analyze.mjs', 'sheets.mjs', 'previous.mjs', 'report.mjs', 'marks.mjs'],
};

export function steps(argv) {
  const urls = [], passed = [], hosts = [], sources = [];
  let out = join('audit-report', new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')), resume = false, config, previous, part, approved = false, n = power(), types;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { const u = address(a); if (!urls.includes(u)) urls.push(u); continue; }
    if (a === '--resume') { resume = true; continue; }
    if (a === '--approved') { approved = true; continue; }
    const value = VALUED.has(a) ? argv[++i] : null;
    if (value === undefined) throw new Error(`${a} needs a value`);
    if (a === '--out') out = value;
    else if (a === '--test-site') hosts.push(value);
    else if (a === '--source') sources.push('--source', value);
    else if (a === '--previous') previous = value;
    else if (a === '--part') { part = value; if (!PARTS[part]) throw new Error(`--part is one of ${Object.keys(PARTS).join(', ')}`); }
    else if (a === '--page-types') types = value;
    else if (a === '--parallel') { n = Number(value); if (!(n >= 1 && n <= 4)) throw new Error('--parallel takes 1 to 4'); }
    else { if (a === '--config') config = value; passed.push(a, ...(value === null ? [] : [value])); }
  }
  if (!urls.length) throw new Error('give at least one URL');
  if (previous && !existsSync(join(previous, 'report.html'))) throw new Error(`${previous} holds no finished audit`);
  // Files of an older run would be taken for results of this one.
  const later = ['rest', 'finish'].includes(part);
  if (later && !existsSync(join(out, 'styles.json'))) throw new Error(`${out} holds no pages yet. Run the first part before this one`);
  if (!later && !resume && existsSync(join(out, 'styles.json'))) throw new Error(`${out} already holds an audit. Use a new folder, or --resume to go on with a stopped one`);
  const captured = resume && existsSync(join(out, 'styles.json')) && !existsSync(join(out, 'parts'));
  const again = resume ? ['--resume'] : [], signedIn = passed.includes('--storage-state');
  const pressable = urls.filter((u) => { const host = new URL(u).hostname; return LOCAL.test(host) || hosts.includes(host); }), sites = hosts.flatMap((h) => ['--test-site', h]);
  const press = ['--parallel', String(Math.min(n, n >= 4 ? 2 : n))], wanted = (name) => !part || PARTS[part].includes(name);
  const list = [
    ...(captured ? [] : [['capture.mjs', ...urls, '--cross-browser', '--out', out, '--parallel', String(n), ...passed, ...again]]),
    ['analyze.mjs', out, ...(config ? ['--config', config] : [])],
    // These open the page without a sign-in, so they would measure the sign-in page instead.
    ...(signedIn ? [] : [['modes.mjs', ...urls, '--out', out, ...again], ['probe.mjs', ...urls, '--out', out, '--parallel', String(n), ...again]]),
    ...(pressable.length && !signedIn ? [['press.mjs', ...pressable, '--out', out, ...press, ...sites, ...again], ['interact.mjs', ...pressable, '--out', out, ...press, ...sites]] : []),
    ...(signedIn ? [] : [['quality.mjs', ...urls, '--out', out, ...sources]]),
    ['sheets.mjs', out, ...(part === 'rest' ? ['--add'] : [])],
    ...(previous ? [['previous.mjs', previous, out]] : []),
    ...(existsSync(join(out, 'report.json')) ? [] : [['report.mjs', out, '--start'], ['marks.mjs', out]]),
  ].filter(([name]) => wanted(name));
  if (part === 'look') list.push(['report.mjs', out, '--look']);
  return { out, n, list, approved, urls, signedIn, types, skipped: urls.length - pressable.length };
}

// How many browsers a step opens. Speed is measured alone, and everything that reads files waits for what writes them.
const COST = { 'modes.mjs': 1, 'probe.mjs': 1, 'press.mjs': 2, 'interact.mjs': 2 };
// Steps in groups that fit on this computer together.
export function groups(list, n) {
  const out = [];
  let room = 0;
  for (const step of list) {
    const cost = Math.min(COST[step[0]] ?? Infinity, n);
    if (COST[step[0]] && cost <= room) { out.at(-1).push(step); room -= cost; } else { out.push([step]); room = COST[step[0]] ? n - cost : 0; }
  }
  return out;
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
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  let todo;
  try { todo = steps(process.argv.slice(2)); } catch (e) {
    console.error(`${e.message}\nusage: audit.mjs <url...> --out <report-dir> --approved [--part look|rest|measure|finish] [--parallel 1-4] [--source <page-folder>]... [--previous <earlier-report-dir>] [--external-links] [--headers] [--test-site host] [--resume] [options of capture.mjs]`);
    process.exit(2);
  }
  // Nobody's computer and tokens are used without a yes.
  if (!todo.approved) {
    const opts = { ...parseArgs([...todo.urls, '--cross-browser', '--parallel', String(todo.n), ...(todo.types ? ['--page-types', todo.types] : [])]), storageState: todo.signedIn };
    console.log(`NOT STARTED. Show this to the user, and ask whether to start:\n\n${plan(opts)}\n\nAfter a yes, run the same command again with --approved.`);
    process.exit(3);
  }
  const failed = [];
  const work = groups(todo.list, todo.n);
  for (const group of work) {
    const codes = await Promise.all(group.map(run));
    codes.forEach((code, i) => { if (code) failed.push(group[i][0]); });
    // Without a page to work on, everything after this would only look like a result.
    if (codes[0] && group[0][0] === 'analyze.mjs') process.exit(1);
  }
  if (todo.skipped) console.log(`\n${todo.skipped} page(s) are not on a test site: buttons, dialogs and forms were not tried there.`);
  if (failed.length) console.log(`\nLook at: ${failed.join(', ')}. What they could not measure stays open in the checklist. Run them again with --resume.`);
}
