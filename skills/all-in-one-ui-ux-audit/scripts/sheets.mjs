#!/usr/bin/env node
// Put many screenshots into a few labeled images, so the agent sees the whole page without opening every file.
// Each label names the full screenshot, for a closer look when something seems wrong.
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

// Larger images are scaled down before the agent sees them, so this is the most that pays off.
const SIDE = 1560, GAP = 12, LABEL = 22;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const size = (file) => { const b = readFileSync(file); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };

// Cells of equal width. Each shows one screenshot from pixel `from` down, as far as the cell reaches.
const sheet = (cells, columns, rows = 1) => {
  const width = Math.floor((SIDE - GAP * (columns - 1)) / columns), height = Math.floor((SIDE - GAP * (rows - 1)) / rows) - LABEL;
  return { width, height, html: cells.map((c) => `<figure style="width:${width}px"><figcaption>${esc(c.label)}</figcaption><div style="height:${Math.min(height, Math.ceil((c.h - (c.from ?? 0)) * (width / c.w)))}px"><img src="${esc(encodeURI(c.file))}" style="width:${width}px;margin-top:-${Math.round((c.from ?? 0) * (width / c.w))}px"></div></figure>`).join('') };
};
const chunk = (list, n) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));

export function plan(dir) {
  const data = JSON.parse(readFileSync(join(dir, 'styles.json'), 'utf8'));
  const modes = existsSync(join(dir, 'modes.json')) ? JSON.parse(readFileSync(join(dir, 'modes.json'), 'utf8')) : [];
  const tried = existsSync(join(dir, 'interact.json')) ? JSON.parse(readFileSync(join(dir, 'interact.json'), 'utf8')) : [];
  const image = (file, label) => { if (!existsSync(join(dir, file))) return null; const [w, h] = size(join(dir, file)); return { file, w, h, label: `${label} · ${file.split('/').pop()}` }; };
  const urls = [...new Set(data.pages.map((p) => p.url))], main = data.pages[0].browser, sheets = [];
  for (const [i, url] of urls.entries()) {
    const own = data.pages.filter((p) => p.url === url), of = (browser) => own.filter((p) => p.browser === browser).sort((a, b) => a.width - b.width);
    const name = `p${i + 1}`, path = new URL(url).pathname, add = (kind, title, cells, columns, rows) => { const list = cells.filter(Boolean); if (list.length) sheets.push({ name: `${name}-${kind}`, path, title, cells: list, columns, rows }); };
    // The whole page in reading order: down the first column, then the next.
    const slices = (shot, columns, kind, title) => {
      if (!shot) return;
      const full = image(shot.screenshot, `${shot.width}px`), width = Math.floor((SIDE - GAP * (columns - 1)) / columns), step = Math.floor((SIDE - LABEL) / (width / full.w));
      const parts = Array.from({ length: Math.ceil(full.h / step) }, (_, k) => ({ ...full, from: k * step, label: `${shot.width}px, from ${k * step}px · ${shot.screenshot.split('/').pop()}` }));
      chunk(parts, columns).forEach((group, k, all) => add(`${kind}${all.length > 1 ? `-${k + 1}` : ''}`, title, group, columns));
    };
    const shots = of(main), desktop = shots.find((s) => s.width === 1440) ?? shots.findLast((s) => s.width >= 1024) ?? shots.at(-1), phone = shots.find((s) => s.width === 375) ?? shots.find((s) => s.width < 768);
    slices(desktop, 2, 'desktop', 'Whole page, desktop');
    if (phone !== desktop) slices(phone, 5, 'phone', 'Whole page, phone');
    const rest = shots.filter((s) => s !== desktop && s !== phone);
    add('widths', 'Top of the page at the other widths', rest.map((s) => { const c = image(s.screenshot, `${s.width}px`), shown = Math.floor((SIDE - LABEL) / (Math.floor((SIDE - GAP * (Math.max(3, rest.length) - 1)) / Math.max(3, rest.length)) / c.w)); return shown < c.h ? { ...c, label: `${s.width}px, top ${Math.round((shown / c.h) * 100)}% only` } : c; }), Math.max(3, rest.length));
    // Small, but enough to see a section that moves, breaks or goes missing in one browser.
    const engines = [...new Set(own.map((p) => p.browser))];
    if (engines.length > 1) {
      const same = engines.map((b) => of(b).find((s) => s.width === desktop.width)).filter(Boolean).map((s) => image(s.screenshot, s.browser));
      const width = Math.floor((SIDE - GAP * 5) / 6), step = Math.floor((SIDE - LABEL) / (width / same[0].w));
      add('browsers', `The same page in ${engines.join(', ')}`, same.flatMap((s) => [s, ...(s.h > step ? [{ ...s, from: step, label: `${s.label}, from ${step}px` }] : [])]), 6);
    }
    const mode = modes.find((m) => m.url === url);
    if (mode) add('modes', 'Print, forced colors, 200% text, right-to-left, landscape, blocked storage', Object.entries(mode.screenshots).map(([k, file]) => image(file, k)), 3, 2);
    const dark = shots.map((s) => s.variants?.dark.screenshot).find(Boolean);
    if (dark) slices({ screenshot: dark, width: desktop.width }, 2, 'dark', 'Dark theme');
    // Windows and menus that only a press brings up. No other picture shows them.
    const opened = tried.filter((t) => t.url === url).flatMap((t) => [...(t.popups?.tested ?? []), ...(t.phone?.tested ?? [])]).filter((t) => t.shot);
    chunk(opened, 9).forEach((group, k, all) => add(`opened${all.length > 1 ? `-${k + 1}` : ''}`, 'Dialogs, menus and popups, opened', group.map((t) => image(t.shot, `${t.phone ? 'phone ' : ''}${t.kind} "${t.label.slice(0, 24)}"`)), 3, 3));
  }
  // On a large site, one look at every page finds the odd one out.
  if (urls.length > 1) {
    const tops = urls.map((url) => data.pages.filter((p) => p.url === url && p.browser === main).sort((a, b) => Math.abs(a.width - 1280) - Math.abs(b.width - 1280))[0]);
    chunk(tops, 15).forEach((group, k) => sheets.push({ name: `all-pages-${k + 1}`, path: 'all pages', title: 'Top of every page', cells: group.map((s) => image(s.screenshot, new URL(s.url).pathname)).filter(Boolean), columns: 5, rows: 3 }));
  }
  return sheets;
}

