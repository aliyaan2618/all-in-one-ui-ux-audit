#!/usr/bin/env node
// Work through dialogs, menus, dropdowns and forms the way a careful tester does, in three browsers, and on a phone.
// Test sites only. What a form sends never leaves the browser: it gets a made-up reply.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { pathToFileURL } from 'node:url';
import { runAxe } from './capture.mjs';
import { parseArgs } from './press.mjs';
import { coveredFocus } from './modes.mjs';
import { REFUSE, TRACKER, UNSAFE, clearWay, fromMemory, helpers, memoryFor, pool, settle, visit } from './shared.mjs';

const OF_A_KIND = 3; // press.mjs presses every button. Here three of the same style are enough.
const MOST = 60;

// Runs in the page: buttons that may open something, with their place and how they look.
const openers = () => {
  const { every, seen, path, label } = window.__audit;
  return every('button, [role=button], summary, [aria-haspopup]:not([aria-haspopup=false]), [popovertarget]')
    .filter((el) => seen(el) && !el.disabled && el.getAttribute('aria-disabled') !== 'true' && !el.closest('[inert]') && !(el.type === 'submit' && el.form))
    // Buttons without any class say nothing about their kind, so each of them counts.
    .map((el) => ({ path: path(el), label: label(el), kind: el.getAttribute('class') ? `${el.tagName}|${el.getAttribute('class')}|${el.parentElement?.getAttribute('class')}` : path(el) }));
};

const pick = (path) => {
  const { every, at, seen, mark } = window.__audit, el = at(path);
  every('[data-audit-press], [data-audit-surface]').forEach((e) => { e.removeAttribute('data-audit-press'); e.removeAttribute('data-audit-surface'); });
  if (!el || !seen(el)) return false;
  el.setAttribute('data-audit-press', '');
  mark();
  return true;
};

// What the press brought up: a window over the page, something floating, or a part of the page. Found by looks, because the worst ones have no role.
const surface = () => {
  const { every, near, holds, fresh, seen, swapped } = window.__audit, opener = every('[data-audit-press]')[0], ROLE = 'dialog, [role=dialog], [role=alertdialog], [aria-modal=true]';
  const el = fresh().find((f) => (f.area > 1500 || f.el.matches(`${ROLE}, [role=menu], [role=listbox]`)) && f.el !== opener && !(opener && holds(opener, f.el)))?.el;
  const expanded = opener?.getAttribute('aria-expanded') ?? (opener?.tagName === 'SUMMARY' ? String(opener.parentElement.open) : null);
  if (!el) return { expanded, kind: null };
  const layer = near(el, (p) => ['fixed', 'absolute'].includes(getComputedStyle(p).position) || p.matches('dialog, [popover]')), r = el.getBoundingClientRect();
  const named = near(el, (p) => p.matches(ROLE)) ?? every(ROLE, el).find(seen) ?? null, covers = !!layer && getComputedStyle(layer).position === 'fixed' && r.width >= innerWidth * 0.95 && r.height >= innerHeight * 0.9;
  (named ?? el).setAttribute('data-audit-surface', '');
  const box = (named ?? el).getBoundingClientRect(), inside = near(named ?? el, (p) => ['auto', 'scroll'].includes(getComputedStyle(p).overflowY)) ?? every('*', named ?? el).some((x) => ['auto', 'scroll'].includes(getComputedStyle(x).overflowY));
  // A button that is marked as the chosen one belongs to a row of tabs or steps.
  const tab = !!opener?.matches('[role=tab], [aria-selected], [aria-current], [aria-pressed]');
  const floating = !!layer && !tab && !(opener && holds(layer, opener)) && !(getComputedStyle(layer).position === 'absolute' && swapped(el));
  return {
    expanded, kind: named || covers ? 'dialog' : floating ? 'popup' : 'section', role: !!named, tells: !!opener && (opener.hasAttribute('aria-expanded') || opener.tagName === 'SUMMARY'),
    fields: every('input, select, textarea', named ?? el).filter((f) => f.type !== 'hidden').length,
    off: floating && !inside && (box.right > innerWidth + 2 || box.left < -2 || (box.bottom > innerHeight + 2 && getComputedStyle(layer).position === 'fixed')), box: [box.left, box.top, box.width, box.height].map(Math.round),
  };
};

