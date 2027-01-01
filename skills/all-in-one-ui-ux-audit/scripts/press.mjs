#!/usr/bin/env node
// Press every button on each page, in each browser, and list the ones that do nothing or cause an error.
// Test sites only. Requests that could change data (anything but GET, HEAD and OPTIONS) are blocked and listed.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { LOCAL, TRACKER, UNSAFE, address, clearWay, fromMemory, helpers, memoryFor, pool, settle, visit } from './shared.mjs';

export { LOCAL, visit };
const MAX = 400;

export function parseArgs(argv) {
  const opts = { urls: [], browsers: ['chromium', 'firefox', 'webkit'], width: 1440, hosts: [], out: 'audit-report' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i], next = () => { if (argv[i + 1] === undefined) throw new Error(`${a} needs a value`); return argv[++i]; };
    if (a === '--out') opts.out = next();
    else if (a === '--browsers') opts.browsers = next().split(',');
    else if (a === '--width') opts.width = Number(next());
    else if (a === '--resume') opts.resume = true;
    else if (a === '--parallel') opts.parallel = Number(next());
    else if (a === '--test-site') opts.hosts.push(next());
    else if (a.startsWith('--')) throw new Error(`unknown option ${a}`);
    else opts.urls.push(a);
  }
  if (!opts.urls.length) throw new Error('give at least one URL');
  opts.urls = [...new Set(opts.urls.map(address))];
  for (const u of opts.urls) {
    const host = new URL(u).hostname;
    if (!LOCAL.test(host) && !opts.hosts.includes(host)) throw new Error(`${host} is not local. Pass --test-site ${host} only if the user named it as a test site.`);
  }
  return opts;
}

// Runs inside the page: the next button that has not been pressed, found by its place in the page.
function nextButton(pressed) {
  const { every, seen, path, label } = window.__audit, modal = every('dialog[open]').findLast((d) => d.matches(':modal'));
  for (const el of every('button, [role=button], input[type=button], summary', modal ?? document.body)) {
    const key = `${path(el)}|${el.id}`;
    if (pressed.includes(key) || el.disabled || el.getAttribute('aria-disabled') === 'true') continue;
    if (!seen(el) || el.closest('[inert]')) continue;
    every('[data-audit-press]').forEach((e) => e.removeAttribute('data-audit-press'));
    el.setAttribute('data-audit-press', '');
    const on = ['aria-pressed', 'aria-selected', 'aria-current'].some((a) => !['false', null].includes(el.getAttribute(a)));
    return { key, label: label(el), on, submit: el.type === 'submit' && !!el.form };
  }
  return null;
}

// Which parts of the page change from now on. The button itself counts apart: only the press can change it.
const watch = () => {
  const { every, path, holds, label } = window.__audit, button = every('[data-audit-press]')[0], places = new Set();
  // A ripple inside the button is not an answer. New words, a new state or a new look that stays is.
  const sign = () => (button ? [label(button), button.className, button.disabled, ...[...button.attributes].filter((a) => a.name.startsWith('aria-')).map((a) => a.value)].join('|') : ''), was = sign();
  window.__press = { focus: document.activeElement };
  const seen = new MutationObserver((list) => {
    for (const m of list) {
      if (m.attributeName === 'data-audit-press') continue;
      const el = m.target.nodeType === 1 ? m.target : m.target.parentElement;
      if (!el) continue;
      if (!(button && holds(button, el)) && places.size < 300) places.add(el === document.body || el === document.documentElement ? el.tagName : path(el));
    }
  });
  seen.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true });
  window.__press.stop = () => { seen.disconnect(); return { own: sign() !== was, places: [...places] }; };
};
const state = () => `${location.href}|${Math.round(scrollY)}|${document.querySelectorAll('dialog[open]').length}`;
// The pressed button taking focus is not a reaction. Focus moving somewhere else is.
const focusMoved = () => { const a = document.activeElement; return a !== document.body && a !== window.__press?.focus && !a.matches('[data-audit-press]'); };