export async function makeSheets(dir, add = false) {
  const { chromium } = await import('playwright');
  const out = join(dir, 'sheets'), temporary = join(dir, '.sheet.html');
  mkdirSync(out, { recursive: true });
  // With --add, sheets that are there already stay as they are: the agent may be looking at them.
  if (!add) for (const f of readdirSync(out)) if (f.endsWith('.png')) rmSync(join(out, f));
  const browser = await chromium.launch(), made = [];
  try {
    const page = await browser.newPage({ viewport: { width: SIDE, height: SIDE } });
    for (const s of plan(dir)) {
      if (add && existsSync(join(out, `${s.name}.png`))) continue;
      const { html } = sheet(s.cells, s.columns, s.rows);
      writeFileSync(temporary, `<!DOCTYPE html><meta charset="utf-8"><style>body{margin:0;display:flex;flex-wrap:wrap;align-items:flex-start;gap:${GAP}px;width:${SIDE}px;background:#777;font:600 13px/${LABEL}px sans-serif}figure{margin:0;overflow:hidden;background:#fff}figcaption{height:${LABEL}px;padding:0 6px;background:#111;color:#fff;white-space:nowrap;overflow:hidden}div{overflow:hidden}img{display:block}</style>${html}`);
      await page.goto(pathToFileURL(temporary).href, { waitUntil: 'load' });
      const height = Math.min(SIDE, await page.evaluate(() => Math.ceil(document.body.getBoundingClientRect().height)));
      await page.screenshot({ path: join(out, `${s.name}.png`), clip: { x: 0, y: 0, width: SIDE, height } });
      made.push({ file: `sheets/${s.name}.png`, path: s.path, title: s.title });
    }
  } finally {
    rmSync(temporary, { force: true });
    await browser.close();
  }
  return made;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const dir = process.argv[2];
  if (!dir) {
    console.error('usage: sheets.mjs <report-dir> [--add]   (run it after capture.mjs, modes.mjs and interact.mjs)');
    process.exit(2);
  }
  for (const s of await makeSheets(dir, process.argv.includes('--add'))) console.log(`${s.file}\t${s.path}\t${s.title}`);
}
