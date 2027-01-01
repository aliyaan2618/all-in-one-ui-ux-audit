import test from 'node:test';
import assert from 'node:assert/strict';
import { steps } from '../skills/all-in-one-ui-ux-audit/scripts/audit.mjs';

const names = (r) => r.list.map(([script]) => script);

test('runs every script on localhost, in order', () => {
  const r = steps(['http://localhost:3000/', '--out', 'no-such-folder', '--external-links']);
  assert.deepEqual(names(r), ['capture.mjs', 'analyze.mjs', 'modes.mjs', 'probe.mjs', 'press.mjs', 'interact.mjs', 'quality.mjs', 'sheets.mjs', 'report.mjs', 'marks.mjs']);
  assert.ok(r.list[0].includes('--cross-browser') && r.list[0].includes('--external-links'));
});

test('never presses buttons or fills forms on a live site', () => {
  const live = steps(['https://example.com/', '--out', 'no-such-folder']);
  assert.ok(!names(live).includes('press.mjs') && !names(live).includes('interact.mjs'));
  assert.equal(live.skipped, 1);
  const mixed = steps(['https://example.com/', 'http://localhost:3000/', '--out', 'no-such-folder']);
  for (const [script, ...args] of mixed.list.filter(([s]) => s === 'press.mjs' || s === 'interact.mjs')) assert.ok(!args.includes('https://example.com/'), script);
  assert.ok(names(steps(['https://staging.example.com/', '--test-site', 'staging.example.com'])).includes('interact.mjs'));
});

test('passes on the source and the earlier audit, and leaves out what cannot sign in', () => {
  const r = steps(['http://localhost:3000/', '--out', 'no-such-folder', '--source', 'app/home', '--source', 'components']);
  assert.deepEqual(r.list.find(([s]) => s === 'quality.mjs').slice(-4), ['--source', 'app/home', '--source', 'components']);
  assert.throws(() => steps(['http://localhost:3000/', '--previous', 'no-such-folder']), /holds no finished audit/);
  assert.deepEqual(names(steps(['http://localhost:3000/', '--out', 'no-such-folder', '--storage-state', 'x.json'])), ['capture.mjs', 'analyze.mjs', 'sheets.mjs', 'report.mjs', 'marks.mjs']);
});

test('refuses a run without a URL or a value', () => {
  assert.throws(() => steps([]), /at least one URL/);
  assert.throws(() => steps(['http://localhost/', '--out']), /--out needs a value/);
});
