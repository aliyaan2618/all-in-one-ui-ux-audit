import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { baseDomain } from '../skills/all-in-one-ui-ux-audit/scripts/capture.mjs';
import { modes } from '../skills/all-in-one-ui-ux-audit/scripts/modes.mjs';

test('finds blocked-storage failures and covered focus', async () => {
  const html = readFileSync(new URL('./fixtures/modes-site/index.html', import.meta.url));
  const server = createServer((req, res) => res.writeHead(200, { 'content-type': 'text/html' }).end(html));
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const out = mkdtempSync(join(tmpdir(), 'modes-'));
  try {
    const [r] = await modes([`http://127.0.0.1:${server.address().port}/`], out);
    assert.equal(r.normalErrors, 0);
    assert.ok(r.storageBlocked.broken && r.storageBlocked.errors.length === 1);
    assert.deepEqual(r.focus.covered.map((c) => c.control), ['Hidden link']);
    assert.ok(Object.values(r.screenshots).length === 6 && Object.values(r.screenshots).every((f) => existsSync(join(out, f))));
  } finally {
    server.close();
    rmSync(out, { recursive: true, force: true });
  }
});

test("a site's own hosts share its base domain", () => {
  assert.equal(baseDomain('static.example.com'), 'example.com');
  assert.equal(baseDomain('www.example.co.uk'), 'example.co.uk');
  assert.equal(baseDomain('127.0.0.1'), '127.0.0.1');
});