const now = () => {
  const { every, holds, seen } = window.__audit, el = every('[data-audit-surface]')[0], opener = every('[data-audit-press]')[0];
  let active = document.activeElement;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
  return { open: !!el && el.isConnected && seen(el) && el.getBoundingClientRect().height > 2, inside: !!el && !!active && holds(el, active), onOpener: !!opener && active === opener, lost: !active || active === document.body, scroll: Math.round(scrollY), url: location.href };
};

async function popups(page, open, { shoot, skip = [], phone = false, listed } = {}) {
  const results = [], kinds = new Map(), known = new Set(skip), left = [], wait = (ms) => page.waitForTimeout(ms);
  let alike = 0, queue = [], round = 0, stopped = null;
  const more = async () => { await open(); const list = (await page.evaluate(openers)).filter((b) => !known.has(b.path)); list.forEach((b) => known.add(b.path)); listed?.([...known]); return list; };
  while (results.length < MOST) {
    // A choice, such as the one about cookies, brings up buttons that were not there before.
    if (!queue.length && round < 3) { round++; try { queue = await more(); } catch (e) { stopped = e.message.split('\n')[0]; break; } }
    const b = queue.shift();
    if (!b) break;
    if (UNSAFE.test(b.label)) { left.push(b.label); continue; }
    const seen = kinds.get(b.kind) ?? 0;
    if (seen >= OF_A_KIND) { alike++; continue; }
    const target = page.locator('[data-audit-press]').first();
    let clean = false;
    try {
      if (!(await page.evaluate(pick, b.path))) { await open(); if (!(await page.evaluate(pick, b.path))) continue; }
      const url = page.url();
      await target.click({ timeout: 2500 });
      await wait(350);
      if (page.url().split('#')[0] !== url.split('#')[0]) { await open(); continue; }
      const got = await page.evaluate(surface);
      if (!got.kind) { clean = got.expanded !== 'true'; if (!clean) await open(); continue; }
      kinds.set(b.kind, seen + 1);
      const row = { label: b.label, kind: got.kind, fields: got.fields, problems: [], ...(phone ? { phone } : {}) };
      results.push(row);
      // An opened section is part of the page. The next button starts from there.
      if (got.kind === 'section') { clean = true; continue; }
      row.shot = await shoot?.(got.box);
      if (shoot) {
        const found = await runAxe(page, '[data-audit-surface]').catch(() => null);
        for (const v of found?.violations ?? []) if (v.decor < v.count) row.problems.push(`axe: ${v.help} (${v.count - v.decor})`);
      }
      if (got.off) row.problems.push('part of it is off the screen and cannot be scrolled to');
      const start = await page.evaluate(now);
      if (got.kind === 'dialog') {
        if (!got.role) row.problems.push('it covers the page but is not marked as a dialog');
        if (!start.inside) row.problems.push('focus stays outside when it opens');
        for (let i = 0; i < 25; i++) await page.keyboard.press('Tab');
        const later = await page.evaluate(now);
        if (!later.inside && !later.lost) row.problems.push('Tab leaves the dialog');
        await page.mouse.move(5, 5);
        await page.mouse.wheel(0, 600).catch(() => {});
        await wait(300);
        if ((await page.evaluate(now)).scroll !== start.scroll) row.problems.push('the page behind scrolls');
      }
      if (got.kind === 'popup' && !got.tells) row.problems.push('the button does not say that it is open (no aria-expanded)');
      await page.keyboard.press('Escape');
      await wait(300);
      let end = await page.evaluate(now);
      row.escape = !end.open;
      if (end.open) {
        await page.mouse.click(3, Math.min(890, (page.viewportSize()?.height ?? 900) - 4));
        await wait(300);
        end = await page.evaluate(now);
        row.problems.push(end.open ? 'neither Escape nor a click outside closes it' : 'Escape does not close it');
        clean = false;
      } else {
        if (!end.onOpener) row.problems.push(end.lost ? 'focus is lost after closing' : 'focus does not return to the button');
        clean = true;
      }
    } catch (e) {
      const cover = e.message.match(/<([^>]{1,80})[^>]*>[^\n]*intercepts pointer events/)?.[1];
      // Something from an earlier press may be in the way. Once more on a fresh page, and only then is it a result.
      await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); }).catch(() => {});
      await page.context().clearCookies();
      const again = await open().then(() => page.evaluate(pick, b.path)).then((ok) => ok && target.click({ timeout: 2500 }).then(() => true), () => false).catch(() => false);
      if (!again) results.push({ label: b.label, kind: 'unknown', problems: [cover ? `cannot be pressed: covered by <${cover}>` : `could not be tested: ${e.message.split('\n')[0].slice(0, 80)}`], ...(phone ? { phone } : {}) });
    }
    try { if (!clean) await open(); } catch (e) { stopped = e.message.split('\n')[0]; break; }
  }
  return { tested: results, alike, left, tried: [...known], ...(stopped ? { stopped } : {}) };
}

