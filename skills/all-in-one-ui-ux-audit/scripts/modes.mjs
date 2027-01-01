#!/usr/bin/env node
// Look at each page in the conditions capture.mjs does not cover: print, forced colors, 200% text, right-to-left,
// landscape phone, blocked storage, and what covers the focused control. It never clicks, types or submits.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { pathToFileURL } from 'node:url';
import { address, helpers, settle, visit } from './shared.mjs';

// Which focused controls are hidden behind something else or cannot be seen at all, pressing Tab from the top of the page.
export async function coveredFocus(page, max = 500) {
  const covered = new Map(), unseen = new Set(), done = new Set();
  const controls = await page.evaluate(() => window.__audit.stops());
  let stops = 0, complete = false, last = null, stuck = 0;
  for (; stops < max; stops++) {
    await page.keyboard.press('Tab');
    await page.waitForTimeout(30);
    const r = await page.evaluate(() => {
      const { holds, seen, share, label, pinned } = window.__audit;
      let a = document.activeElement;
      while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement;
      if (!a || a === document.body || a.tagName === 'IFRAME') return null;
      a.__stop ??= Math.random();
      const b = a.getBoundingClientRect(), id = a.__stop, name = label(a);
      // A real checkbox under a drawn one is fine: its label is what people see.
      const stands = a.closest('label') ?? (a.labels?.[0]) ?? null, drawn = stands && seen(stands) && stands.getBoundingClientRect().width > 4;
      const off = b.right <= 0 || b.bottom + scrollY <= 0 || b.left >= innerWidth;
      if ((!seen(a) || b.width < 2 || b.height < 2 || off || share(a) < 0.15) && !drawn) return { id, unseen: name };
      if (!b.width || !b.height) return { id };
      const points = [[b.left + b.width / 2, b.top + b.height / 2], [b.left + 3, b.top + 3], [b.right - 3, b.bottom - 3]].filter(([x, y]) => x >= 0 && y >= 0 && x < innerWidth && y < innerHeight);
      const tops = points.map(([x, y]) => document.elementFromPoint(x, y)).filter((t) => t && !holds(a, t) && !holds(t, a) && !(stands && holds(stands, t)));
      if (!points.length || tops.length < points.length) return { id };
      const by = pinned(tops[0]) ?? tops[0].closest('[role=dialog], header, nav') ?? tops[0];
      return { id, label: name, by: `<${by.tagName.toLowerCase()}> "${(by.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 40)}"` };
    }).catch(() => null);
    if (!r) continue;
    // A date field or a player takes several presses. Only coming back to an earlier control means that Tab went all the way round.
    if (r.id === last) { if (++stuck > 40) break; continue; }
    stuck = 0; last = r.id;
    if (done.has(r.id)) { complete = true; break; }
    done.add(r.id);
    if (r.unseen) unseen.add(r.unseen);
    if (r.label) covered.set(r.label, r.by);
  }
  // With no control at all, Tab never comes round, and there is nothing to cover.
  return { stops, controls, reached: done.size, complete: (complete || !controls) && done.size >= controls * 0.85, covered: [...covered].map(([control, by]) => ({ control, by })), unseen: [...unseen] };
}

