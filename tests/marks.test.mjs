import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { analyze } from '../skills/all-in-one-ui-ux-audit/scripts/analyze.mjs';
import { capture, parseArgs } from '../skills/all-in-one-ui-ux-audit/scripts/capture.mjs';
import { marks } from '../skills/all-in-one-ui-ux-audit/scripts/marks.mjs';
import { starter } from '../skills/all-in-one-ui-ux-audit/scripts/start.mjs';

test('marks each draft problem where it is on the screenshot', async () => {
  const html = '<!doctype html><html lang="en"><title>A</title><body style="margin:0;font:16px Arial"><div style="height:600px"></div><p id="small" style="font-size:8px;width:200px;margin:0 0 0 100px">Too small to read</p></body></html>';
  const server = createServer((req, res) => res.writeHead(200, { 'content-type': 'text/html' }).end(html));
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const dir = mkdtempSync(join(tmpdir(), 'marks-'));
  try {
    const data = await capture(parseArgs([`http://127.0.0.1:${server.address().port}/`, '--widths', '1440', '--out', dir]));
    writeFileSync(join(dir, 'findings.json'), JSON.stringify({ ...analyze(data), pages: data.urls }));
    mkdirSync(join(dir, 'sheets'));
    const { report, checklist } = starter(dir);
    writeFileSync(join(dir, 'report.json'), JSON.stringify(report));
    writeFileSync(join(dir, 'checklist.md'), `${checklist}\n- in \`looked\`: p1-desktop.`);
    const r = await marks(dir), f = JSON.parse(readFileSync(join(dir, 'report.json'), 'utf8')).findings.find((x) => x.tests[0] === 'tiny-text');
    const [x, y, w, h] = f.screenshot.box;
    assert.ok(Math.abs(x - 100) < 3 && Math.abs(y - 600) < 3 && w === 200 && h < 20, JSON.stringify(f.screenshot));
    assert.ok(existsSync(join(dir, 'sheets/drafts-1.png')) && r.made[0] === 'drafts-1');
    assert.match(readFileSync(join(dir, 'checklist.md'), 'utf8'), /`looked`: drafts-1, p1-desktop/);
  } finally { server.close(); rmSync(dir, { recursive: true, force: true }); }
});
