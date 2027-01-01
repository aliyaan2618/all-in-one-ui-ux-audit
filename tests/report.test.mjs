import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { starter } from '../skills/all-in-one-ui-ux-audit/scripts/start.mjs';
import { KINDS, MERGED, RULES, TESTS, kindsOf, ruleId } from '../skills/all-in-one-ui-ux-audit/scripts/tests.mjs';
import { CHECKS, devicesOf, check, cropAround, results, toHtml, toMarkdown, unfinished, verdict } from '../skills/all-in-one-ui-ux-audit/scripts/report.mjs';

const finding = (over = {}) => ({ id: '1', severity: 'High', title: 'Menu <b>', evidence: 'a | b', fix: 'Fix it', link: 'https://example.com/#menu', tests: ['A11-02'], ...over });
const solved = { status: 'solved', solvedBy: 'Tabbed through it again' };
const checks = (over = {}) => ({ ...Object.fromEntries(Object.keys(CHECKS).map((k) => [k, { status: 'run', detail: 'all pages' }])), ...over });
const notes = Object.fromEntries(TESTS.filter((t) => !t.scripted).map((t) => [t.id, 'Checked']));
const report = (over = {}) => ({ findings: [finding()], checks: checks(), results: notes, ...over });
const measured = (over = {}) => ({ findings: [], notRun: {}, ...over });
const errors = (over, m = measured()) => check(report(over), undefined, m).join('\n');

test('verdict follows the open findings and the checks', () => {
  assert.equal(verdict(report()), 'Fail');
  assert.equal(verdict(report({ findings: [finding(solved)] })), 'Pass');
  assert.equal(verdict(report({ findings: [finding({ severity: 'Low' })] })), 'Conditional');
  assert.equal(verdict(report({ findings: [], checks: checks({ buttons: { status: 'not run', blocker: 'unfinished' } }) })), 'Incomplete');
  assert.equal(verdict(report({ findings: [], checks: checks({ phones: { status: 'not run', blocker: 'device' } }) })), 'Pass');
});

test('refuses findings without a link, unsafe links, unproven fixes and long text', () => {
  assert.equal(errors({}), '');
  assert.match(errors({ findings: [finding({ link: undefined })] }), /needs a link/);
  assert.match(errors({ findings: [finding({ link: 'javascript:alert(1)' })] }), /must start with http/);
  assert.match(errors({ findings: [finding({ status: 'solved' })] }), /solvedBy/);
  assert.match(errors({ findings: [finding({ screenshot: '../secret.png' })] }), /inside the report folder/);
  assert.match(errors({ findings: [finding({ evidence: 'x'.repeat(161) })] }), /keep it to 160/);
});

test('every check is accounted for, and only a real blocker may stop one', () => {
  const { webkit, ...missing } = checks();
  assert.match(errors({ checks: missing }), /check webkit: missing/);
  assert.match(errors({ checks: checks({ buttons: { status: 'not run', blocker: 'time', why: 'Too slow', how: 'Run it' } }) }), /blocker must be/);
  assert.match(errors({ checks: checks({ phones: { status: 'not run', blocker: 'device', why: 'No phone here' } }) }), /how to run it/);
  assert.deepEqual(unfinished(report({ checks: checks({ speed: { status: 'not run', blocker: 'unfinished' } }) })), ['speed']);
});

