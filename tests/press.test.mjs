import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs, press } from '../skills/all-in-one-ui-ux-audit/scripts/press.mjs';

test('presses every button in three browsers and sends no data', async () => {
  const html = readFileSync(new URL('./fixtures/buttons-site/index.html', import.meta.url));
  const methods = [];
  const server = createServer((req, res) => { methods.push(req.method); res.writeHead(200, { 'content-type': 'text/html' }).end(html); });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const out = mkdtempSync(join(tmpdir(), 'press-'));
  try {
    const results = await press(parseArgs([`http://127.0.0.1:${server.address().port}`, '--out', out]));
    assert.equal(results.length, 3);
    for (const r of results) {
      const by = Object.fromEntries(r.pressed.map((p) => [p.label, p]));
      assert.equal(by.Works.result, 'ok', r.browser);
      assert.equal(by.Dead.result, 'nothing happened', r.browser);
      assert.equal(by.Ripple.result, 'nothing happened', `${r.browser}: a ripple is no answer`);
      if (r.browser === 'chromium') assert.ok(by['Goes away'].lostFocus, 'focus falls to the page');
      assert.match(by.Broken.result, /^error/, r.browser);
      assert.match(by.Saves.blocked, /^POST/, r.browser);
      assert.match(by['Inside menu'].result, /^nothing happened \(only visible after/, r.browser);
      assert.equal(by['Already on'].result, 'ok', r.browser);
      assert.deepEqual(r.skipped.map((s) => s.label), ['Delete all', 'Send'], r.browser);
    }
    assert.ok(methods.every((m) => m === 'GET'));
  } finally {
    server.close();
    rmSync(out, { recursive: true, force: true });
  }
});

test('refuses a site that is not a test site', () => {
  assert.throws(() => parseArgs(['https://example.com/']), /not local/);
  assert.equal(parseArgs(['https://staging.example.com/', '--test-site', 'staging.example.com']).urls.length, 1);
});
