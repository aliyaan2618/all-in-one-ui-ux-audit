import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { carry, wording } from '../skills/all-in-one-ui-ux-audit/scripts/previous.mjs';
import { measurements } from '../skills/all-in-one-ui-ux-audit/scripts/measured.mjs';
import { results } from '../skills/all-in-one-ui-ux-audit/scripts/report.mjs';
import { starter } from '../skills/all-in-one-ui-ux-audit/scripts/start.mjs';
import { group, shorten } from '../skills/all-in-one-ui-ux-audit/scripts/quality.mjs';
import { TESTS } from '../skills/all-in-one-ui-ux-audit/scripts/tests.mjs';

const { PNG } = createRequire(new URL('../skills/all-in-one-ui-ux-audit/scripts/package.json', import.meta.url))('pngjs');
const url = 'http://a.test/';

// A report folder as the scripts leave it. `dark` paints a block, as a visible change.
function folder({ prints = {}, dark = false, rule = 'tiny-text' } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'previous-')), write = (name, v) => writeFileSync(join(dir, name), JSON.stringify(v)), image = new PNG({ width: 200, height: 200 });
  image.data.fill(255);
  if (dark) for (let y = 50; y < 100; y++) for (let x = 0; x < 200; x++) image.data.set([0, 0, 0, 255], (y * 200 + x) * 4);
  mkdirSync(join(dir, 'screenshots'));
  writeFileSync(join(dir, 'screenshots/chromium-p1-1440.png'), PNG.sync.write(image));
  write('styles.json', { capturedAt: '2026-02-02T00:00:00Z', pages: [{ url, browser: 'chromium', width: 1440, screenshot: 'screenshots/chromium-p1-1440.png', fields: [], media: 0 }] });
  write('findings.json', { pages: [url], notRun: {}, findings: rule ? [{ rule, severity: 'Medium', page: url, widths: [1440], browsers: ['chromium'], evidence: 'p is 10px', fix: 'Larger', status: 'open', screenshot: 'screenshots/chromium-p1-1440.png' }] : [] });
  write('probe.json', [{ url, tests: {}, facts: {}, prints: { text: 't', code: 'c', css: 's', ...prints } }]);
  return dir;
}

function audited() {
  const dir = folder();
  writeFileSync(join(dir, 'report.json'), JSON.stringify({ date: '2026-01-01', site: url, checks: { impeccable: { status: 'run', detail: 'Done' } }, dropped: [],
    findings: [
      { id: '1', severity: 'Medium', title: 'Small print is too small', evidence: 'p is 10px', fix: 'Use 12px', page: ['/'], tests: ['tiny-text'], link: url, screenshot: 'screenshots/chromium-p1-1440.png', status: 'open' },
      { id: '2', severity: 'Low', title: 'The squint test fails', evidence: 'Flat', fix: 'One main action', page: ['/'], tests: ['POL-02'], link: url, status: 'open' }],
    results: Object.fromEntries(TESTS.filter((t) => !t.scripted && t.id !== 'POL-02').map((t) => [t.id, 'Looked at it'])) }));
  writeFileSync(join(dir, 'wording.json'), JSON.stringify(wording()));
  writeFileSync(join(dir, 'report.html'), '');
  return dir;
}

const again = (options) => {
  const before = audited(), after = folder(options);
  try {
    const kept = carry(before, after), first = starter(after);
    return { kept, ...first, rows: Object.fromEntries(results(first.report, measurements(after)).map((t) => [t.id, t])) };
  } finally { for (const d of [before, after]) rmSync(d, { recursive: true, force: true }); }
};

test('an unchanged page keeps its judged results and findings', () => {
  const r = again();
  assert.deepEqual(r.kept.changes, []);
  assert.deepEqual([r.rows['POL-01'].status, r.rows['POL-01'].note], ['pass', 'Unchanged since 2026-01-01']);
  assert.deepEqual(r.report.findings.map((f) => [f.title, !!f.draft]), [['Small print is too small', false], ['The squint test fails', false]]);
  assert.equal(r.report.findings[0].screenshot, 'earlier/chromium-p1-1440.png');
  assert.equal(r.report.checks.impeccable.status, 'run');
  assert.match(r.checklist, /CMP-09/, 'nothing shows that the source is unchanged');
});

test('a visible change brings back everything that depends on the look', () => {
  const r = again({ dark: true });
  assert.match(r.kept.changes[0], /40 to 120px/);
  assert.equal(r.rows['POL-01'].status, 'missing');
  // The script measured the small text again and it is the same. The squint test has to be repeated.
  assert.deepEqual(r.report.findings.map((f) => !!f.draft), [false, true]);
  assert.equal(r.report.checks.impeccable.status, 'not run');
});

test('a change in the scripts brings back behavior, not the look', () => {
  const r = again({ prints: { code: 'new' } });
  assert.equal(r.rows['FLW-01'].status, 'missing');
  assert.equal(r.rows['POL-01'].status, 'pass');
});

test('a finding the scripts no longer see is solved', () => {
  const r = again({ rule: null });
  const f = r.report.findings.find((x) => x.id === '1');
  assert.equal(f.status, 'solved');
  assert.match(f.solvedBy, /no longer find it, 2026-02-02/);
});

test('gone from the list is not solved: the check has to have run again', () => {
  const before = audited(), after = folder({ rule: null });
  try {
    const f = JSON.parse(readFileSync(join(after, 'findings.json'), 'utf8'));
    writeFileSync(join(after, 'findings.json'), JSON.stringify({ ...f, notRun: { 'tiny-text': 'The capture failed' } }));
    carry(before, after);
    const one = starter(after).report.findings.find((x) => x.id === '1');
    assert.equal(one.status, 'open');
    assert.ok(one.draft, 'it has to be checked again');
  } finally { for (const d of [before, after]) rmSync(d, { recursive: true, force: true }); }
});

test('a new problem of the same rule stays visible beside the old finding', () => {
  const before = audited(), after = folder();
  try {
    const f = JSON.parse(readFileSync(join(after, 'findings.json'), 'utf8'));
    f.findings[0].evidence = 'another text is 8px';
    writeFileSync(join(after, 'findings.json'), JSON.stringify(f));
    carry(before, after);
    const list = starter(after).report.findings.filter((x) => x.tests.includes('tiny-text'));
    assert.equal(list.length, 2);
    assert.ok(list.some((x) => /8px/.test(x.evidence)));
  } finally { for (const d of [before, after]) rmSync(d, { recursive: true, force: true }); }
});

test('Lighthouse and the detector are cut down to what is new', () => {
  const audit = (id, score, more = {}) => ({ id, score, title: id, scoreDisplayMode: 'binary', ...more });
  const s = shorten({ categories: { seo: { id: 'seo', score: 0.9, auditRefs: ['canonical', 'hreflang', 'good'].map((id) => ({ id })) } }, audits: { canonical: audit('canonical', 0), hreflang: audit('hreflang', 0), good: audit('good', 1) } });
  assert.deepEqual([s.scores.seo, s.audits.map((a) => a.id)], [90, ['hreflang']]);
  const hit = (line) => ({ antipattern: 'bounce', name: 'Bounce', file: '/x/app/a.css', line, snippet: 'ease' });
  assert.deepEqual(group([hit(1), hit(2)], '/x').map((g) => [g.count, g.places[0]]), [[2, 'app/a.css:1 ease']]);
});
