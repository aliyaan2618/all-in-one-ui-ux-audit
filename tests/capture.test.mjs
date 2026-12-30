import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { capture, parseArgs } from '../skills/all-in-one-ui-ux-audit/scripts/capture.mjs';
import { analyze, contrast, family, passingColor, parseColor } from '../skills/all-in-one-ui-ux-audit/scripts/analyze.mjs';

async function audit(site) {
  const root = new URL(`./fixtures/${site}/`, import.meta.url);
  const server = createServer((req, res) => {
    const file = new URL('.' + (req.url === '/' ? '/index.html' : req.url), root);
    if (!existsSync(file)) return res.writeHead(404).end('not found');
    res.writeHead(200, { 'content-type': 'text/html' }).end(readFileSync(file));
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const out = mkdtempSync(join(tmpdir(), 'audit-'));
  try {
    const data = await capture(parseArgs([`http://127.0.0.1:${server.address().port}/`, '--widths', '375,1280', '--out', out]));
    assert.deepEqual(data.failures, []);
    return analyze(data).findings;
  } finally {
    server.close();
    rmSync(out, { recursive: true, force: true });
  }
}

test('finds every planted defect', async () => {
  const rules = new Set((await audit('broken-site')).map((f) => f.rule));
  const expected = [
    'overflow-x', 'clipped-text', 'target-size', 'tiny-text', 'broken-image', 'no-viewport-meta', 'no-title',
    'no-lang', 'duplicate-id', 'placeholder-text', 'broken-anchor', 'broken-link', 'heading-skip',
    'console-error', 'failed-request', 'axe-color-contrast', 'axe-image-alt', 'no-focus-style',
    'no-hover-style', 'too-many-fonts',
  ];
  assert.deepEqual(expected.filter((r) => !rules.has(r)), []);
});

test('reports nothing on a clean page', async () => {
  assert.deepEqual((await audit('clean-site')).map((f) => `${f.rule}: ${f.evidence}`), []);
});

test('suggests a color that passes contrast', () => {
  const white = parseColor('#fff');
  const better = passingColor(parseColor('#999'), white, 4.5);
  assert.ok(contrast(parseColor(better), white) >= 4.5);
});

test('rejects bad arguments', () => {
  assert.throws(() => parseArgs([]), /at least one URL/);
  assert.throws(() => parseArgs(['http://x', '--nope']), /unknown option/);
});

test('normalizes generated font names', () => {
  assert.equal(family('__Inter_4d2437, sans-serif'), 'Inter');
  assert.equal(family('__Poppins_Fallback_e66099'), 'Poppins');
});
