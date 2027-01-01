// Ways to get a "pass" for something that was never tested. Each one worked once.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { analyze } from '../skills/all-in-one-ui-ux-audit/scripts/analyze.mjs';
import { measurements } from '../skills/all-in-one-ui-ux-audit/scripts/measured.mjs';
import { changedParts } from '../skills/all-in-one-ui-ux-audit/scripts/pixels.mjs';
import { CHECKS, basis, check, results } from '../skills/all-in-one-ui-ux-audit/scripts/report.mjs';
import { starter } from '../skills/all-in-one-ui-ux-audit/scripts/start.mjs';
import { NEEDS, REMOVED, RULES, TESTS, ruleId } from '../skills/all-in-one-ui-ux-audit/scripts/tests.mjs';

const url = 'http://localhost:9/', later = () => new Date(Date.now() + 1000).toISOString();
const page = (over = {}) => ({
  url, browser: 'chromium', width: 1280, status: 200, robotsHeader: '', screenshot: 'screenshots/a.png', consoleErrors: [], failedRequests: [], thirdParty: [], cookies: [], vitals: { lcp: 900, cls: 0 }, fields: [], media: 0, title: 'A', lang: 'en', viewportMeta: 'width=device-width',
  horizontalOverflow: 0, headings: [{ level: 1, text: 'A' }], duplicateIds: [], missingAnchors: [], placeholderText: [], elements: [], overflowing: [], clipped: [], vertical: [], targets: [], images: [], links: [],
  seo: { description: 'x', robots: '', canonicals: [url], ogTitle: 'a', ogImage: 'b', twitterCard: 'c', icon: true, jsonLd: 0, jsonLdErrors: [] },
  axe: { violations: [], incomplete: [] }, hover: { flat: [], total: 3, tested: 3 }, keyboard: { stops: 3, trap: null, capped: false, noFocusStyle: [] }, html: [], variants: { dark: { supported: false }, motion: [], textZoomOverflow: 0 }, ...over,
});
const phone = (over = {}) => { const p = page({ width: 375, ...over }); for (const k of ['hover', 'keyboard', 'html', 'variants']) if (!(k in over)) delete p[k]; return p; };
const capture = (pages, more = {}) => ({ capturedAt: new Date().toISOString(), urls: [url], widths: [375, 1280], pages, links: { checked: 0, skipped: 0, broken: [], unverified: [] }, externalLinks: { checked: 0, broken: [], unverified: [] }, sites: [], headers: null, failures: [], ...more });
function folder(pages, files = {}, more) {
  const dir = mkdtempSync(join(tmpdir(), 'loop-')), data = capture(pages, more);
  mkdirSync(join(dir, 'screenshots'));
  for (const [k, v] of Object.entries({ 'styles.json': data, 'findings.json': { ...analyze(data), pages: [...new Set(pages.map((p) => p.url))] }, ...files })) writeFileSync(join(dir, k), JSON.stringify(v));
  return dir;
}
const rows = (dir, report = starter(dir).report) => Object.fromEntries(results(report, measurements(dir)).map((t) => [t.id, t]));
const objections = (dir, report) => check(report, dir, measurements(dir)).join('\n');
const seen = (inventory = {}) => ({ 'probe.json': [{ url, at: later(), tests: {}, facts: {}, lost: [], prints: {}, inventory }] });

test('no data, no pass', () => {
  const half = phone({ axe: undefined, vitals: null }), r = rows(folder([half], {}, { failures: [{ url, width: 1280, browser: 'chromium', error: 'Timeout' }] }));
  for (const id of ['axe', 'no-focus-style', 'keyboard-trap', 'no-hover-style', 'html-invalid', 'lcp-slow', 'cls-high', 'overflow-x']) assert.notEqual(r[id].status, 'pass', id);
  assert.throws(() => analyze(capture([page({ status: 404 })])), /404 .* nothing was tested/);
  const bare = rows(folder([page(), phone()]));
  for (const id of ['broken-image', 'field-without-label', 'paste-blocked', 'broken-link', 'vague-link-text']) assert.equal(bare[id].status, 'skipped', id);
  assert.equal(rows(folder([page()], { 'probe.json': [{ url, at: '2020-01-01T00:00:00Z', tests: { 'RSP-11': { status: 'pass', note: 'Old' } }, facts: {} }] }))['RSP-11'].status, 'missing', 'a result older than the capture');
  assert.notEqual(rows(folder([page({ lang: 'de', links: [{ href: `${url}a`, text: 'hier', raw: '/a', target: '', rel: '' }] }), phone()]))['vague-link-text'].status, 'pass', 'the word list is English');
});

