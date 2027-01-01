import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { interact, summary } from '../skills/all-in-one-ui-ux-audit/scripts/interact.mjs';
import { parseArgs } from '../skills/all-in-one-ui-ux-audit/scripts/press.mjs';

test('tells good dialogs, menus and forms from bad ones, and sends nothing', async () => {
  const html = readFileSync(new URL('./fixtures/interact-site/index.html', import.meta.url)), methods = [];
  const server = createServer((req, res) => { methods.push(req.method); res.writeHead(200, { 'content-type': 'text/html' }).end(html); });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const out = mkdtempSync(join(tmpdir(), 'interact-'));
  try {
    const [r] = await interact(parseArgs([`http://127.0.0.1:${server.address().port}/`, '--browsers', 'chromium', '--out', out]));
    assert.equal(r.error, undefined);
    const popup = Object.fromEntries(r.popups.tested.map((p) => [p.label, p.problems]));
    assert.deepEqual(popup['Good dialog'], []);
    assert.ok(popup['Bad dialog'].includes('focus stays outside when it opens') && popup['Bad dialog'].includes('neither Escape nor a click outside closes it'));
    assert.ok(popup['Plain window'].includes('it covers the page but is not marked as a dialog'), 'a window without a role is still found');
    assert.match(r.hover[0].problems[0], /Escape does not close it/);
    assert.deepEqual(r.popups.left, ['Delete account'], 'dangerous names are left alone and listed');
    const [good, bad, far] = r.forms;
    assert.equal(far.to, 'forms.other.test/join', 'a form that sends to another host is tested too');
    assert.equal(far.seen['server error'], 'Failed');
    assert.deepEqual(good.problems, []);
    assert.equal(good.seen.sent, 1, 'what the page sends by itself does not count');
    for (const p of ['an empty form is sent', 'a double click sends it 2 times', 'no sign that it is being sent', 'server error: nothing is shown']) assert.ok(bad.problems.includes(p), p);
    assert.deepEqual(r.choices, { chosen: ['Cheap only'], address: false, reload: [], back: [] }, 'a choice that reload and Back forget');
    assert.ok(r.refused.hidden.includes('Allow all'), 'a bar that only looks closed still takes the focus');
    assert.ok(methods.every((m) => m === 'GET'));
    assert.match(summary([r]), /dialog "Bad dialog"\tneither Escape nor a click outside closes it\t\[chromium\]/);
  } finally {
    server.close();
    rmSync(out, { recursive: true, force: true });
  }
});

test('stops on an error page instead of testing it', async () => {
  const server = createServer((req, res) => res.writeHead(404, { 'content-type': 'text/html' }).end('<button>Hi</button>'));
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const out = mkdtempSync(join(tmpdir(), 'interact-'));
  try {
    const [r] = await interact(parseArgs([`http://127.0.0.1:${server.address().port}/`, '--browsers', 'chromium', '--out', out]));
    assert.match(r.error, /answered 404, so nothing was tested/);
  } finally {
    server.close();
    rmSync(out, { recursive: true, force: true });
  }
});