export async function modes(list, out, resume = false) {
  const urls = [...new Set(list.map(address))];
  const { chromium } = await import('playwright');
  mkdirSync(join(out, 'screenshots'), { recursive: true });
  const file = join(out, 'modes.json'), saved = resume && existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).filter((r) => r.focus && !r.error) : [];
  const browser = await chromium.launch(), results = [];
  try {
    for (const [index, url] of urls.entries()) {
      const kept = saved.find((s) => s.url === url);
      if (kept) { results.push(kept); continue; }
      const r = { url, at: new Date().toISOString(), screenshots: {} };
      results.push(r);
      // One page that fails must not take the others with it.
      try {
      const look = async (options = {}, script) => {
        const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, bypassCSP: true, ...options });
        await context.addInitScript(helpers);
        if (script) await context.addInitScript(script);
        const page = await context.newPage(), errors = [];
        page.on('pageerror', (e) => errors.push(e.message.slice(0, 200)));
        await visit(page, url);
        await settle(page);
        return { page, errors, close: () => context.close() };
      };
      const shot = async (page, name, fullPage = true) => {
        const file = posix.join('screenshots', `mode-p${index + 1}-${name}.png`);
        await page.screenshot({ path: join(out, file), fullPage, animations: 'disabled' });
        r.screenshots[name] = file;
      };
      const extra = (page) => page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth));

      let v = await look();
      r.normalErrors = v.errors.length;
      const words = await v.page.evaluate(() => document.body.innerText.length);
      await v.page.emulateMedia({ media: 'print' });
      await shot(v.page, 'print');
      // What paper loses or repeats: bars that stay on the screen print on every sheet, and closed sections print without their text.
      r.print = await v.page.evaluate(() => {
        const { every, seen, label, name, holds } = window.__audit, bars = every('*', document.body).filter((e) => getComputedStyle(e).position === 'fixed' && seen(e) && e.getBoundingClientRect().height > 20);
        return { rules: [...document.styleSheets].some((s) => { try { return [...s.cssRules].some((x) => x.media && /print/.test(x.media.mediaText)); } catch { return false; } }), bars: bars.filter((b) => !bars.some((o) => o !== b && holds(o, b))).map(name).slice(0, 4), closed: every('main [aria-expanded=false], main details:not([open]) > summary').filter((e) => seen(e) && !e.getAttribute('aria-haspopup')).map(label) };
      });
      await v.page.emulateMedia({ media: 'screen' });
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

      // Switched on before the page loads. Later, the picture would keep the normal colors.
      v = await look({ forcedColors: 'active' });
      await shot(v.page, 'forced-colors');
      await v.close();

      v = await look({ viewport: { width: 667, height: 375 }, isMobile: true, hasTouch: true });
      r.landscapeOverflow = await extra(v.page);
      await shot(v.page, 'landscape', false);
      await v.close();

      // What browsers do when the visitor blocks all cookies and site data.
      v = await look({}, () => {
        for (const name of ['localStorage', 'sessionStorage']) Object.defineProperty(window, name, { get() { throw new DOMException('Access is denied for this document.', 'SecurityError'); } });
      });
      const left = await v.page.evaluate(() => document.body.innerText.length);
      r.storageBlocked = { errors: v.errors, textLeft: `${Math.round((left / Math.max(1, words)) * 100)}%`, broken: left < words / 2 };
      await shot(v.page, 'storage-blocked', false);
      await v.close();

      v = await look();
      r.focus = await coveredFocus(v.page);
      await v.close();
      // The same bars cover far more on a phone.
      v = await look({ viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true });
      const small = await coveredFocus(v.page);
      await v.close();
      r.focus = { stops: r.focus.stops + small.stops, complete: r.focus.complete && small.complete, covered: [...r.focus.covered.map((c) => ({ ...c, width: 1440 })), ...small.covered.map((c) => ({ ...c, width: 375 }))], unseen: [...new Set([...r.focus.unseen, ...small.unseen])], reached: `${r.focus.reached} of ${r.focus.controls} controls at 1440px, ${small.reached} of ${small.controls} at 375px` };
      } catch (e) { r.error = e.message.split('\n')[0]; }
      writeFileSync(file, JSON.stringify(results, null, 2));
      console.error(`${r.error ? `fail ${r.error}` : 'ok'} ${url}`);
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
  const all = await modes(urls, out, resume);
  for (const r of all) {
    if (r.error) { console.log(`${r.url}\n  ${r.error}`); continue; }
    console.log(`${r.url}
  200% text adds ${r.textOverflow}px sideways, right-to-left ${r.rtlOverflow}px, landscape phone ${r.landscapeOverflow}px
  storage blocked: ${r.storageBlocked.broken ? 'THE PAGE BREAKS' : r.storageBlocked.errors.length > r.normalErrors ? 'SCRIPTS FAIL, check the screenshot. A production build may show an empty or error page' : 'works'}${r.storageBlocked.errors.length > r.normalErrors ? `\n    ${r.storageBlocked.errors[0]}` : ''}
  focus: Tab reached ${r.focus.reached}${r.focus.complete ? '' : ' (NOT ALL, test the rest by hand)'}, ${r.focus.covered.length} covered${r.focus.covered.slice(0, 8).map((c) => `\n    ${c.width}px: "${c.control}" by ${c.by}`).join('')}${r.focus.unseen.length ? `\n    invisible but reachable: ${r.focus.unseen.slice(0, 8).join(', ')}` : ''}
  look at: ${Object.values(r.screenshots).join(', ')}`);
  }
  process.exit(all.some((r) => r.error) ? 1 : 0);
}