// Menus that open on hover must also close without moving the mouse (WCAG 1.4.13), and open without a mouse.
async function hoverMenus(page, open) {
  await open();
  const results = [], items = page.locator('header button, header a, nav button, nav a, [aria-haspopup]'), count = Math.min(await items.count(), 30);
  const links = () => page.evaluate(() => window.__audit.every('a, [role=menuitem]').filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.top < innerHeight && r.bottom > 0 && window.__audit.seen(e); }).length);
  for (let i = 0; i < count; i++) {
    const item = items.nth(i);
    try {
      if (!(await item.isVisible())) continue;
      await page.mouse.move(5, 880);
      await page.waitForTimeout(250);
      const before = await links();
      await item.hover({ timeout: 1500 });
      await page.waitForTimeout(400);
      const shown = (await links()) - before;
      if (shown < 2) continue;
      const problems = [];
      await page.keyboard.press('Escape');
      await page.waitForTimeout(350);
      if ((await links()) > before) problems.push('Escape does not close it while the mouse is over it');
      await page.mouse.move(5, 880);
      await page.waitForTimeout(400);
      await item.focus();
      await page.waitForTimeout(300);
      let byKey = (await links()) > before + 1;
      if (!byKey && await item.evaluate((e) => e.tagName === 'BUTTON' || !e.getAttribute('href') || e.getAttribute('href').startsWith('#'))) { await page.keyboard.press('Enter'); await page.waitForTimeout(400); byKey = (await links()) > before + 1; }
      if (!byKey) problems.push('it does not open with the keyboard');
      results.push({ label: (await item.innerText()).trim().replace(/\s+/g, ' ').slice(0, 40), links: shown, problems });
      if (byKey) await open();
    } catch { /* moved or covered: the button test reports that */ }
  }
  return results;
}

// Refuse cookies, then go through the page with Tab once more. A bar that only looks closed may still take the focus, and its
// "Allow all" still works.
async function afterRefusing(page, open) {
  await open();
  const bar = page.locator('button, [role=button], a').filter({ hasText: REFUSE }).first();
  if (!(await bar.isVisible().catch(() => false))) return null;
  const names = await page.evaluate((refuse) => { const { every, near, label, seen } = window.__audit, re = new RegExp(refuse, 'i'), b = every('button, [role=button], a').find((x) => seen(x) && re.test(label(x))), home = near(b, (p) => p !== b && window.__audit.every('button, [role=button], a', p).length > 1); return home ? every('button, [role=button], a', home).map(label) : []; }, REFUSE.source);
  await bar.click({ timeout: 3000 });
  await page.waitForTimeout(1200);
  const { covered, unseen } = await coveredFocus(page), hidden = [...new Set([...covered.map((c) => c.control), ...unseen])].filter((n) => names.includes(n));
  // A refusal has to hold on the next visit too.
  const hosts = new Set(), own = new URL(page.url()).host, note = (r) => { const h = new URL(r.url()).host; if (h && h !== own) hosts.add(h); };
  page.on('request', note);
  await open();
  await page.waitForTimeout(3000);
  page.off('request', note);
  return { hidden, cookies: [...new Set((await page.context().cookies()).map((c) => c.name))], hosts: [...hosts] };
}

