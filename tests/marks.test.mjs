import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { placeOf } from '../skills/all-in-one-ui-ux-audit/scripts/answers.mjs';
import { analyze } from '../skills/all-in-one-ui-ux-audit/scripts/analyze.mjs';
import { capture, parseArgs } from '../skills/all-in-one-ui-ux-audit/scripts/capture.mjs';
import { marks } from '../skills/all-in-one-ui-ux-audit/scripts/marks.mjs';
import { starter } from '../skills/all-in-one-ui-ux-audit/scripts/start.mjs';

const { chromium } = createRequire(new URL('../skills/all-in-one-ui-ux-audit/scripts/package.json', import.meta.url))('playwright');

test('marks each draft problem where it is on the screenshot', async () => {
  const html = '<!doctype html><html lang="en"><title>A</title><body style="margin:0;font:16px Arial"><div style="height:600px"></div><p id="small" style="font-size:8px;width:200px;margin:0 0 0 100px">Too small to read</p><div style="height:900px"></div><p>Prices start at nine dollars a month for teams</p><p style="font-size:9px" class="fine">Taxes are not part of this price</p></body></html>';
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
    const [x, y, w, h] = Array.isArray(f.screenshot.box[0]) ? f.screenshot.box[0] : f.screenshot.box;
    assert.ok(Math.abs(x - 100) < 3 && Math.abs(y - 600) < 3 && w === 200 && h < 20, JSON.stringify(f.screenshot));
    // The link leads to the place itself, and a box marked by hand gets one too.
    assert.match(f.link[0].url, /\/#(small|:~:text=Taxes%20are%20not%20part)$/);
    const places = JSON.parse(readFileSync(join(dir, 'places.json'), 'utf8')), price = places[0].list.find((p) => /Prices/.test(p[4]));
    assert.equal(price[4], '#:~:text=Prices%20start%20at%20nine');
    const own = { screenshot: { file: places[0].screenshot, box: [price[0] + 5, price[1] + 2, 40, 10] } };
    assert.match(placeOf(own, places), /#:~:text=Prices%20start%20at%20nine$/);
    const browser = await chromium.launch(), page = await browser.newPage();
    await page.goto(placeOf(own, places));
    await page.waitForTimeout(400);
    assert.ok(await page.evaluate(() => { const r = [...document.querySelectorAll('p')].find((p) => /Prices/.test(p.textContent)).getBoundingClientRect(); return r.top > 0 && r.bottom < innerHeight; }), 'the browser goes there');
    await browser.close();
    assert.ok(existsSync(join(dir, 'sheets/drafts-1.png')) && r.made[0] === 'drafts-1');
    assert.match(readFileSync(join(dir, 'checklist.md'), 'utf8'), /`looked`: drafts-1, p1-desktop/);
  } finally { server.close(); rmSync(dir, { recursive: true, force: true }); }
});
