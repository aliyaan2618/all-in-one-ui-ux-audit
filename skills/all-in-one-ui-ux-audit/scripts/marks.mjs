#!/usr/bin/env node
// Find each draft problem on its screenshot, mark it, and put the marked pieces on a few sheets. So nobody has to open,
// crop and measure full pictures to confirm a draft. Run it after report.mjs --start.
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { helpers, settle, visit } from './shared.mjs';

const CELL = { w: 512, h: 330 }, SIDE = 1560, PER = 12;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const size = (file) => { const b = readFileSync(file); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };

// Runs in the page: the elements that the words of a finding name, as boxes on the full-page picture.
const find = (text) => {
  const { every, seen, name, sel, label, spot } = window.__audit, hits = [];
  const axe = text.match(/e\.g\. ([^;]+?)(?:\)|;| is |$)/)?.[1];
  try { const el = axe && document.querySelector(axe); if (el && seen(el)) hits.push([1e4, el]); } catch { /* not a selector */ }
  const quoted = [...text.matchAll(/"([^"]{2,50})"/g)].map((m) => m[1]);
  for (const el of every('*', document.body)) {
    if (!seen(el)) continue;
    const names = [name(el), sel(el)].filter((n) => /[#."]/.test(n) && n.length > 5 && text.includes(n));
    if (names.length) hits.push([Math.max(...names.map((n) => n.length)), el]);
    else if (el.matches('img[src], a[href]') && (el.currentSrc || el.src || el.href).length > 12 && text.includes(el.currentSrc || el.src || el.href)) hits.push([3, el]);
    else if (el.matches('button, a, [role=button], input, summary') && quoted.includes(label(el))) hits.push([2, el]);
  }
  const boxes = [];
  hits.sort((a, b) => b[0] - a[0]);
  for (const [, el] of hits) {
    const r = el.getBoundingClientRect(), box = [r.left + scrollX, r.top + scrollY, r.width, r.height].map(Math.round);
    if (box[2] < 3 || box[3] < 3 || box[0] < 0 || boxes.some((b) => Math.abs(b[0] - box[0]) < 4 && Math.abs(b[1] - box[1]) < 4)) continue;
    boxes.push(box);
    if (boxes.length === 3) break;
  }
  return { boxes, at: hits.length ? spot(hits[0][1]) : '' };
};

// Runs in the page: what stands where, so that a problem marked on the picture by hand gets an exact link too.
const where = () => {
  const { every, seen, spot } = window.__audit;
  return every('h1, h2, h3, h4, p, button, a, label, input, summary, img, td, li, [id]', document.body).filter(seen).slice(0, 700).map((el) => { const r = el.getBoundingClientRect(); return [Math.round(r.left + scrollX), Math.round(r.top + scrollY), Math.round(r.width), Math.round(r.height), spot(el)]; }).filter((p) => p[2] > 2 && p[3] > 2 && p[4]);
};

export async function marks(dir) {
  const report = JSON.parse(readFileSync(join(dir, 'report.json'), 'utf8')), data = JSON.parse(readFileSync(join(dir, 'styles.json'), 'utf8'));
  const { chromium } = await import('playwright'), browser = await chromium.launch(), pages = new Map(), main = data.pages[0].browser, made = [];
  const at = async (url, width) => {
    const key = `${url}|${width}`;
    if (!pages.has(key)) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, bypassCSP: true, reducedMotion: 'reduce', ...(width < 768 ? { isMobile: true, hasTouch: true } : {}) }), page = await context.newPage();
      await context.addInitScript(helpers);
      pages.set(key, await visit(page, url).then(() => settle(page)).then(() => page, () => null));
    }
    return pages.get(key);
  };
  const cells = [], point = (f, url, at) => { if (at && [f.link].flat().length === 1) f.link = [{ label: 'Page', url: url.split('#')[0] + at }]; };
  try {
    const places = [];
    for (const p of data.pages.filter((p) => p.browser === main && [375, 1440].includes(p.width))) { const page = await at(p.url, p.width); if (page) places.push({ url: p.url, width: p.width, screenshot: p.screenshot, list: await page.evaluate(where).catch(() => []) }); }
    writeFileSync(join(dir, 'places.json'), JSON.stringify(places));
    for (const f of report.findings.filter((f) => f.draft)) {
      const shot = typeof f.screenshot === 'string' ? f.screenshot : f.screenshot?.file;
      // A picture of a print view, an opened window or a broken state shows the problem as it is.
      const text = [f.evidence, ...(f.also ?? [])].join(' ; '), own = data.pages.filter((p) => p.browser === main && [f.page].flat().some((x) => x === 'all pages' || x === new URL(p.url).pathname));
      const said = Number(f.evidence.match(/(\d{3,4})(?:px|x\d)/)?.[1]), wanted = own.some((p) => p.width === said) ? said : [f.width ?? []].flat().includes(1440) || ![f.width ?? []].flat().length ? 1440 : [f.width].flat().at(-1);
      const home = own.filter((p) => existsSync(join(dir, p.screenshot))).toSorted((a, b) => Math.abs(a.width - wanted) - Math.abs(b.width - wanted))[0], page = home && await at(home.url, home.width);
      const got = (page && await page.evaluate(find, text).catch(() => null)) || { boxes: [], at: '' }, boxes = got.boxes;
      if (home) point(f, home.url, got.at);
      if (shot && !/\/(chromium|firefox|webkit)-p\d+-\d+\.png$/.test(shot)) { cells.push({ f, file: shot, boxes: [] }); continue; }
      const [w, h] = home ? size(join(dir, home.screenshot)) : [0, 0], inside = boxes.filter((b) => b[0] + b[2] <= w + 2 && b[1] + b[3] <= h + 2);
      if (!inside.length) continue;
      f.screenshot = { file: home.screenshot, box: inside.length > 1 ? inside : inside[0] };
      cells.push({ f, file: home.screenshot, boxes: inside });
    }
    const page = await browser.newPage({ viewport: { width: SIDE, height: SIDE } }), temporary = join(dir, '.marks.html');
    for (let k = 0; k * PER < cells.length; k++) {
      const html = cells.slice(k * PER, k * PER + PER).map(({ f, file, boxes }) => {
        const [w, h] = size(join(dir, file)), b = boxes[0] ?? [0, 0, w, Math.min(h, w * 0.65)], span = Math.min(w, Math.max(b[2] + 120, boxes.length ? 420 : w)), scale = CELL.w / span, tall = CELL.h / scale;
        const x = Math.max(0, Math.min(w - span, b[0] + b[2] / 2 - span / 2)), y = Math.max(0, Math.min(Math.max(0, h - tall), b[1] + Math.min(b[3], tall) / 2 - tall / 2));
        return `<figure><figcaption>${esc(`${f.id} ${f.severity[0]} ${f.tests[0]}: ${f.title.replace(/^Fails: /, '')}`)}</figcaption><div><img src="${esc(encodeURI(file))}" style="width:${w * scale}px;left:${-x * scale}px;top:${-y * scale}px">${boxes.map((q) => `<i style="left:${(q[0] - x) * scale - 3}px;top:${(q[1] - y) * scale - 3}px;width:${q[2] * scale}px;height:${q[3] * scale}px"></i>`).join('')}</div></figure>`;
      }).join('');
      writeFileSync(temporary, `<!DOCTYPE html><meta charset="utf-8"><style>body{margin:0;display:flex;flex-wrap:wrap;gap:12px;width:${SIDE}px;background:#777;font:600 12px/22px sans-serif}figure{margin:0;width:${CELL.w}px}figcaption{height:22px;padding:0 6px;background:#111;color:#fff;white-space:nowrap;overflow:hidden}div{position:relative;height:${CELL.h}px;overflow:hidden;background:#fff}img{position:absolute;max-width:none}i{position:absolute;border:3px solid #d92d20}</style>${html}`);
      await page.goto(pathToFileURL(temporary).href, { waitUntil: 'load' });
      const height = Math.min(SIDE, await page.evaluate(() => Math.ceil(document.body.getBoundingClientRect().height)));
      await page.screenshot({ path: join(dir, 'sheets', `drafts-${k + 1}.png`), clip: { x: 0, y: 0, width: SIDE, height } });
      made.push(`drafts-${k + 1}`);
    }
    rmSync(temporary, { force: true });
  } finally { await browser.close(); }
  writeFileSync(join(dir, 'report.json'), JSON.stringify(report, null, 2));
  const list = join(dir, 'checklist.md');
  if (made.length && existsSync(list)) writeFileSync(list, readFileSync(list, 'utf8').replace('in `looked`: ', `in \`looked\`: ${made.join(', ')}, `));
  return { closed: [...pages].filter(([, p]) => !p).map(([k]) => k.split('|')[0]), made, marked: cells.length, drafts: report.findings.filter((f) => f.draft).length };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const dir = process.argv[2];
  if (!dir || !existsSync(join(dir, 'report.json'))) { console.error('usage: marks.mjs <report-dir>   (run it after report.mjs --start)'); process.exit(2); }
  const r = await marks(dir);
  console.log(`${r.marked} of ${r.drafts} drafts are marked on: ${r.made.map((m) => `sheets/${m}.png`).join(', ') || 'no sheet'}. The boxes are already in report.json.${r.closed.length ? ` Could not open: ${[...new Set(r.closed)].join(', ')}` : ''}`);
  process.exit(r.closed.length ? 1 : 0);
}
