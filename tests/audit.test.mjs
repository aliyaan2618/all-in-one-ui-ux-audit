import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { groups, steps } from '../skills/all-in-one-ui-ux-audit/scripts/audit.mjs';

const { power } = await import('../skills/all-in-one-ui-ux-audit/scripts/shared.mjs');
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

test('nothing starts without approval, and the plan names the four facts', () => {
  const script = fileURLToPath(new URL('../skills/all-in-one-ui-ux-audit/scripts/audit.mjs', import.meta.url)), ask = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
  const local = ask('http://localhost:9/', '--out', 'no-such-folder', '--parallel', '2');
  assert.equal(local.status, 3);
  for (const text of [/NOT STARTED/, /- Time: about/, /- Tokens: about/, /- Browsers at the same time: up to 2/, /- Claude cloud: no, the site exists only/]) assert.match(local.stdout, text);
  assert.ok(!existsSync('no-such-folder'));
  assert.match(ask(...Array.from({ length: 30 }, (_, i) => `https://example.com/${i}`)).stdout, /Claude cloud: yes/);
});

test('the parts together are the whole audit, and never more browsers than allowed', () => {
  const all = steps(['http://localhost:3000/', '--out', 'no-such-folder']);
  assert.deepEqual(names(steps(['http://localhost:3000/', '--out', 'no-such-folder', '--part', 'look'])), ['capture.mjs', 'analyze.mjs', 'sheets.mjs', 'report.mjs']);
  assert.throws(() => steps(['http://localhost:3000/', '--out', 'no-such-folder', '--part', 'rest']), /holds no pages yet/);
  const cost = { 'modes.mjs': 1, 'probe.mjs': 1, 'press.mjs': 2, 'interact.mjs': 2 };
  for (const n of [1, 2, 3, 4]) for (const g of groups(all.list, n)) { assert.ok(g.length === 1 || g.reduce((sum, [s]) => sum + cost[s], 0) <= n); if (g.some(([s]) => s === 'quality.mjs')) assert.equal(g.length, 1, 'speed is measured alone'); }
  const small = { cores: 8, total: 31, free: 11, system: 'linux' };
  assert.deepEqual([power(small), power({ ...small, cores: 16, free: 20 }), power({ ...small, cores: 16, free: 2 }), power({ ...small, cores: 2 })], [2, 4, 2, 1]);
});