// Choose a filter, a tab and a box, then reload, and go to another page and back. Are the choices still there, and could they be shared?
async function keepsChoices(page, open) {
  const choose = () => page.evaluate(async () => {
    const { every, seen, path, label, near } = window.__audit, done = [], ok = (e) => seen(e) && !e.disabled && !e.form && !near(e, (p) => p.matches('header, nav, footer, [class*=cookie i], [class*=consent i]'));
    for (const q of ['[aria-pressed=false]', '[role=tab][aria-selected=false]', 'input[type=checkbox]:not(:checked), [role=checkbox][aria-checked=false]']) {
      const el = every(q).find(ok);
      if (!el) continue;
      const place = path(el), text = label(el);
      el.click();
      await new Promise((r) => setTimeout(r, 300));
      done.push([place, text]);
    }
    return done;
  });
  const kept = (list) => page.evaluate((list) => list.filter(([p]) => { const e = window.__audit.at(p); return e && (e.checked || ['aria-pressed', 'aria-selected', 'aria-checked'].some((a) => e.getAttribute(a) === 'true')); }).map(([, t]) => t), list);
  await open();
  const before = page.url(), chosen = await choose(), on = await kept(chosen), list = chosen.filter(([, t]) => on.includes(t));
  if (!list.length) return null;
  const address = page.url() !== before;
  await page.reload({ waitUntil: 'domcontentloaded' });
  await settle(page, 3000);
  const reload = await kept(list);
  await open();
  const again = (await choose()).filter(([, t]) => on.includes(t)), home = new URL(page.url()).pathname;
  const left = await page.evaluate(() => { const a = window.__audit.every('main a[href], a[href]').find((a) => a.origin === location.origin && a.pathname !== location.pathname && a.target !== '_blank' && !/log|sign|out|delete|\.(zip|pdf|csv)$/i.test(a.pathname)); a?.click(); return !!a; });
  let back = null;
  if (left && await page.waitForURL((u) => u.pathname !== home, { timeout: 15000 }).then(() => true, () => false)) {
    await page.goBack({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(1200);
    back = await kept(again);
  }
  return { chosen: list.map(([, t]) => t), address, reload, back };
}

// Runs in the page: what the user can see and a screen reader can hear about the form.
const formState = (index) => {
  const form = document.forms[index];
  if (!form || !form.checkVisibility()) return { gone: true, text: '' };
  const box = form.parentElement ?? form, fields = [...form.elements].filter((f) => f.matches('input, select, textarea') && f.type !== 'hidden'), button = form.querySelector('button:not([type=button]), input[type=submit]');
  return {
    text: box.innerText.replace(/\s+/g, ' ').trim(), browserBlocks: !form.noValidate && !form.checkValidity(), marked: fields.some((f) => f.getAttribute('aria-invalid') === 'true'),
    linked: fields.some((f) => f.getAttribute('aria-describedby') || f.getAttribute('aria-errormessage')), live: !!box.querySelector('[role=alert], [role=status], [aria-live]') || !!document.querySelector('[role=alert]:not(:empty), [aria-live]:not(:empty)'),
    button: button ? (button.innerText || button.value).trim() : null, disabled: !!button?.disabled || button?.getAttribute('aria-disabled') === 'true', focused: fields.includes(document.activeElement),
  };
};
const VALUES = { email: 'test@example.com', tel: '+15555550100', url: 'https://example.com', number: '2', date: '2026-02-28', password: 'Test-pass-123', search: 'test' };

async function forms(page, open, reply, file, shots) {
  await open();
  // Give the page time to send what it sends by itself, so that nobody takes it for the form.
  await page.waitForTimeout(4000);
  const count = await page.evaluate(() => document.forms.length), results = [];
  for (let index = 0; index < count; index++) {
    const form = page.locator('form').nth(index);
    if (!(await form.isVisible().catch(() => false))) continue;
    const row = { form: index + 1, fields: [], problems: [], seen: {} };
    results.push(row);
    try {
      const info = await form.evaluate((f) => ({ method: f.method, name: f.getAttribute('aria-label') || f.id || (f.querySelector('button:not([type=button]), input[type=submit]')?.innerText ?? '').trim(), fields: [...f.elements].filter((e) => e.matches('input, select, textarea') && !['hidden', 'submit', 'button'].includes(e.type)).map((e) => ({ tag: e.tagName, type: e.type, required: e.required })) }));
      row.name = info.name;
      row.fields = info.fields.map((f) => `${f.type}${f.required ? ' (required)' : ''}`);
      const submit = form.locator('button:not([type=button]), input[type=submit]').first();
      const fill = async (text, values = VALUES) => {
        const fields = form.locator('input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=file]), textarea, select');
        for (let i = 0; i < await fields.count(); i++) {
          const f = fields.nth(i), type = await f.evaluate((e) => (e.tagName === 'SELECT' ? 'select' : e.type));
          if (!(await f.isVisible()) || !(await f.isEditable().catch(() => false))) continue;
          if (type === 'select') await f.selectOption({ index: 1 }).catch(() => {});
          else if (['checkbox', 'radio'].includes(type)) await f.check({ timeout: 1000 }).catch(() => {});
          else await f.fill(['text', 'textarea'].includes(type) ? text ?? 'Test' : values[type] ?? 'Test').catch(() => {});
        }
      };
      const state = () => page.evaluate(formState, index), press = () => submit.click({ timeout: 2500 }).catch(() => {});
      const start = async () => { await open(); await form.scrollIntoViewIfNeeded().catch(() => {}); };
      // Only what appears after sending counts. A counter that follows the typing is no answer.
      const said = (a, b) => b.text !== a.text;
      const judge = (first, after) => (reply.sent ? 'it was sent' : after.browserBlocks ? 'the browser asks for the field' : said(first, after) ? `the page says "${after.text.replace(first.text, '').slice(-70).trim()}"${after.linked ? ', linked to the field' : ', not linked to the field'}${after.marked ? '' : ', without aria-invalid'}${after.focused ? '' : ', focus does not move there'}` : 'nothing');

      await start();
      let first = await state();
      reply.set(200);
      await press();
      await page.waitForTimeout(500);
      let after = await state();
      const early = reply.to;
      row.seen.empty = judge(first, after);
      if (reply.sent) row.problems.push('an empty form is sent');
      else if (row.seen.empty === 'nothing') row.problems.push('submitting it empty shows nothing');

      if (info.fields.some((f) => ['email', 'url'].includes(f.type))) {
        await start();
        await fill(undefined, { ...VALUES, email: 'abc', url: 'abc' });
        first = await state();
        reply.set(200);
        await press();
        await page.waitForTimeout(500);
        after = await state();
        row.seen.invalid = judge(first, after);
        if (reply.sent) row.problems.push('a wrong address is sent');
        else if (row.seen.invalid === 'nothing') row.problems.push('a wrong address shows nothing');
      }

      await start();
      await fill();
      first = await state();
      reply.set(200, 1500);
      await submit.dblclick({ timeout: 2500 }).catch(() => {});
      await page.waitForTimeout(400);
      after = await state();
      const waiting = after.gone || after.disabled || after.button !== first.button;
      await page.waitForTimeout(1800);
      after = await state();
      row.seen.sent = reply.sent;
      row.to = reply.to;
      if (row.to && early && early !== row.to && row.problems.includes('an empty form is sent')) { row.problems = row.problems.filter((p) => p !== 'an empty form is sent'); row.seen.empty = first.browserBlocks || info.fields.some((f) => f.required) ? 'the browser asks for the field' : 'not known: the page sent something else at that moment'; }
      if (reply.page) { row.note = 'It loads a new page from the server, so the answers to errors need the real server and were not tested.'; continue; }
      if (!reply.sent) {
        row.note = info.method === 'get' ? 'It opens a page and sends nothing.' : 'No request was seen, so replies and errors were not tested. It may have its own checks, a captcha or a link to a mail program.';
        continue;
      }
      if (reply.sent > 1) row.problems.push(`a double click sends it ${reply.sent} times`);
      if (!waiting) row.problems.push('no sign that it is being sent');
      if (!after.gone && (after.disabled || (waiting && after.button !== first.button && /\u2026|\.\.\.|sending|loading|submitting|please wait/i.test(after.button ?? '')))) row.problems.push('it still says it is sending after the reply has come');
      row.seen.success = after.gone ? 'the form is replaced' : said(first, after) ? 'the page shows a message' : 'nothing';
      if (row.seen.success === 'nothing') row.problems.push('nothing tells the user it worked (with a made-up reply, check the shape it expects)');

      for (const [kind, status] of [['server error', 500], ['too many requests', 429], ['no connection', 0]]) {
        await start();
        await fill();
        first = await state();
        reply.set(status);
        await press();
        await page.waitForTimeout(900);
        after = await state();
        const shown = !after.gone && said(first, after);
        row.seen[kind] = shown ? after.text.replace(first.text, '').slice(-90).trim() || 'a message' : 'nothing';
        if (!shown) row.problems.push(`${kind}: nothing is shown`);
        else if (!after.live) row.problems.push(`${kind}: the message is not announced to screen readers`);
        if (status === 500 && shown) {
          if (shots) { await page.screenshot({ path: join(shots.out, file(index)) }); shots.list.push(file(index)); }
          await form.locator('input, textarea').first().fill('x').catch(() => {});
          await page.waitForTimeout(200);
          if ((await state()).text === after.text) row.problems.push('the error stays while the user types again');
        }
      }
      await start();
      await fill('x'.repeat(5000));
      if (await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)) row.problems.push('5,000 characters break the layout');
    } catch (e) {
      row.problems.push(`could not be finished: ${e.message.split('\n')[0].slice(0, 80)}`);
    }
    row.problems = [...new Set(row.problems.map((p) => p.replace(/^(?:server error|too many requests|no connection): (the message is not announced.*)$/, '$1')))];
  }
  return results;
}

export async function interact(opts) {
  const playwright = await import('playwright'), results = [];
  mkdirSync(join(opts.out, 'screenshots'), { recursive: true });
  await pool(opts.browsers, opts.parallel ?? 2, async (name) => {
    let browser;
    try { browser = await playwright[name].launch(); } catch (e) { results.push({ browser: name, error: `could not start: ${e.message.split('\n')[0]}` }); return; }
    const lead = name === opts.browsers[0], store = memoryFor(name);
    for (const [i, url] of opts.urls.entries()) {
      const errors = [], record = { browser: name, url, at: new Date().toISOString(), screenshots: [], lost: [] };
      const cors = (r) => ({ 'access-control-allow-origin': r.headers().origin ?? '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': r.headers()['access-control-request-headers'] ?? '*', 'access-control-allow-methods': '*' });
      const prepare = async (options) => {
        const noise = new Set(), reply = { status: 200, delay: 0, sent: 0, armed: false, page: false, to: '', set(status, delay = 0) { Object.assign(this, { status, delay, sent: 0, page: false, to: '', armed: true }); } };
        const context = await browser.newContext({ viewport: { width: opts.width, height: 900 }, reducedMotion: 'reduce', ...options });
        await context.addInitScript(helpers);
        await context.route('**/*', async (route) => {
          const r = route.request(), to = new URL(r.url()), key = `${to.host}${to.pathname}`;
          if (r.method() === 'OPTIONS' && to.host !== new URL(url).host) return route.fulfill({ status: 204, headers: cors(r) });
          if (['GET', 'HEAD', 'OPTIONS'].includes(r.method())) return fromMemory(route, store);
          // Not the form's: beacons, known trackers, and whatever the page sent before anybody pressed anything.
          if (!reply.armed) noise.add(key);
          if (!reply.armed || noise.has(key) || r.resourceType() === 'ping' || TRACKER.test(to.host)) return route.fulfill({ status: 204, headers: cors(r) }).catch(() => {});
          reply.sent++;
          reply.to = key;
          const { status, delay } = reply;
          if (r.isNavigationRequest()) { reply.page = true; return route.fulfill({ status: 200, contentType: 'text/html', body: '<!DOCTYPE html><title>Test reply</title><p>Test reply</p>' }).catch(() => {}); }
          if (delay) await new Promise((ok) => setTimeout(ok, delay));
          if (!status) return route.abort('internetdisconnected');
          const ok = status === 200;
          return route.fulfill({ status, headers: cors(r), contentType: 'application/json', body: JSON.stringify({ success: ok, ok, message: ok ? 'Test reply' : 'Test error' }) }).catch(() => {});
        });
        const page = await context.newPage();
        page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
        page.on('dialog', (d) => d.dismiss().catch(() => {}));
        let pause = 0;
        const open = async () => {
          reply.armed = false;
          await visit(page, url, pause ? 4000 : undefined);
          // The first visit shows how long this page needs. Later ones wait as long, not longer.
          if (!pause) { const from = Date.now(); await settle(page); pause = Math.min(3000, Math.max(500, Date.now() - from)); } else await page.waitForTimeout(Math.min(pause, 700));
          await clearWay(page);
        };
        const shoot = lead ? async ([x, y, w, h]) => {
          if (record.screenshots.length >= 9) return undefined;
          const size = page.viewportSize(), left = Math.max(0, x - 80), top = Math.max(0, y - 80), clip = { x: left, y: top, width: Math.min(size.width - left, Math.max(480, w + 160)), height: Math.min(size.height - top, Math.max(300, h + 160)) };
          const file = posix.join('screenshots', `open-p${i + 1}-${record.screenshots.length + 1}.png`);
          record.screenshots.push(file);
          await page.screenshot({ path: join(opts.out, file), clip: clip.width > 40 && clip.height > 40 ? clip : undefined });
          return file;
        } : undefined;
        return { context, page, open, shoot, reply };
      };
      // One part that fails must not take the others with it.
      const part = async (what, run) => { try { return await run(); } catch (e) { record.lost.push(`${what}: ${e.message.split('\n')[0].slice(0, 120)}`); return null; } };
      results.push(record);
      // Each part works on a page of its own, so they can share the time.
      const alone = async (what, options, run) => part(what, async () => { const began = Date.now(), p = await prepare(options); try { return await run(p); } finally { record.took = { ...record.took, [what]: Math.round((Date.now() - began) / 1000) }; await p.context.close(); } });
      const small = playwright.devices[name === 'webkit' ? 'iPhone 14' : 'Pixel 7'];
      // The buttons a phone shows and a desktop does not are known only once the desktop has been listed.
      let listed;
      const wide = new Promise((ok) => { listed = ok; });
      [record.popups, record.hover, record.forms, record.phone, record.refused, record.choices] = await Promise.all([
        alone('dialogs and popups', {}, (p) => popups(p.page, p.open, { shoot: p.shoot, listed })).finally(() => listed([])),
        alone('hover menus', {}, (p) => hoverMenus(p.page, p.open)),
        alone('forms', {}, (p) => forms(p.page, p.open, p.reply, (n) => posix.join('screenshots', `form-p${i + 1}-${n + 1}.png`), lead ? { out: opts.out, list: record.screenshots } : null)),
        // Firefox cannot act as a phone.
        name === 'firefox' ? null : wide.then((skip) => alone('phone menus', { viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true, userAgent: small.userAgent }, (p) => popups(p.page, p.open, { shoot: p.shoot, skip, phone: true }))),
        lead ? alone('after refusing cookies', {}, (p) => afterRefusing(p.page, p.open)) : null,
        lead ? alone('reload and Back', {}, (p) => keepsChoices(p.page, p.open)) : null,
      ]);
      if (record.popups?.stopped) record.lost.push(`dialogs and popups stopped after ${record.popups.tested.length}: ${record.popups.stopped}`);
      if (record.popups?.stopped && !record.popups.tested.length) record.popups = null;
      if (!record.popups && !record.hover && !record.forms) record.error = record.lost[0];
      delete record.popups?.tried; delete record.phone?.tried;
      record.errors = [...new Set(errors)];
      console.error(`${record.lost.length ? 'fail' : 'ok'} ${name} ${url}`);
    }
    await browser.close();
  });
  results.sort((a, b) => opts.browsers.indexOf(a.browser) - opts.browsers.indexOf(b.browser) || opts.urls.indexOf(a.url) - opts.urls.indexOf(b.url));
  writeFileSync(join(opts.out, 'interact.json'), JSON.stringify(results, null, 2));
  return results;
}

// Every problem once, with the browsers that show it.
export function problems(results) {
  const found = new Map(), add = (r, what, kind, problem) => { const page = new URL(r.url).pathname, key = `${page}\t${what}\t${problem}`; const f = found.get(key) ?? { page, what, kind, problem, browsers: [] }; if (!f.browsers.includes(r.browser)) f.browsers.push(r.browser); found.set(key, f); };
  for (const r of results) {
    if (!r.url) continue;
    for (const x of [...(r.popups?.tested ?? []), ...(r.phone?.tested ?? [])]) for (const y of x.problems) add(r, `${x.phone ? 'phone ' : ''}${x.kind === 'unknown' ? 'button' : x.kind} "${x.label}"`, x.kind, y);
    for (const x of r.hover ?? []) for (const y of x.problems) add(r, `hover menu "${x.label}"`, 'hover', y);
    for (const x of r.forms ?? []) for (const y of x.problems) add(r, `form "${x.name || x.form}"`, 'form', y);
    if (r.refused?.hidden.length) add(r, 'after refusing cookies', 'choice', `Tab still reaches the hidden ${r.refused.hidden.map((h) => `"${h}"`).join(' and ')}`);
    for (const e of r.errors ?? []) add(r, 'script error', 'error', e);
  }
  return [...found.values()];
}

// What works is only counted.
export function summary(results) {
  const lines = [];
  for (const r of results) {
    if (r.error) { lines.push(`${r.browser}: ${r.error}`); continue; }
    if (r.popups?.left?.length) lines.push(`  not pressed because of their name: ${[...new Set(r.popups.left)].join(', ')}`);
    const p = [...(r.popups?.tested ?? []), ...(r.phone?.tested ?? [])], n = (kind) => p.filter((x) => x.kind === kind).length;
    lines.push(`${r.browser} ${new URL(r.url).pathname}: ${n('dialog')} dialog(s), ${n('popup')} popup(s), ${n('section')} opening section(s), ${r.hover?.length ?? 0} hover menu(s), ${r.forms?.length ?? 0} form(s)${r.popups?.alike ? `, ${r.popups.alike} more of the same kind` : ''}${r.took ? `. ${Object.entries(r.took).map(([k, n]) => `${k} ${n}s`).join(', ')}` : ''}${r.lost.length ? `. Not finished: ${r.lost.join('; ')}` : ''}`);
    for (const f of r.forms ?? []) if (f.note) lines.push(`  form "${f.name || f.form}": ${f.note}`);
  }
  const all = problems(results);
  return [...lines, '', ...(all.length ? all.map((f) => `${f.page}\t${f.what}\t${f.problem}\t[${f.browsers.join(', ')}]`) : ['no problems'])].join('\n');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  let opts;
  try { opts = parseArgs(process.argv.slice(2)); } catch (e) {
    console.error(`${e.message}\nusage: interact.mjs <url...> [--out dir] [--browsers chromium,firefox,webkit] [--width 1440] [--test-site host]`);
    process.exit(2);
  }
  for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143]]) process.once(signal, () => process.exit(code));
  const results = await interact(opts);
  console.log(summary(results));
  process.exit(results.some((r) => r.error || r.lost?.length) ? 1 : 0);
}
