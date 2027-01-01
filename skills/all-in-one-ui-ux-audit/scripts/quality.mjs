#!/usr/bin/env node
// Lighthouse (speed, best practices, SEO) and the design detector of the impeccable skill, merged into one short list.
// Accessibility is left to axe in capture.mjs, and audits that repeat one of our own rules are dropped.
import { execFile } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { homedir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { address, visit } from './shared.mjs';

const OURS = new Set(['document-title', 'meta-description', 'canonical', 'link-text', 'is-crawlable', 'errors-in-console', 'image-aspect-ratio', 'robots-txt', 'image-size-responsive', 'image-alt', 'crawlable-anchors',
  'largest-contentful-paint', 'cumulative-layout-shift', 'speed-index', 'first-contentful-paint', 'total-blocking-time', 'interactive', 'max-potential-fid', 'network-tree-insight']);

const freePort = () => new Promise((ok) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });

export function shorten(lhr) {
  const weights = new Map(Object.values(lhr.categories).flatMap((c) => c.auditRefs.map((r) => [r.id, c.id])));
  return {
    scores: Object.fromEntries(Object.values(lhr.categories).map((c) => [c.id, c.score === null ? null : Math.round(c.score * 100)])),
    lcp: Math.round(lhr.audits['largest-contentful-paint']?.numericValue ?? 0), cls: Math.round((lhr.audits['cumulative-layout-shift']?.numericValue ?? 0) * 1000) / 1000, tbt: Math.round(lhr.audits['total-blocking-time']?.numericValue ?? 0),
    audits: Object.values(lhr.audits).filter((a) => a.score !== null && a.score < 0.9 && weights.has(a.id) && !OURS.has(a.id) && !['manual', 'notApplicable', 'error'].includes(a.scoreDisplayMode))
      .map((a) => ({ id: a.id, area: weights.get(a.id), title: a.title.replace(/`/g, ''), value: a.displayValue ?? '', where: (a.details?.items ?? []).map((i) => i.url ?? i.source?.url ?? i.node?.selector).filter((u) => typeof u === 'string').slice(0, 2).map((u) => u.replace(/^https?:\/\/[^/]+/, '').slice(0, 80)) })),
  };
}

async function lighthousePass(urls) {
  const { chromium } = await import('playwright'), { default: lighthouse } = await import('lighthouse'), { default: desktop } = await import('lighthouse/core/config/desktop-config.js');
  const port = await freePort(), browser = await chromium.launch({ args: [`--remote-debugging-port=${port}`] }), rows = [], errors = [];
  try {
    for (const url of urls) {
      try {
      const page = await browser.newPage();
      await visit(page, url);
      const dev = await page.evaluate(() => !!document.querySelector('script[src*="/@vite/client"], script[src*="webpack-hmr"], nextjs-portal, script[src*="hmr-client"]'));
      await page.close();
      for (const form of ['mobile', 'desktop']) {
        const result = await lighthouse(url, { port, logLevel: 'silent', onlyCategories: ['performance', 'best-practices', 'seo'] }, form === 'desktop' ? desktop : undefined);
        if (result.lhr.runtimeError) throw new Error(result.lhr.runtimeError.message);
        rows.push({ url, form, dev, ...shorten(result.lhr) });
        console.error(`ok ${form} ${url}`);
      }
      } catch (e) { errors.push(`${new URL(url).pathname}: ${e.message.split('\n')[0].slice(0, 100)}`); }
    }
  } finally { await browser.close(); }
  return { rows, ...(errors.length ? { error: errors.join('; ') } : {}) };
}

// The skill installs next to this one as a plugin, or in one of the usual skill folders.
export function findDetector() {
  const file = process.platform === 'win32' ? 'impeccable.cmd' : 'impeccable', here = dirname(fileURLToPath(import.meta.url)), folders = [process.env.IMPECCABLE_BIN && dirname(process.env.IMPECCABLE_BIN)];
  // <marketplace>/<this plugin>/<version>/skills/<this skill>/scripts, and <marketplace>/impeccable/<version>/impeccable/scripts
  const market = resolve(here, '../../../../../impeccable');
  if (existsSync(market)) for (const v of readdirSync(market).toSorted().reverse()) folders.push(join(market, v, 'impeccable/scripts'), join(market, v, 'skills/impeccable/scripts'));
  for (const root of [resolve(here, '../..'), join(homedir(), '.claude/skills'), join(homedir(), '.agents/skills'), resolve('.claude/skills')]) folders.push(join(root, 'impeccable/scripts'));
  return folders.filter(Boolean).map((f) => join(f, file)).find((f) => existsSync(f)) ?? null;
}

const run = (file, args) => new Promise((ok) => {
  const windows = process.platform === 'win32', quote = (a) => (windows ? `"${a}"` : a);
  execFile(quote(file), args.map(quote), { shell: windows, maxBuffer: 64e6, timeout: 120000 }, (error, stdout) => ok({ stdout, error }));
});

export function group(hits, root) {
  const rules = new Map();
  for (const h of hits) {
    const g = rules.get(h.antipattern) ?? { rule: h.antipattern, name: h.name, severity: h.severity, count: 0, places: [] };
    g.count++;
    const place = `${h.file && !/^https?:/.test(h.file) ? relative(root, h.file).replace(/\\/g, '/') : ''}${h.line ? `:${h.line}` : ''} ${h.snippet ?? ''}`.trim().slice(0, 120);
    if (g.places.length < 3 && place) g.places.push(place);
    rules.set(h.antipattern, g);
  }
  return [...rules.values()].sort((a, b) => b.count - a.count);
}

const SOURCE = /\.(tsx?|jsx?|vue|svelte|astro|html?|css|s[ac]ss|less|php|erb|hbs|twig|liquid)$/i;
const countFiles = (folder) => { try { return readdirSync(folder, { recursive: true }).filter((f) => SOURCE.test(f) && !/node_modules|\.next|dist[\\/]/.test(f)).length; } catch { return SOURCE.test(folder) ? 1 : 0; } };

async function detect(urls, sources) {
  const tool = findDetector();
  if (!tool) return { error: 'The impeccable skill is not installed.' };
  const targets = sources.length ? sources.map((s) => resolve(s)) : urls;
  const { stdout, error } = await run(tool, ['detect', '--json', ...targets]);
  try { return { source: sources.length > 0, files: sources.reduce((n, s) => n + countFiles(resolve(s)), 0), hits: group(JSON.parse(stdout), sources.length ? dirname(resolve(sources[0])) : resolve('.')) }; } catch { return { error: `The detector did not answer: ${(error?.message ?? 'no output').split('\n')[0].slice(0, 100)}` }; }
}

export async function quality(urls, out, sources = []) {
  for (const s of sources) if (!existsSync(s)) throw new Error(`there is no folder ${s}`);
  const at = new Date().toISOString();
  // One after another: a second program would slow the page and bend the speed figures.
  const lighthouse = await lighthousePass([...new Set(urls.map(address))]).catch((e) => ({ error: e.message.split('\n')[0] })), detector = await detect(urls, sources);
  const result = { at, lighthouse, detector };
  writeFileSync(join(out, 'quality.json'), JSON.stringify(result, null, 1));
  return result;
}

// The merged list the agent reads. A problem on several pages or screen sizes is one line.
export function toLines({ lighthouse, detector }) {
  const lines = [], seen = new Map();
  if (lighthouse.error) lines.push(`Lighthouse did not finish: ${lighthouse.error}`);
  for (const r of lighthouse.rows ?? []) {
    lines.push(`${new URL(r.url).pathname} on ${r.form}: speed ${r.scores.performance}, best practices ${r.scores['best-practices']}, SEO ${r.scores.seo}. LCP ${(r.lcp / 1000).toFixed(1)}s, CLS ${r.cls}, blocking time ${r.tbt}ms${r.dev ? '. This is a development server, so speed does not count' : ''}`);
    for (const a of r.audits) { const s = seen.get(a.id) ?? { ...a, on: [] }; s.on.push(`${new URL(r.url).pathname} ${r.form}`); seen.set(a.id, s); }
  }
  for (const a of seen.values()) lines.push(`${a.area}: ${a.title}${a.value ? ` (${a.value})` : ''}${a.where.length ? `, e.g. ${a.where.join(', ')}` : ''} [${a.on.length > 2 ? `${a.on.length} runs` : a.on.join(', ')}]`);
  if (detector.error) lines.push(`Design detector: ${detector.error}`);
  else { lines.push(`Design detector read ${detector.source ? `${detector.files} source files` : 'the page, not its source'}: ${detector.hits.length ? '' : 'nothing found'}`); for (const h of detector.hits) lines.push(`${h.rule}: ${h.name}, ${h.count} place(s), e.g. ${h.places.join(' | ')}`); }
  return lines;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const urls = [], sources = [], argv = process.argv.slice(2);
  let out = 'audit-report', bad = false;
  for (let i = 0; i < argv.length; i++) { if (argv[i] === '--out') out = argv[++i]; else if (argv[i] === '--source') sources.push(argv[++i]); else if (/^https?:/.test(argv[i])) urls.push(argv[i]); else bad = true; }
  if (bad || !urls.length || !out || sources.includes(undefined)) { console.error('usage: quality.mjs <url...> [--out dir] [--source <page-folder>]...'); process.exit(2); }
  const result = await quality(urls, out, sources);
  console.log(toLines(result).join('\n'));
  process.exit(result.lighthouse.error ? 1 : 0);
}