test('one false alarm does not excuse another problem', () => {
  const v = (id, impact) => ({ id, impact, help: id, count: 1, decor: 0, targets: ['#x'], nodes: [{ target: '#x', data: null }] });
  const dir = folder([page({ axe: { violations: [v('color-contrast', 'serious'), v('button-name', 'critical')], incomplete: [] } })]), { report } = starter(dir);
  assert.equal(report.findings.length, 2, 'one draft for each axe rule');
  Object.assign(report, { findings: [], dropped: [{ test: 'axe-color-contrast', why: 'Decoration' }] });
  assert.match(objections(dir, report), /the scripts reported axe-button-name/);
});

test('what axe could not decide has to be looked at', () => {
  const dir = folder([page({ axe: { violations: [], incomplete: [{ id: 'aria-valid', help: 'Check it', count: 2, nodes: [{ target: '#menu' }], targets: [] }] } }), phone()]);
  assert.match(starter(dir).checklist, /\*\*axe\*\*.*Check it \(2, e\.g\. #menu\)/);
});

test('a dead button and a broken window reach the report by themselves', () => {
  const dir = folder([page()], {
    'press.json': [{ browser: 'chromium', url, at: later(), pressed: [{ label: 'Buy', result: 'nothing happened' }], skipped: [], blocked: [], capped: false }],
    'interact.json': [{ browser: 'chromium', url, at: later(), lost: [], errors: [], hover: [], forms: [], popups: { tested: [{ label: 'Reject', kind: 'dialog', problems: ['it covers the page but is not marked as a dialog'] }] } }],
  });
  const { report } = starter(dir), drafts = Object.fromEntries(report.findings.map((f) => [f.tests[0], f]));
  assert.match(drafts.buttons.evidence, /"Buy": nothing happened/);
  assert.match(drafts['STA-09'].evidence, /Reject.*not marked as a dialog/);
  report.findings = [];
  assert.match(objections(dir, report), /the scripts reported buttons/);
});

test('nobody can skip or pass a test by just saying so', () => {
  const dir = folder([page()], seen({ search: true })), { report } = starter(dir);
  report.results = { 'FLW-06': { status: 'skipped', why: 'Not relevant' }, 'POL-01': { status: 'skipped', why: 'Not relevant' }, CNV: { status: 'skipped', why: 'Not relevant' }, 'POL-02, POL-06': 'Fine', 'POL-04': 'Seen on the desktop and phone sheets', 'POL-05': 'Weakest: "Compare" looks like a tab' };
  const said = objections(dir, report);
  assert.match(said, /FLW-06: cannot be skipped, because the page has: search/);
  assert.match(said, /POL-01: there is always something to look at/);
  assert.match(said, /CNV: name the tests one by one/);
  assert.match(said, /"Fine" does not say what you saw/);
  assert.match(said, /"Seen on the desktop and phone sheets" does not say/);
  assert.ok(!said.includes('looks like a tab'));
  const none = rows(folder([page()], seen({ search: false, filter: false })));
  assert.equal(none['FLW-06'].status, 'skipped', 'the script skips what is really not there');
  assert.ok(Object.keys(NEEDS).every((id) => TESTS.some((t) => t.id === id)));
});

test('claims about runs and pictures are checked against the files', () => {
  const dir = folder([page()]), { report } = starter(dir);
  mkdirSync(join(dir, 'sheets'));
  writeFileSync(join(dir, 'sheets/p1-desktop.png'), '');
  report.checks = Object.fromEntries(Object.keys(CHECKS).map((k) => [k, { status: 'run', detail: 'all' }]));
  const said = objections(dir, report);
  for (const k of ['webkit', 'buttons', 'speed']) assert.match(said, new RegExp(`check ${k}: the files show no complete run`));
  assert.match(said, /open these sheets and list them: p1-desktop/);
});

test('a serious result cannot be made small in silence, nor kept to one page', () => {
  const wide = { horizontalOverflow: 400, overflowing: [{ selector: 'main', right: 1700 }] }, other = 'http://localhost:9/b';
  const dir = folder([page(wide), page({ ...wide, url: other, seo: { ...page().seo, canonicals: [other] } })]), { report } = starter(dir), f = report.findings.find((x) => x.tests[0] === 'overflow-x');
  Object.assign(f, { severity: 'Low', title: 'Small thing', page: ['/'], draft: undefined, also: undefined });
  report.pages = ['/', '/b'].map((path) => ({ path, type: 'page', judged: true }));
  assert.match(objections(dir, report), /the script says High for overflow-x, you say Low/);
  assert.match(objections(dir, report), /overflow-x was also seen on \/b/);
  Object.assign(f, { lowered: 'Only an empty decoration sticks out', page: ['all pages'] });
  assert.ok(!/overflow-x/.test(objections(dir, report)));
});

test('a small change on a long page is a change, and what moves by itself is not', () => {
  const paint = (w, h, box) => { const data = Buffer.alloc(w * h * 4, 255); if (box) for (let y = box[1]; y < box[1] + box[3]; y++) for (let x = box[0]; x < box[0] + box[2]; x++) data.set([200, 0, 0, 255], (y * w + x) * 4); return { width: w, height: h, data }; };
  const before = paint(1440, 6000), after = paint(1440, 6000, [100, 5000, 120, 44]);
  assert.deepEqual(changedParts(before, before), []);
  assert.deepEqual(changedParts(before, after), [{ top: 5000, bottom: 5080, left: 80, right: 240 }]);
  assert.deepEqual(changedParts(before, after, [[90, 4990, 140, 64]]), []);
});

test('the report says what its passes rest on', () => {
  assert.deepEqual(basis([{ status: 'pass', by: 'script' }, { status: 'pass', by: 'judge' }, { status: 'fail' }]), [['measured by script', 1], ['judged by looking', 1]]);
});

// A rule that cannot fire says "pass" on every page, forever.
test('every script rule can fire', () => {
  const el = (over) => ({ selector: 'p', tag: 'p', isButton: false, text: 'Words', color: 'rgb(0, 0, 0)', background: 'rgba(0, 0, 0, 0)', borderColor: null, fontFamily: 'Arial', fontSize: 16, fontWeight: '400', lineHeight: 'normal', spacing: [7], radius: '0px', shadow: 'none', height: 20, padding: '0px', ...over });
  const elements = [
    ...Array.from({ length: 20 }, (_, i) => el({ fontSize: 9 + i, color: `rgb(${i * 12}, ${255 - i * 12}, 90)`, radius: `${i}px`, shadow: `rgba(0, 0, 0, 0.${i + 10}) 0px ${i}px 4px 0px`, fontFamily: ['Arial', 'Georgia', 'Verdana', 'Tahoma'][i % 4] })), el({ color: 'rgb(1, 1, 1)' }),
    ...Array.from({ length: 6 }, (_, i) => el({ tag: 'button', isButton: true, background: 'rgb(200, 0, 0)', height: 30 + i })),
  ];
  const link = (over) => ({ selector: 'a', href: `${url}x`, raw: '/x', target: '', rel: '', text: 'here', ...over });
  const all = page({
    title: '', lang: '', viewportMeta: null, horizontalOverflow: 9, overflowing: [], clipped: [{ selector: 'p', text: 'x' }], vertical: [{ selector: 'p', text: 'x' }], elements, headings: [{ level: 1, text: 'A' }, { level: 1, text: 'B' }, { level: 4, text: 'C' }], duplicateIds: ['a'], missingAnchors: ['#x'], placeholderText: ['NaN'],
    images: [{ selector: 'img', src: 'a.png', broken: true }, { selector: 'img', src: 'b.png', distorted: true }], links: [link({ target: '_blank' })], consoleErrors: [{ type: 'error', text: 'a' }, { type: 'warning', text: 'b' }], failedRequests: [{ url: 'x', status: 500 }], cookies: [{ name: 'a' }], thirdParty: ['b.test'], vitals: { lcp: 5000, cls: 0.4 },
    fields: [{ selector: 'input', type: 'text', hint: 'email', label: 'none', autocomplete: '', pasteBlocked: true }], axe: { violations: [{ id: 'label', impact: 'critical', help: 'x', count: 1, decor: 0, nodes: [{ target: 'a' }], targets: ['a'] }], incomplete: [] }, keyboard: { stops: 4, trap: 'input', noFocusStyle: ['a'] }, hover: { flat: ['b'], total: 1, tested: 1 }, html: [{ rule: 'x', message: 'y' }],
    variants: { dark: { supported: true, contrast: [{ count: 1, nodes: [{ target: 'a' }] }] }, motion: ['spin'], textZoomOverflow: 40 }, seo: { description: '', robots: 'noindex', canonicals: [], jsonLd: 1, jsonLdErrors: ['bad'], icon: false },
  });
  const twin = (path, canonicals) => page({ url: `${url}${path}`, title: 'Same', viewportMeta: 'width=device-width, user-scalable=no', seo: { ...page().seo, description: 'Same', canonicals } });
  const small = phone({ elements: [el({ text: 'A long paragraph of body text that is clearly longer than sixty letters.', fontSize: 14 })], targets: [{ selector: 'a', width: 10, height: 10, spaced: false }, { selector: 'b', width: 30, height: 30 }] });
  const site = (over) => ({ origin: 'http://localhost:9', robots: { status: 404 }, sitemap: { url: 's', status: 404, valid: false }, favicon: 404, notFound: { status: 200, hasLinks: false }, ...over });
  const data = capture([all, small, twin('b', [`${url}b`, `${url}c`]), twin('c', [`${url}b`])], { links: { checked: 1, skipped: 0, broken: [{ url: `${url}x`, status: 404 }], unverified: [] }, externalLinks: { checked: 1, broken: [{ url: 'https://b.test/', status: 404 }], unverified: [] }, sites: [site(), site({ robots: { status: 200, blocksAll: true }, notFound: { status: 404, hasLinks: false } })], headers: [{ host: 'a', grade: 'F', failed: [{ name: 'csp', result: 'none' }] }] });
  const fired = new Set([analyze(data), analyze(data, { fonts: ['Inter'], primaryColor: '#0000ff' })].flatMap((r) => r.findings.map((f) => ruleId(f.rule))));
  assert.deepEqual(Object.keys(RULES).filter((r) => !fired.has(r)), []);
});

test('a page that did not load, or led to the sign-in page, is reported and not left out', () => {
  const other = 'http://localhost:9/checkout', login = page({ url: 'http://localhost:9/billing', landed: 'http://localhost:9/login', fields: [{ type: 'password', selector: 'input', hint: '', label: 'visible' }] });
  const found = analyze(capture([page(), phone(), login], { urls: [url, other], failures: [{ url: other, width: 1280, browser: 'chromium', error: 'Timeout' }] })).findings.map((f) => `${f.page} ${f.evidence}`).join('\n');
  assert.match(found, /checkout the page did not load: Timeout/);
  assert.match(found, /billing the page leads to the sign-in page \/login/);
  assert.throws(() => analyze(capture([login])), /led to the sign-in page/);
});

test('what was left out by the config or cannot be known is not a pass', () => {
  const left = analyze(capture([page({ horizontalOverflow: 90 }), phone()]), { ignore: ['overflow-x'] });
  assert.match(left.nothing['overflow-x'], /You asked/);
  const spa = { origin: 'http://localhost:9', robots: { status: 200 }, sitemap: { status: 200, valid: true }, favicon: 200, notFound: { status: 200, hasLinks: true } };
  assert.match(analyze(capture([page(), phone()], { sites: [spa] })).notRun['broken-link'], /answers 200 for pages that do not exist/);
  assert.match(analyze(capture([page({ keyboard: { stops: 2, reached: 2, controls: 60, trap: null, noFocusStyle: [] } }), phone()])).notRun['no-focus-style'], /only 2 of 60/);
});

test('the slow phone counts, not the fast computer', () => {
  const row = (over) => ({ url, form: 'mobile', dev: false, scores: { performance: 23, 'best-practices': 90, seo: 90 }, lcp: 9100, cls: 0.42, tbt: 0, audits: [], ...over });
  const r = rows(folder([page(), phone()], { 'quality.json': { at: later(), lighthouse: { rows: [row()] }, detector: { source: false, files: 0, hits: [] } } }));
  assert.deepEqual([r['lcp-slow'].status, r['cls-high'].status], ['fail', 'fail']);
  assert.equal(rows(folder([page(), phone()], { 'quality.json': { at: later(), lighthouse: { rows: [row({ dev: true })] }, detector: { source: false, files: 0, hits: [] } } }))['lcp-slow'].status, 'pass', 'a development server is always slow');
});

test('a solved finding does not cover a new problem of the same kind', () => {
  const dir = folder([page({ horizontalOverflow: 90, overflowing: [{ selector: 'main' }] }), phone()]), { report } = starter(dir);
  report.findings = [{ id: '1', severity: 'High', title: 'Old one', evidence: 'x', fix: 'y', tests: ['overflow-x'], link: url, status: 'solved', solvedBy: 'Looked again' }];
  assert.equal(rows(dir, report)['overflow-x'].status, 'unexplained');
  assert.match(objections(dir, report), /the scripts reported overflow-x/);
});

test('one sentence cannot be spread over the whole list, and a live site has no test-site results', () => {
  const dir = folder([page(), phone()], seen({ form: true })), { report } = starter(dir), ids = TESTS.filter((t) => !t.scripted).map((t) => t.id);
  report.results = Object.fromEntries(Array.from({ length: 4 }, (_, i) => [ids.slice(i * 5, i * 5 + 5).join(', '), 'The hero names the product clearly']));
  report.results['STA-04'] = 'A double click sent it once';
  report.results['CMP-05'] = { status: 'not run', blocker: 'unfinished', why: 'Later', how: 'Later' };
  const said = objections(dir, report);
  assert.match(said, /stands under 20 tests/);
  assert.match(said, /STA-04: this test needs a test site/);
  assert.match(said, /CMP-05: do the test/);
});

test('two scripts that report the same rule make one draft, and lose nothing', () => {
  const dir = folder([page({ consoleErrors: [{ type: 'error', text: 'from the capture' }] }), phone()], { 'interact.json': [{ browser: 'firefox', url, at: later(), lost: [], errors: ['from a press'], hover: [], forms: [], popups: { tested: [] } }] });
  const { report } = starter(dir), mine = report.findings.filter((f) => f.tests.includes('console-error'));
  assert.equal(mine.length, 1);
  assert.match(mine[0].evidence, /from the capture/);
  assert.match(mine[0].also.join(), /from a press/);
  assert.equal(new Set(report.findings.map((f) => f.id)).size, report.findings.length, 'every id is used once');
});

test('a test that was taken out is gone, and an older report that names it still works', () => {
  assert.ok(!TESTS.some((t) => REMOVED.has(t.id)));
  const dir = folder([page(), phone()], seen({})), { report, checklist } = starter(dir);
  assert.ok([...REMOVED].every((id) => !checklist.includes(`**${id}**`)));
  report.results['POL-03'] = 'Eye goes from title to button';
  assert.ok(!/there is no test "POL-03"/.test(objections(dir, report)));
});

test('right-to-left layout counts only where somebody reads that way', () => {
  const modes = { 'modes.json': [{ url, at: later(), normalErrors: 0, rtlOverflow: 40, landscapeOverflow: 0, screenshots: {}, storageBlocked: { errors: [], broken: false }, focus: { complete: true, covered: [], unseen: [] } }] };
  assert.equal(rows(folder([page(), phone()], { ...seen({ rtl: false }), ...modes }))['RSP-19'].status, 'skipped');
  assert.notEqual(rows(folder([page(), phone()], { ...seen({ rtl: true }), ...modes }))['RSP-19'].status, 'skipped');
});
