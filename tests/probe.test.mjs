import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { probe } from '../skills/all-in-one-ui-ux-audit/scripts/probe.mjs';
import { mergeProbe, sharedParts } from '../skills/all-in-one-ui-ux-audit/scripts/measured.mjs';

async function run(name) {
  const html = readFileSync(new URL(`./fixtures/${name}/index.html`, import.meta.url)), methods = [];
  const server = createServer((req, res) => { methods.push(req.method); res.writeHead(200, { 'content-type': 'text/html' }).end(html); });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const out = mkdtempSync(join(tmpdir(), 'probe-'));
  try {
    const [r] = await probe([`http://127.0.0.1:${server.address().port}/`], out);
    assert.equal(r.error, undefined);
    assert.ok(methods.every((m) => m === 'GET'));
    return { ...r, failed: Object.keys(r.tests).filter((id) => r.tests[id].status === 'fail').sort() };
  } finally { server.close(); rmSync(out, { recursive: true, force: true }); }
}

test('measures planted layout, text and storage problems', async () => {
  const r = await run('probe-site');
  for (const id of ['A11-03', 'CNT-13', 'FLW-05', 'LNK-03', 'RSP-08', 'RSP-15', 'RSP-18', 'STA-14', 'STR-08', 'TYP-07', 'TYP-09', 'TYP-10']) assert.ok(r.failed.includes(id), `${id} should fail`);
  assert.match(r.tests['A11-05'].evidence, /late.*canvas of 300x200px/, 'one late change and a moving drawing');
  assert.match(r.tests['CLR-07'].evidence, /town.*1\.\d+:1/);
  assert.match(r.tests['RSP-15'].evidence, /Resources menu/);
  assert.match(r.tests['TYP-10'].evidence, /2 of 2 number cells/);
});

test('fails nothing on a clean page', async () => {
  const r = await run('clean-site');
  assert.deepEqual(r.failed.map((id) => `${id} ${r.tests[id].evidence}`), []);
});

test('several pages give one result per test, and shared parts are named once', () => {
  const page = (path, tests, facts = {}, parts = {}) => ({ url: `http://a.test${path}`, tests, facts, parts });
  const pass = { status: 'pass', note: 'Fine' };
  const m = mergeProbe([page('/', { 'RSP-05': pass, 'RSP-06': pass, 'RSP-09': pass }), page('/b', { 'RSP-05': { status: 'fail', evidence: 'Too wide' }, 'RSP-06': pass }, { 'RSP-09': 'Below the fold.' })]);
  assert.deepEqual([m.tests['RSP-05'].status, m.tests['RSP-05'].pages, m.tests['RSP-05'].evidence], ['fail', ['/b'], '/b: Too wide']);
  assert.equal(m.tests['RSP-06'].status, 'pass');
  assert.equal(m.tests['RSP-09'], undefined, 'one page was not settled');
  assert.match(m.facts['RSP-09'], /\/b: Below the fold/);
  assert.equal(mergeProbe([page('/', { 'RSP-05': pass }), { url: 'http://a.test/c', error: 'down', tests: {}, facts: {} }]).tests['RSP-05'], undefined, 'a page that was not measured cannot pass');
  assert.deepEqual(sharedParts([page('/', {}, {}, { header: 'x', footer: 'y' }), page('/b', {}, {}, { header: 'x', footer: 'z' })]), [{ part: 'header', pages: ['/', '/b'] }]);
});
