import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { analyze } from '../skills/all-in-one-ui-ux-audit/scripts/analyze.mjs';
import { measurements } from '../skills/all-in-one-ui-ux-audit/scripts/measured.mjs';
import { merge, pack } from '../skills/all-in-one-ui-ux-audit/scripts/merge.mjs';

const read = (dir, name) => JSON.parse(readFileSync(join(dir, name), 'utf8'));
function part(paths, at, error) {
  const dir = mkdtempSync(join(tmpdir(), 'part-')), urls = paths.map((p) => `https://a.test${p}`), later = new Date(Date.parse(at) + 1000).toISOString();
  mkdirSync(join(dir, 'screenshots'));
  const page = (url, i, width) => { const screenshot = `screenshots/chromium-p${i + 1}-${width}.png`; writeFileSync(join(dir, screenshot), url + width); return { url, browser: 'chromium', width, status: 200, screenshot, consoleErrors: error ? [{ type: 'error', text: error }] : [], failedRequests: [], thirdParty: [], cookies: [], fields: [], title: url, lang: 'en', viewportMeta: 'width=device-width', horizontalOverflow: 0, headings: [{ level: 1, text: 'A' }], duplicateIds: [], missingAnchors: [], placeholderText: [], elements: [], overflowing: [], clipped: [], vertical: [], targets: [], images: [], links: [] }; };
  const data = { capturedAt: at, urls, widths: [375, 768, 1440], pages: urls.flatMap((u, i) => [375, 768, 1440].map((w) => page(u, i, w))), links: { checked: 2, skipped: 0, broken: [], unverified: [] }, externalLinks: null, sites: [{ origin: 'https://a.test', robots: { status: 200 }, sitemap: { status: 200, valid: true }, notFound: { status: 404, hasLinks: true } }], headers: null, failures: [] };
  const shot = (i) => { const f = `screenshots/probe-p${i + 1}-slow.png`; writeFileSync(join(dir, f), 'x'); return f; };
  for (const [k, v] of Object.entries({ 'styles.json': data, 'findings.json': analyze(data), 'probe.json': urls.map((url, i) => ({ url, at: later, tests: { 'RSP-05': { status: 'pass', note: 'Fine' } }, facts: {}, lost: [], screenshots: [shot(i)], inventory: {} })), 'quality.json': { at: later, lighthouse: { rows: urls.map((url) => ({ url, form: 'mobile', lcp: 900, cls: 0 })) }, detector: { source: false, hits: [] } } })) writeFileSync(join(dir, k), JSON.stringify(v));
  return dir;
}

test('two parts of a site become one audit, with every page and picture', () => {
  const here = part(['/', '/a'], '2026-01-01T10:00:00.000Z'), cloud = part(['/b', '/c'], '2026-01-01T09:00:00.000Z', 'from the cloud'), small = join(cloud, 'small');
  pack(cloud, small);
  assert.ok(!existsSync(join(small, 'screenshots/chromium-p1-768.png')), 'only what the report shows is sent');
  assert.equal(merge(here, small), 4);
  const data = read(here, 'styles.json');
  for (const p of data.pages.filter((p) => p.width !== 768 || !/\/[bc]$/.test(p.url))) assert.equal(readFileSync(join(here, p.screenshot), 'utf8'), p.url + p.width, 'each page keeps its own picture');
  assert.equal(data.externalLinks, null, 'a list nobody checked stays open');
  const found = analyze(data);
  assert.deepEqual(found.findings.filter((f) => f.rule === 'console-error').map((f) => f.page).sort(), ['https://a.test/b', 'https://a.test/c']);
  writeFileSync(join(here, 'findings.json'), JSON.stringify({ ...found, pages: data.urls }));
  const m = measurements(here);
  assert.deepEqual([m.stale, m.probe['RSP-05'].status, m.quality.lighthouse.rows.length], [[], 'pass', 4]);
  assert.throws(() => merge(here, small), /same pages/);
});
