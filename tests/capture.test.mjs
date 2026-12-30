import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, rmSync, existsSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { capture, estimate, parseArgs } from '../skills/all-in-one-ui-ux-audit/scripts/capture.mjs';
import { compareImages } from '../skills/all-in-one-ui-ux-audit/scripts/compare.mjs';
import { analyze, contrast, family, passingColor, parseColor } from '../skills/all-in-one-ui-ux-audit/scripts/analyze.mjs';

async function audit(site) {
  const root = new URL(`./fixtures/${site}/`, import.meta.url);
  const server = createServer((req, res) => {
    const file = new URL('.' + (req.url === '/' ? '/index.html' : req.url), root);
    if (!existsSync(file)) return res.writeHead(404, { 'content-type': 'text/html' }).end(site === 'clean-site' ? '<a href="/">Home</a>' : 'not found');
    res.writeHead(200, { 'content-type': 'text/html' }).end(readFileSync(file));
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const out = mkdtempSync(join(tmpdir(), 'audit-'));
  try {
    const data = await capture(parseArgs([`http://127.0.0.1:${server.address().port}/`, '--widths', '375,1280', '--out', out]));
    assert.deepEqual(data.failures, []);
    return analyze(data).findings;
  } finally {
    server.close();
    rmSync(out, { recursive: true, force: true });
  }
}

test('finds every planted defect', async () => {
  const rules = new Set((await audit('broken-site')).map((f) => f.rule));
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