test('both files show status, links and what was not run, and page text stays text', () => {
  const data = report({ findings: [finding(), finding({ id: '2', ...solved })], checks: checks({ phones: { status: 'not run', blocker: 'device', why: 'No phone here.', how: 'Open it on a phone.' } }) });
  const md = toMarkdown(data, measured()), html = toHtml(data, '.', measured());
  assert.match(md, /✅ Solved \| <a id="finding-2"><\/a>2 /);
  assert.match(md, /⬜ Open \| <a id="finding-1"><\/a>1 /);
  assert.match(md, /a \\\| b/);
  assert.match(md, /\(https:\/\/example\.com\/#menu\)/);
  assert.match(html, /1 of 2 findings solved/);
  assert.match(html, /href="https:\/\/example\.com\/#menu"/);
  assert.ok(!html.includes('Menu <b>'));
  for (const text of [md, html]) for (const part of ['Real phones', 'No phone here.', 'Open it on a phone.']) assert.ok(text.includes(part));
});

test('the crop holds the marked box and stays inside the image', () => {
  const [x, y, w, h] = cropAround([[22, 798, 456, 80]], [1440, 900]);
  assert.ok(x <= 22 && y <= 798 && x + w >= 478 && y + h >= 878 && x >= 0 && y + h <= 900);
});

test('every script rule has a name in the full list', () => {
  const source = readFileSync(new URL('../skills/all-in-one-ui-ux-audit/scripts/analyze.mjs', import.meta.url), 'utf8');
  const used = [...source.matchAll(/add\('([a-z][a-z0-9]*(?:-[a-z0-9]+)+)',/g)].map((m) => m[1]);
  assert.ok(used.length > 50);
  assert.deepEqual([...new Set(used)].filter((r) => !RULES[ruleId(r)]), []);
});

test('the full list gives every test one result and refuses gaps', () => {
  const rows = results(report({ results: { ...notes, 'CLR-08': { status: 'skipped', why: 'No dark theme.' } } }), measured());
  assert.equal(rows.length, TESTS.length + Object.keys(CHECKS).length);
  const by = Object.fromEntries(rows.map((r) => [r.id, r.status]));
  assert.deepEqual([by['A11-02'], by['CLR-08'], by['RSP-02'], by['overflow-x']], ['fail', 'skipped', 'pass', 'pass']);
  const { 'RSP-02': gone, ...rest } = notes;
  assert.match(errors({ results: rest }), /without a result \(1\): RSP-02/);
  assert.match(errors({}, measured({ findings: [{ rule: 'axe-label', status: 'open' }] })), /explains them: axe/);
  assert.match(errors({}, measured({ notRun: { 'security-header': 'Not scanned' } })), /without a result \(1\): security-header/);
  assert.equal(errors({ dropped: [{ test: 'axe', why: 'Hidden preview' }] }, measured({ findings: [{ rule: 'axe-label', status: 'open' }] })), '');
  assert.match(toHtml(report(), '.', measured()), /href="#finding-1"/);
  assert.match(toHtml(report(), '.', measured()), /Caught by[\s\S]*href="#test-A11-02"/);
  assert.match(toMarkdown(report(), measured()), /Focus is not hidden/);
  const page = toHtml(report(), '.', measured());
  assert.equal((page.match(/class="row /g) ?? []).length, rows.length);
  assert.ok(!/(?:src|href)="https?:[^"]*(?:fonts|cdn)/.test(page), 'the page loads nothing from the web');
  const drawn = new Set([...page.matchAll(/<use href="#(i-\w+)"/g)].map((m) => m[1]));
  assert.deepEqual([...drawn].filter((id) => !page.includes(`<symbol id="${id}"`)), []);
});

test('the starter lists every test, keeps drafts and gaps from passing, and invents no results', () => {
  const dir = mkdtempSync(join(tmpdir(), 'start-'));
  const page = { url: 'http://localhost:3000/a.html', width: 1280, browser: 'chromium' };
  const row = { rule: 'axe-label', severity: 'High', page: page.url, widths: [1280], browsers: ['chromium'], evidence: 'x'.repeat(300), fix: 'Label it', link: page.url, screenshot: null, status: 'open' };
  const found = { findings: [row, { ...row, rule: 'axe-image-alt' }, { ...row, evidence: 'Another place' }], notRun: { 'dark-contrast': 'No dark theme', 'broken-external-link': 'Not checked' } };
  writeFileSync(join(dir, 'styles.json'), JSON.stringify({ capturedAt: '2026-01-31T00:00:00Z', pages: [page], links: { checked: 3, skipped: 0 }, externalLinks: null, headers: null }));
  writeFileSync(join(dir, 'findings.json'), JSON.stringify(found));
  try {
    const { report: first, checklist } = starter(dir);
    assert.match(checklist, /- \*\*RSP-02\*\* No overlap/);
    assert.ok(!checklist.includes('**LAY-05**'), 'one page has no other pages to match');
    assert.deepEqual(first.findings.map((f) => f.tests), [['axe-label'], ['axe-image-alt']], 'each axe rule is confirmed by itself');
    assert.equal(first.findings[0].also.length, 1);
    assert.ok(Object.values(first.results).every((r) => typeof r === 'object'), 'no test is passed in advance');
    const problems = check(first, dir, found).join('\n');
    assert.match(problems, /finding 1: still a draft/);
    assert.match(problems, /without a result \(\d+\): .*RSP-02/);
    assert.ok(!/there is no test|is \d+ characters/.test(problems), problems);
    assert.ok(unfinished(first).includes('speed') && unfinished(first).includes('firefox'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('several pages: each is listed, each type is judged, and findings can be filtered', () => {
  const m = measured({ pages: ['http://a.test/', 'http://a.test/blog/1', 'http://a.test/blog/2'] });
  const pages = [{ path: '/', type: 'home', judged: true }, { path: '/blog/1', type: 'article', judged: true }, { path: '/blog/2', type: 'article', judged: false }];
  const findings = [finding({ page: ['/blog/1', '/blog/2'] }), finding({ id: '2', severity: 'Low', page: 'all pages' })];
  assert.equal(errors({ findings, pages }, m), '');
  assert.match(errors({ findings, pages: pages.slice(0, 2) }, m), /1 captured page\(s\) are not listed: \/blog\/2/);
  assert.match(errors({ findings, pages: pages.map((p) => ({ ...p, judged: p.type === 'home' })) }, m), /no page of the type "article" was judged/);
  assert.match(errors({ findings: [finding({ page: '/nope' })], pages }, m), /page "\/nope" is not in "pages"/);
  const html = toHtml(report({ findings, pages }), '.', m), md = toMarkdown(report({ findings, pages }), m);
  assert.match(html, /data-pages="\/blog\/1\|\/blog\/2"/);
  assert.match(html, /<select id="page"/);
  assert.match(md, /\| \/blog\/2 \| article \| Measured by scripts \| 2 \|/);
  assert.ok(!toHtml(report(), '.', measured()).includes('<select id="page"'));
});

test('merged tests: each has a living successor, is gone from the references, and old reports still work', () => {
  const alive = new Set([...TESTS.map((t) => t.id), ...Object.keys(CHECKS)]);
  assert.deepEqual(Object.entries(MERGED).filter(([, to]) => !alive.has(to)), []);
  assert.deepEqual(Object.keys(MERGED).filter((id) => alive.has(id)), []);
  const folder = new URL('../skills/all-in-one-ui-ux-audit/references/', import.meta.url);
  const text = readdirSync(folder).map((f) => readFileSync(new URL(f, folder), 'utf8')).join('');
  assert.deepEqual(Object.keys(MERGED).filter((id) => text.includes(`**${id}**`)), []);

  const old = report({ findings: [finding({ tests: ['CMP-10', 'STR-10'] })], results: { ...notes, 'STA-15': 'Checked', REG: { status: 'skipped', why: 'Nothing to compare.' } }, checks: checks({ judged: { status: 'run', detail: 'x' } }) });
  assert.deepEqual(check(old, undefined, measured()), []);
  const by = Object.fromEntries(results(old, measured()).map((r) => [r.id, r.status]));
  assert.deepEqual([by['CNT-06'], by['FRM-09'], by['CMP-10']], ['fail', 'fail', undefined]);
  // A note under a merged id must not hide what a script measured.
  assert.match(errors({ results: { ...notes, 'RSP-01': 'Looks fine' } }, measured({ findings: [{ rule: 'overflow-x', status: 'open' }] })), /explains them: overflow-x/);
});

test('one note can pass several tests, within reason', () => {
  const ids = TESTS.filter((t) => !t.scripted && t.id !== 'A11-02').map((t) => t.id), rest = Object.fromEntries(ids.slice(3).map((id) => [id, 'Checked']));
  const shared = { ...rest, [ids.slice(0, 3).join(', ')]: 'Seen on the desktop sheet' };
  assert.equal(errors({ results: shared }), '');
  assert.equal(results(report({ results: shared }), measured()).find((t) => t.id === ids[1]).note, 'Seen on the desktop sheet');
  assert.match(errors({ results: { ...rest, [ids.slice(0, 14).join(', ')]: 'Fine' } }), /at most 12 tests can share one note/);
  assert.match(errors({ results: { ...shared, 'POL-01, NOPE-1': 'Fine' } }), /there is no test "POL-01, NOPE-1"/);
});

test('each finding knows its devices, and the page can filter by them', () => {
  const on = (over) => devicesOf({ title: 'A', evidence: 'B', tests: ['POL-01'], ...over }).join();
  assert.equal(on({}), 'phone,tablet,desktop');
  assert.equal(on({ width: [320, 375] }), 'phone');
  assert.equal(on({ width: [768, 1440] }), 'tablet,desktop');
  assert.equal(on({ width: [1280] }), 'phone,tablet,desktop', 'checked at one size only');
  assert.equal(on({ evidence: '400 to 800px: text overlaps' }), 'phone,tablet');
  assert.equal(on({ evidence: '667x375: the bar covers the button' }), 'phone');
  assert.equal(on({ evidence: 'The text spans 1257px' }), 'phone,tablet,desktop', 'a size is not a screen');
  assert.equal(on({ tests: ['target-comfort'] }), 'phone');
  assert.equal(on({ width: [375], devices: ['desktop'] }), 'desktop');
  const html = toHtml(report({ findings: [finding({ width: [375, 320] })] }), '.', measured());
  assert.match(html, /data-devices="phone"/);
  assert.match(html, /data-show="tablet"[^>]*>.*?Tablet <em>0<\/em>/s);
});

test('each test belongs to a kind of issue, and the page can filter by it', () => {
  assert.deepEqual([...Object.keys(RULES), ...Object.keys(CHECKS).filter((k) => ['speed', 'buttons', 'impeccable', 'code-scan'].includes(k)), ...TESTS.map((t) => t.id)].filter((id) => !kindsOf([id]).length), []);
  assert.deepEqual(kindsOf(['axe-color-contrast', 'tiny-text']), ['design', 'accessibility']);
  assert.deepEqual([kindsOf(['broken-link']), kindsOf(['lcp-slow']), kindsOf(['cookies-before-consent']), kindsOf(['noindex'])], [['bug'], ['speed'], ['privacy'], ['seo']]);
  const html = toHtml(report({ findings: [finding({ tests: ['lcp-slow'] })] }), '.', measured());
  assert.match(html, /data-kinds="speed"/);
  assert.match(html, /data-show="speed"[^>]*>Speed <em>1/);
  assert.ok(!html.includes('data-show="seo"'), 'kinds without a finding are left out');
  assert.equal(Object.keys(KINDS).length, 9);
});