export async function press(opts) {
  const playwright = await import('playwright');
  mkdirSync(opts.out, { recursive: true });
  const file = join(opts.out, 'press.json');
  // Saved after every page, so a stopped run can go on with --resume.
  const results = opts.resume && existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).filter((r) => !r.error) : [];
  const save = () => writeFileSync(file, JSON.stringify(results, null, 2));
  await pool(opts.browsers, opts.parallel ?? 2, async (name) => {
    if (opts.urls.every((url) => results.some((r) => r.browser === name && r.url === url))) return;
    let browser;
    try { browser = await playwright[name].launch(); } catch (e) {
      results.push({ browser: name, error: `could not start: ${e.message.split('\n')[0]}`, pressed: [] });
      return;
    }
    for (const url of opts.urls) {
      if (results.some((r) => r.browser === name && r.url === url)) continue;
      const context = await browser.newContext({ viewport: { width: opts.width, height: 900 }, reducedMotion: 'reduce' });
      await context.addInitScript(helpers);
      const blocked = [], errors = [], requests = [];
      const store = memoryFor(name);
      await context.route('**/*', (route) => {
        const r = route.request();
        if (['GET', 'HEAD', 'OPTIONS'].includes(r.method())) return fromMemory(route, store);
        blocked.push(`${r.method()} ${r.url()}`);
        return route.abort();
      });
      const page = await context.newPage();
      page.on('pageerror', (e) => errors.push(e.message.slice(0, 200)));
      page.on('request', (r) => { if (r.resourceType() !== 'ping' && !TRACKER.test(new URL(r.url()).host)) requests.push(r.url().split('?')[0]); });
      page.on('dialog', (d) => d.dismiss().catch(() => {}));
      let popups = 0;
      context.on('page', (p) => { if (p !== page) { popups++; p.close().catch(() => {}); } });
      // Press the marked button once and see whether anything happens because of it. A page that moves by itself would
      // make every dead button look alive, so what also changes without a press does not count.
      const tryPress = async () => {
        const target = page.locator('[data-audit-press]').first();
        await target.scrollIntoViewIfNeeded({ timeout: 2000 });
        const counts = [popups, requests.length], from = await page.evaluate(state);
        await page.evaluate(watch);
        await target.click({ timeout: 3000 });
        await page.waitForTimeout(350);
        const moved = page.url().split('#')[0] !== home;
        if (moved || popups > counts[0] || (await page.evaluate(focusMoved)) || (await page.evaluate(state)) !== from) return { reacted: true, moved };
        const { own, places } = await page.evaluate(() => window.__press?.stop() ?? { own: true, places: [] }), asked = requests.slice(counts[1]);
        if (own) return { reacted: true, moved };
        if (!places.length && !asked.length) return { reacted: false, moved };
        const before = requests.length;
        await page.evaluate(watch);
        await page.waitForTimeout(600);
        const idle = await page.evaluate(() => window.__press?.stop() ?? { places: [] }), alone = new Set([...idle.places, ...restless]), same = requests.slice(0, counts[1]).concat(requests.slice(before));
        for (const p of idle.places) restless.add(p);
        return { reacted: places.some((p) => !alone.has(p)) || asked.some((u) => !same.includes(u)), moved };
      };
      let pause = 0, home = url;
      const restless = new Set(), open = async () => {
        await visit(page, url, pause ? 4000 : undefined);
        if (!pause) { const t = Date.now(); await settle(page); pause = Math.min(3000, Math.max(500, Date.now() - t)); } else await page.waitForTimeout(Math.min(pause, 700));
        await clearWay(page);
        // A page may send its visitors on, such as from / to /en. That is where the buttons are.
        home = page.url().split('#')[0];
      };
      const record = { browser: name, url, at: new Date().toISOString(), pressed: [], skipped: [], blocked, loadErrors: 0, capped: false };
      results.push(record);
      try {
        await open();
        record.loadErrors = errors.length;
        const done = [];
        let reloads = 0, phone = false;
        while (done.length < MAX) {
          let b = await page.evaluate(nextButton, done);
          // Nothing left in this state: a dialog may still be open over the page, so start fresh once per press that changed it.
          if (!b && reloads < 2) { reloads++; await open(); b = await page.evaluate(nextButton, done); }
          // Then the buttons that only a phone shows, such as the one for the menu.
          if (!b && !phone) { phone = true; reloads = 0; await page.setViewportSize({ width: 375, height: 667 }); await open(); b = await page.evaluate(nextButton, done); }
          if (!b) break;
          done.push(b.key);
          if (UNSAFE.test(b.label) || b.submit) { record.skipped.push({ label: b.label, why: b.submit ? 'submits a form' : 'unsafe label' }); continue; }
          const before = { errors: errors.length, blocked: blocked.length };
          const row = { label: b.label, result: 'ok', ...(phone ? { phone } : {}) };
          try {
            const { reacted, moved } = await tryPress();
            if (!reacted && !b.on) row.result = 'nothing happened';
            // Pressed by keyboard, a button that removes itself leaves the visitor nowhere.
            else if (!moved && name === 'chromium' && await page.evaluate(() => { const { every, seen } = window.__audit, el = every('[data-audit-press]')[0]; return (!el || !seen(el)) && (!document.activeElement || document.activeElement === document.body); }).catch(() => false)) row.lostFocus = true;
            if (moved) { reloads = 0; await open(); }
          } catch (e) {
            // Say what is in the way: a hidden control that can still take focus is a real problem, a closed menu is not.
            const cover = e.message.match(/<([^>]{1,80})[^>]*>[^\n]*intercepts pointer events/)?.[1];
            row.result = `could not press: ${cover ? `covered by <${cover}>` : 'it moved or was hidden'}`;
            await page.keyboard.press('Escape').catch(() => {});
          }
          if (errors.length > before.errors) row.result = `error: ${errors.at(-1)}`;
          if (blocked.length > before.blocked) row.blocked = blocked.at(-1);
          // An earlier press may have caused this. Only what also fails on a fresh page is worth reporting.
          if (row.result !== 'ok' && !row.result.startsWith('error')) {
            await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); }).catch(() => {});
            await context.clearCookies();
            await open();
            const again = await page.evaluate(nextButton, done.filter((k) => k !== b.key));
            if (again?.key !== b.key) row.result += ' (only visible after another press, check it by hand)';
            else {
              const live = await tryPress().then((t) => t.reacted, () => false);
              if (live) row.result = 'ok';
            }
            await open();
          }
          record.pressed.push(row);
        }
        record.capped = done.length >= MAX;
      } catch (e) { record.error = e.message.split('\n')[0]; }
      await context.close();
      save();
      console.error(`${record.error ? 'fail' : 'ok'} ${name} ${url}: ${record.pressed.length} pressed, ${record.pressed.filter((p) => p.result !== 'ok').length} to check`);
    }
    await browser.close();
  });
  results.sort((a, b) => opts.browsers.indexOf(a.browser) - opts.browsers.indexOf(b.browser) || opts.urls.indexOf(a.url) - opts.urls.indexOf(b.url));
  save();
  return results;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  let opts;
  try { opts = parseArgs(process.argv.slice(2)); } catch (e) {
    console.error(`${e.message}\nusage: press.mjs <url...> [--out dir] [--browsers chromium,firefox,webkit] [--width 1440] [--test-site host] [--resume]`);
    process.exit(2);
  }
  for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143]]) process.once(signal, () => process.exit(code));
  const results = await press(opts);
for (const r of results) { if (r.error) console.log(`${r.browser}\t${r.error}`); for (const p of r.pressed.filter((p) => p.result !== 'ok')) console.log(`${r.browser}${p.phone ? ' phone' : ''}\t${p.label}\t${p.result}`); }
  process.exit(results.some((r) => r.error || r.capped) ? 1 : 0);
}
