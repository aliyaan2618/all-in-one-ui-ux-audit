import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, existsSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { capture, estimate, parseArgs, plan, widthsFor } from '../skills/all-in-one-ui-ux-audit/scripts/capture.mjs';
import { plan as sheetPlan } from '../skills/all-in-one-ui-ux-audit/scripts/sheets.mjs';
import { compareImages } from '../skills/all-in-one-ui-ux-audit/scripts/compare.mjs';
import { analyze, markSolved, toMarkdown, contrast, family, passingColor, parseColor } from '../skills/all-in-one-ui-ux-audit/scripts/analyze.mjs';

async function audit(site, flags = []) {
  const root = new URL(`./fixtures/${site}/`, import.meta.url);
  const server = createServer((req, res) => {
    const file = new URL('.' + (req.url === '/' ? '/index.html' : req.url), root);
    if (!existsSync(file)) return res.writeHead(404, { 'content-type': 'text/html' }).end(site === 'clean-site' ? '<a href="/">Home</a>' : 'not found');
    res.writeHead(200, { 'content-type': 'text/html' }).end(readFileSync(file));
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const out = mkdtempSync(join(tmpdir(), 'audit-'));
  try {
    const data = await capture(parseArgs([`http://127.0.0.1:${server.address().port}/`, '--widths', '375,1280', '--out', out, ...flags]));
    assert.deepEqual(data.failures, []);
    return analyze(data).findings;
  } finally {
    server.close();
    rmSync(out, { recursive: true, force: true });
  }
}

test('finds every planted defect', async () => {
  const found = await audit('broken-site'), rules = new Set(found.map((f) => f.rule)), says = (rule, text) => assert.ok(found.some((f) => f.rule === rule && JSON.stringify(f).includes(text)), `${rule} should name ${text}`);
  says('tiny-text', '7px');
  says('paste-blocked', '#code');
  says('field-without-label', 'only for screen readers');
  says('broken-anchor', 'lead nowhere');
  says('axe-color-contrast', '#faint');
  for (const rule of ['vertical-text', 'distorted-image', 'blank-without-rel', 'cls-high', 'h1-count']) assert.ok(rules.has(rule), rule);
  const expected = [
    'overflow-x', 'clipped-text', 'target-size', 'tiny-text', 'broken-image', 'no-viewport-meta', 'no-title',
    'no-lang', 'duplicate-id', 'placeholder-text', 'broken-anchor', 'broken-link', 'heading-skip',
    'console-error', 'failed-request', 'axe-color-contrast', 'axe-image-alt', 'no-focus-style',
    'no-hover-style', 'too-many-fonts',
    'noindex', 'no-meta-description', 'no-canonical', 'no-social-tags', 'invalid-json-ld', 'no-robots-txt', 'no-sitemap', 'bare-404',
    'paste-blocked', 'field-without-label', 'wrong-input-type', 'no-autocomplete', 'vague-link-text',
    'html-invalid', 'motion-not-reduced', 'dark-contrast', 'cookies-before-consent', 'text-zoom-overflow',
  ];
  assert.deepEqual(expected.filter((r) => !rules.has(r)), []);
});

test('reports nothing on a clean page in Firefox and WebKit', async () => {
  assert.deepEqual((await audit('clean-site', ['--cross-browser'])).map((f) => `${f.browsers} ${f.rule}: ${f.evidence}`), []);
});

test('reports nothing on a clean page', async () => {
  assert.deepEqual((await audit('clean-site')).map((f) => `${f.rule}: ${f.evidence}`), []);
});

test('suggests a color that passes contrast', () => {
  const white = parseColor('#fff');
  const better = passingColor(parseColor('#999'), white, 4.5);
  assert.ok(contrast(parseColor(better), white) >= 4.5);
});

test('rejects bad arguments', () => {
  assert.throws(() => parseArgs([]), /at least one URL/);
  assert.throws(() => parseArgs(['http://x', '--nope']), /unknown option/);
});

test('normalizes generated font names', () => {
  assert.equal(family('__Inter_4d2437, sans-serif'), 'Inter');
  assert.equal(family('__Poppins_Fallback_e66099'), 'Poppins');
});

test('judges metadata across pages and site files', () => {
  const page = (path, canonicals) => ({
    url: `https://example.com/${path}`, width: 1280, title: 'Same', lang: 'en', viewportMeta: 'width=device-width',
    elements: [], overflowing: [], clipped: [], vertical: [], targets: [], images: [], links: [], headings: [{ level: 1 }],
    duplicateIds: [], missingAnchors: [], placeholderText: [], consoleErrors: [], failedRequests: [], horizontalOverflow: 0,
    seo: { description: 'Same text', robots: '', canonicals, ogTitle: 'a', ogImage: 'b', twitterCard: 'c', icon: false, jsonLdErrors: [] },
  });
  const sites = [{ origin: 'https://example.com', robots: { status: 200, blocksAll: true }, sitemap: { url: 's', status: 200, valid: true }, favicon: 404 }];
  const pages = [page('a', ['https://example.com/a', 'https://example.com/b']), page('b', ['https://example.com/a'])];
  const rules = new Set(analyze({ pages, sites, links: { broken: [] }, failures: [] }).findings.map((f) => f.rule));
  assert.deepEqual(['canonical-conflict', 'canonical-mismatch', 'duplicate-title', 'duplicate-description', 'robots-blocks-all', 'no-favicon'].filter((r) => !rules.has(r)), []);
});

test('pixel diff reports only real changes', () => {
  const { PNG } = createRequire(new URL('../skills/all-in-one-ui-ux-audit/scripts/package.json', import.meta.url))('pngjs');
  const dir = mkdtempSync(join(tmpdir(), 'diff-'));
  const make = (name, value) => {
    const image = new PNG({ width: 10, height: 10 });
    image.data.fill(value);
    writeFileSync(join(dir, name), PNG.sync.write(image));
    return join(dir, name);
  };
  const white = make('a.png', 255), black = make('b.png', 0);
  assert.equal(compareImages(white, white, join(dir, 'd.png')).percent, 0);
  assert.equal(compareImages(white, black, join(dir, 'd.png')).percent, 100);
  rmSync(dir, { recursive: true, force: true });
});

test('groups repeated findings into one row', () => {
  const target = (selector) => ({ selector, width: 30, height: 30 });
  const data = { pages: [{ url: 'https://example.com/', width: 375, title: 'a', lang: 'en', viewportMeta: 'x', horizontalOverflow: 0,
    elements: [], overflowing: [], clipped: [], vertical: [], targets: ['a', 'b', 'c', 'd'].map(target), images: [], links: [],
    headings: [{ level: 1 }], duplicateIds: [], missingAnchors: [], placeholderText: [], consoleErrors: [], failedRequests: [] }],
    links: { broken: [] }, failures: [] };
  const rows = analyze(data).findings.filter((f) => f.rule === 'target-comfort');
  assert.equal(rows.length, 1);
  assert.match(rows[0].evidence, /^4 places/);
});

test('estimates run time from pages, widths and browsers', () => {
  assert.equal(estimate(parseArgs(['http://a', 'http://b'])), '2 page(s) x 8 width(s) x 1 browser(s): about 53s to 4 min');
});

test('cross-browser runs visit fewer widths in the extra browsers', () => {
  const opts = parseArgs(['http://a', '--cross-browser']);
  assert.deepEqual(opts.browsers.map((b) => widthsFor(opts, b).length), [8, 3, 3]);
  assert.match(estimate(opts), /^14 screenshots in chromium, firefox, webkit/);
});

const target = (selector) => ({ selector, width: 30, height: 30 });
const run = (page = {}, links = {}) => ({
  pages: [{ url: 'https://example.com/', status: 200, browser: 'chromium', width: 375, title: 'a', lang: 'en', viewportMeta: 'x', horizontalOverflow: 0,
    elements: [], overflowing: [], clipped: [], vertical: [], targets: [], images: [], links: [], headings: [{ level: 1 }],
    duplicateIds: [], missingAnchors: [], placeholderText: [], consoleErrors: [], failedRequests: [], ...page }],
  urls: ['https://example.com/'], widths: [375], links: { checked: 1, skipped: 0, broken: [], ...links }, failures: [],
});
const recheck = (before, after) => markSolved(analyze(after), after, { ...analyze(before), pages: ['https://example.com/'] }).findings;

test('every finding links to where it is', () => {
  const data = run({ targets: [target('#menu "Menu"')], links: [{ href: 'https://example.com/gone', text: 'Gone', target: '', rel: '' }] },
    { broken: [{ url: 'https://example.com/gone', status: 404 }] });
  const link = Object.fromEntries(analyze(data).findings.map((f) => [f.rule, f.link]));
  assert.equal(link['target-comfort'], 'https://example.com/#menu');
  assert.equal(link['broken-link'], 'https://example.com/');
  const axe = { violations: [{ id: 'color-contrast', impact: 'serious', help: 'Contrast', count: 1, nodes: [{ target: '.a', data: { fgColor: '#b8b8b9', bgColor: '#ffffff', contrastRatio: 2 } }] }] };
  assert.equal(analyze(run({ axe })).findings[0].link, 'https://example.com/');
});

test('marks a finding solved only when the check was repeated', () => {
  const before = run({ targets: [target('a')] }, { broken: [{ url: 'https://example.com/x', status: 404 }, { url: 'https://example.com/y', status: 404 }] });
  const status = (list) => list.map((f) => `${f.rule} ${f.status}${f.notRechecked ? ' not rechecked' : ''}`).sort();
  assert.deepEqual(status(recheck(before, run({}, { broken: [{ url: 'https://example.com/y', status: 404 }] }))), ['broken-link open', 'broken-link solved', 'target-comfort solved']);
  assert.throws(() => recheck(before, run({ status: 500 })), /answered with an error/, 'an error page proves nothing');
  assert.deepEqual(status(recheck(before, run({ width: 1280 }))).filter((s) => s.startsWith('target')), ['target-comfort open not rechecked']);
  assert.deepEqual(status(recheck(before, run({ browser: 'firefox' }))).filter((s) => s.startsWith('target')), ['target-comfort open not rechecked']);
  assert.match(toMarkdown({ ...analyze(before), findings: recheck(before, run()) }, before), /✅ Solved/);
});

test('the plan names the pages and the time in bullets', () => {
  const text = plan(parseArgs(['http://a/', 'http://b/', '--cross-browser']));
  assert.match(text, /^- Pages: 2\n  - http:\/\/a\/\n  - http:\/\/b\/\n- Screenshots: 28 /);
  assert.match(text, /\n- Time: about \d+ to \d+ min\n/);
  assert.match(text, /\n- Tokens: about 450,000 to 800,000$/);
  const many = plan(parseArgs([...Array(60)].map((_, i) => `http://a/${i}`).concat('--cross-browser', '--page-types', '5')));
  assert.match(many, /^- Pages: 60 \(5 judged in full/);
  assert.match(many, /- Time: about [\d.]+ to [\d.]+ hours/);
  assert.ok(text.split('\n').every((l) => /^ *- /.test(l)));
});

test('a stopped capture goes on with --resume and keeps what it had', async () => {
  let hits = 0, down = false;
  const server = createServer((req, res) => {
    if (req.url === '/b' && down) return req.socket.destroy();
    if (req.url === '/a') hits++;
    res.writeHead(200, { 'content-type': 'text/html' }).end('<!DOCTYPE html><html lang="en"><title>T</title><p>Hello</p></html>');
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${server.address().port}`, out = mkdtempSync(join(tmpdir(), 'resume-'));
  const args = [`${base}/a`, `${base}/b`, '--widths', '1280', '--max-links', '0', '--out', out];
  try {
    down = true;
    assert.equal((await capture(parseArgs(args))).failures.length, 1);
    down = false;
    const before = hits, data = await capture(parseArgs([...args, '--resume']));
    assert.deepEqual([data.pages.map((p) => new URL(p.url).pathname), data.failures.length, hits - before], [['/a', '/b'], 0, 0]);
    assert.ok(!existsSync(join(out, 'parts')));
    assert.match(data.pages[0].screenshot, /^screenshots\/chromium-p1-1280\.png$/);
  } finally {
    server.close();
    rmSync(out, { recursive: true, force: true });
  }
});

test('sheets cover the whole page once and name every screenshot', () => {
  const { PNG } = createRequire(new URL('../skills/all-in-one-ui-ux-audit/scripts/package.json', import.meta.url))('pngjs');
  const dir = mkdtempSync(join(tmpdir(), 'sheets-')), pages = [];
  mkdirSync(join(dir, 'screenshots'));
  for (const [browser, width] of [['chromium', 375], ['chromium', 1440], ['firefox', 1440]]) {
    const screenshot = `screenshots/${browser}-p1-${width}.png`;
    writeFileSync(join(dir, screenshot), PNG.sync.write(new PNG({ width, height: 7000 })));
    pages.push({ url: 'http://a.test/', browser, width, screenshot });
  }
  writeFileSync(join(dir, 'styles.json'), JSON.stringify({ pages }));
  const sheets = sheetPlan(dir);
  assert.deepEqual(sheets.map((s) => s.name), ['p1-desktop-1', 'p1-desktop-2', 'p1-phone', 'p1-browsers']);
  const parts = sheets.filter((s) => s.name.includes('desktop')).flatMap((s) => s.cells), step = parts[1].from;
  assert.deepEqual(parts.map((c) => c.from), [0, step, step * 2]);
  assert.ok(step * 3 >= 7000);
  rmSync(dir, { recursive: true, force: true });
});
