#!/usr/bin/env node
// Look at each page in the conditions capture.mjs does not cover: print, forced colors, 200% text, right-to-left,
// landscape phone, blocked storage, and what covers the focused control. It never clicks, types or submits.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { pathToFileURL } from 'node:url';

// Which focused controls are hidden behind something else, pressing Tab from the top of the page.
async function coveredFocus(page, max = 400) {
  const covered = new Map(), seen = new Set();
  let stops = 0;
  for (; stops < max; stops++) {
    await page.keyboard.press('Tab');
    await page.waitForTimeout(30);
    const r = await page.evaluate(() => {
      const a = document.activeElement;
      if (!a || a === document.body) return null;
      a.__stop ??= Math.random();
      const b = a.getBoundingClientRect(), label = (a.getAttribute('aria-label') || a.textContent || a.tagName).trim().replace(/\s+/g, ' ').slice(0, 50);
      if (!b.width || !b.height) return { id: a.__stop };
      const points = [[b.left + b.width / 2, b.top + b.height / 2], [b.left + 3, b.top + 3], [b.right - 3, b.bottom - 3]].filter(([x, y]) => x >= 0 && y >= 0 && x < innerWidth && y < innerHeight);
      const tops = points.map(([x, y]) => document.elementFromPoint(x, y)).filter((t) => t && !a.contains(t) && !t.contains(a) && !a.closest('label')?.contains(t));
      if (!points.length || tops.length < points.length) return { id: a.__stop };
      const by = tops[0].closest('[class*=fixed], [class*=sticky], [role=dialog], header, nav') ?? tops[0];
      return { id: a.__stop, label, by: `<${by.tagName.toLowerCase()}> "${(by.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 40)}"` };
    }).catch(() => null);
    if (!r) continue;
    if (seen.has(r.id)) break;
    seen.add(r.id);
    if (r.label) covered.set(r.label, r.by);
  }
  return { stops, complete: stops < max, covered: [...covered].map(([control, by]) => ({ control, by })) };
}

export async function modes(urls, out, resume = false) {
  const { chromium } = await import('playwright');
  mkdirSync(join(out, 'screenshots'), { recursive: true });
  const file = join(out, 'modes.json'), saved = resume && existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).filter((r) => r.focus) : [];
  const browser = await chromium.launch(), results = [];
  try {
    for (const [index, url] of urls.entries()) {
      const kept = saved.find((s) => s.url === url);
      if (kept) { results.push(kept); continue; }
      const r = { url, screenshots: {} };
      results.push(r);
      const visit = async (options = {}, script) => {
        const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...options });
        if (script) await context.addInitScript(script);
        const page = await context.newPage(), errors = [];
        page.on('pageerror', (e) => errors.push(e.message.slice(0, 200)));
        await page.goto(url, { waitUntil: 'load', timeout: 60000 });
        await page.waitForTimeout(800);
        return { page, errors, close: () => context.close() };
      };
      const shot = async (page, name, fullPage = true) => {
        const file = posix.join('screenshots', `mode-p${index + 1}-${name}.png`);
        await page.screenshot({ path: join(out, file), fullPage, animations: 'disabled' });
        r.screenshots[name] = file;
      };
      const extra = (page) => page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth));

      let v = await visit();
      r.normalErrors = v.errors.length;
      const words = await v.page.evaluate(() => document.body.innerText.length);
      await v.page.emulateMedia({ media: 'print' });
      await shot(v.page, 'print');
      await v.page.emulateMedia({ media: 'screen', forcedColors: 'active' });
      await shot(v.page, 'forced-colors');
      await v.page.emulateMedia({ forcedColors: 'none' });
      const before = await extra(v.page);
      await v.page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
      await v.page.waitForTimeout(300);
      r.textOverflow = (await extra(v.page)) - before;
      await shot(v.page, 'text-200');
      await v.page.evaluate(() => { document.documentElement.style.fontSize = ''; document.documentElement.dir = 'rtl'; });
      await v.page.waitForTimeout(300);
      r.rtlOverflow = (await extra(v.page)) - before;
      await shot(v.page, 'rtl');
      await v.close();

      v = await visit({ viewport: { width: 667, height: 375 }, isMobile: true, hasTouch: true });
      r.landscapeOverflow = await extra(v.page);
      await shot(v.page, 'landscape', false);
      await v.close();

      // What browsers do when the visitor blocks all cookies and site data.
      v = await visit({}, () => {
        for (const name of ['localStorage', 'sessionStorage']) Object.defineProperty(window, name, { get() { throw new DOMException('Access is denied for this document.', 'SecurityError'); } });
      });
      const left = await v.page.evaluate(() => document.body.innerText.length);
      r.storageBlocked = { errors: v.errors, textLeft: `${Math.round((left / Math.max(1, words)) * 100)}%`, broken: left < words / 2 };
      await shot(v.page, 'storage-blocked', false);
      await v.close();

      v = await visit();
      r.focus = await coveredFocus(v.page);
      await v.close();
      writeFileSync(file, JSON.stringify(results, null, 2));
      console.error(`ok ${url}`);
    }
  } finally {
    await browser.close();
  }
  writeFileSync(file, JSON.stringify(results, null, 2));
  return results;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const resume = process.argv.includes('--resume'), args = process.argv.slice(2).filter((a) => a !== '--resume'), at = args.indexOf('--out'), out = at < 0 ? 'audit-report' : args[at + 1];
  const urls = args.filter((a, i) => a !== '--out' && (at < 0 || i !== at + 1));
  if (!urls.length || !out || urls.some((u) => u.startsWith('--'))) {
    console.error('usage: modes.mjs <url...> [--out dir] [--resume]');
    process.exit(2);
  }
  for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143]]) process.once(signal, () => process.exit(code));
  for (const r of await modes(urls, out, resume)) {
    console.log(`${r.url}
  200% text adds ${r.textOverflow}px sideways, right-to-left ${r.rtlOverflow}px, landscape phone ${r.landscapeOverflow}px
  storage blocked: ${r.storageBlocked.broken ? 'THE PAGE BREAKS' : r.storageBlocked.errors.length > r.normalErrors ? 'SCRIPTS FAIL, check the screenshot. A production build may show an empty or error page' : 'works'}${r.storageBlocked.errors.length > r.normalErrors ? `\n    ${r.storageBlocked.errors[0]}` : ''}
  focus: ${r.focus.stops} Tab presses${r.focus.complete ? '' : ' (stopped at the limit)'}, ${r.focus.covered.length} covered${r.focus.covered.map((c) => `\n    "${c.control}" by ${c.by}`).join('')}
  look at: ${Object.values(r.screenshots).join(', ')}`);
  }
}
