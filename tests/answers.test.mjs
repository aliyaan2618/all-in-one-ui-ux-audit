import test from 'node:test';
import assert from 'node:assert/strict';
import { apply, numbers, titleOf, ungrouped } from '../skills/all-in-one-ui-ux-audit/scripts/answers.mjs';
import { CHECKS, check, results } from '../skills/all-in-one-ui-ux-audit/scripts/report.mjs';
import { GROUPS, RULES, TESTS } from '../skills/all-in-one-ui-ux-audit/scripts/tests.mjs';

const url = 'http://localhost:9/a.html', judged = TESTS.filter((t) => !t.scripted).map((t) => t.id);
const draft = (id, test, severity = 'Low') => ({ id, draft: true, severity, title: titleOf(test, test), evidence: 'Seen here', fix: 'Fix it', page: ['/a.html'], tests: [test], link: url, status: 'open', also: ['there'] });
const drafts = () => ({ site: url, findings: [draft('1', 'tiny-text'), draft('2', 'type-scale'), draft('3', 'overflow-x', 'High'), draft('4', 'broken-link', 'High')], results: {}, dropped: [], todo: judged, looked: [], checks: Object.fromEntries(Object.keys(CHECKS).map((k) => [k, { status: 'run', detail: 'all' }])) });
const measured = { v: 2, notRun: {}, ran: {}, sheets: [], probe: {}, findings: [['tiny-text', 'Medium'], ['type-scale', 'Medium'], ['overflow-x', 'High'], ['broken-link', 'High']].map(([rule, severity]) => ({ rule, severity, page: url, evidence: 'x', status: 'open' })) };
const said = Object.fromEntries(Object.entries(GROUPS).map(([k, [title]]) => [k, `Looked through ${title.toLowerCase()}. Weakest: ${k}`]));
const answers = (over = {}) => ({ confirm: '3', merge: ['1-2'], drop: [{ id: '4', why: 'Served by another app' }], answers: said, findings: [{ severity: 'Low', title: 'No skip link', evidence: 'None', fix: 'Add one', tests: ['A11-01'] }], ...over });

test('every judged test is in one group of twelve at most, and every rule has a plain title', () => {
  const all = Object.values(GROUPS).flatMap(([, ids]) => ids);
  assert.deepEqual(ungrouped(), []);
  assert.equal(new Set(all).size, all.length);
  assert.ok(Object.values(GROUPS).every(([, ids]) => ids.length <= 12));
  assert.deepEqual(Object.keys(RULES).filter((r) => titleOf(r, null) === null || titleOf(r, '').length > 60), []);
});

test('short answers give the same result for every test as the long way', () => {
  const { report, errors } = apply(drafts(), answers());
  assert.deepEqual(errors, []);
  assert.deepEqual(check(report, undefined, measured), []);
  const long = { ...drafts(), todo: undefined, dropped: [{ test: 'broken-link', why: 'Served by another app' }], results: Object.fromEntries(judged.filter((id) => id !== 'A11-01').map((id) => [id, `Looked at ${id}`])) };
  long.findings = [{ ...draft('1', 'tiny-text'), tests: ['tiny-text', 'type-scale'] }, draft('3', 'overflow-x', 'High'), { ...draft('5', 'A11-01') }].map(({ draft: _, also, ...f }) => f);
  const status = (r) => results(r, measured).map((t) => `${t.id} ${t.status}`);
  assert.deepEqual(status(report), status(long));
  assert.equal(report.findings.at(-1).id, '5');
});

test('a group answer never hides a failed test, and every draft needs a decision', () => {
  const { report } = apply(drafts(), answers({ answers: { ...said, 'POL-06': 'Logos are sharp at 2x' } })), rows = Object.fromEntries(results(report, measured).map((t) => [t.id, t]));
  assert.equal(rows['A11-01'].status, 'fail');
  assert.equal(rows['POL-06'].note, 'Logos are sharp at 2x');
  assert.match(check(apply(drafts(), answers({ confirm: '' })).report, undefined, measured).join(), /finding 3: still a draft/);
  const { keyboard, ...less } = said;
  assert.match(check(apply(drafts(), answers({ answers: less })).report, undefined, measured).join(), /tests without a result \(7\).*A11-05/);
  assert.match(check(apply(drafts(), answers({ answers: { ...said, words: 'Fine' } })).report, undefined, measured).join(), /does not say what you saw/);
  assert.deepEqual(apply(drafts(), answers({ confirm: 'all', oops: 1 })).errors, ['answers.json: unknown key "oops"', 'confirm: there is no draft all']);
  assert.deepEqual(numbers('1-3, 7'), ['1', '2', '3', '7']);
});
