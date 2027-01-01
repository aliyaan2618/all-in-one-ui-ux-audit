#!/usr/bin/env node
// Visit pages at several widths and record screenshots, computed styles and DOM checks.
// Read-only: it navigates, resizes, hovers and presses Tab. It never clicks, types or submits.
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, posix } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { contrastOn, decode } from './pixels.mjs';
import { LOCAL, address, power, go, helpers, pool, settle } from './shared.mjs';

const run = promisify(execFile);

const require = createRequire(import.meta.url);
export const WIDTHS = [320, 375, 768, 1024, 1280, 1440, 1920, 2560];
// A second engine mostly shows layout, font and script differences, so three widths are enough.
const CROSS_WIDTHS = [375, 768, 1440];
// Whole words of an address only: /cancellation-policy is a page like any other.
const UNSAFE_LINK = /(^|[/_.?&=-])(log-?out|sign-?out|delete|remove|unsubscribe|cancel)([/_.?&=-]|$)/i;

const duration = (seconds) => (seconds < 90 ? `${Math.max(1, Math.round(seconds))}s` : `${Math.round(seconds / 60)} min`);

// With --cross-browser the first browser visits every width and the others visit CROSS_WIDTHS.
export const widthsFor = (opts, name) => {
  if (!opts.crossBrowser || name === opts.browsers[0] || opts.widths.length <= CROSS_WIDTHS.length) return opts.widths;
  const some = opts.widths.filter((w) => CROSS_WIDTHS.includes(w));
  return some.length ? some : opts.widths.slice(0, CROSS_WIDTHS.length);
};
const countShots = (opts) => opts.browsers.reduce((n, name) => n + opts.urls.length * widthsFor(opts, name).length, 0);

// A range from a fast local site to a slow live one. The agent's review time comes on top.
export function estimate(opts) {
  const shots = countShots(opts);
  let low = shots * 3 + 5, high = shots * 10 + 60;
  if (opts.externalLinks) { low += 10; high += 120; }
  if (opts.headers) { low += 20; high += 90; }
  const size = opts.crossBrowser
    ? `${shots} screenshots in ${opts.browsers.join(', ')}`
    : `${opts.urls.length} page(s) x ${opts.widths.length} width(s) x ${opts.browsers.length} browser(s)`;
  return `${size}: about ${duration(low)} to ${duration(high)}`;
}

// What the user is told before an audit starts. A full audit is a --cross-browser run plus the button, speed and judged checks.
// Time and tokens come from one measured full audit of one page: 36 minutes, 9 of them for the scripts, and about 460,000 tokens. The rest is scaled from it.
const MANY = 30;
export function cloud(opts) {
  if (opts.urls.some((u) => LOCAL.test(new URL(u).hostname) || /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)|\.local$/.test(new URL(u).hostname))) return 'no, the site exists only on this computer or network';
  if (opts.storageState) return 'no, your sign-in stays on this computer';
  return opts.urls.length >= MANY ? 'yes, it can measure part of the pages while this computer does the rest. Needs a Claude plan with cloud sessions' : `possible, but no faster for fewer than ${MANY} pages`;
}

export function plan(opts) {
  const pages = opts.urls.length, shots = countShots(opts), types = Math.min(pages, opts.pageTypes ?? pages), extra = pages - types;
  const parts = [['Screenshots and measurements', (shots * 3 + 5) / 60, (shots * 30 + 180) / 60]];
  if (opts.crossBrowser) parts.push(['Pressing every button in 3 browsers', pages * 2, pages * 5], ['Speed, forms, design review and report', 15 + types * 5, 30 + types * 10]);
  const total = (i) => parts.reduce((n, p) => n + p[i], 0);
  const span = (low, high) => { const [a, b] = [low, high].map((n) => Math.max(1, Math.round(n))); if (b > 120) return `about ${(a / 60).toFixed(1)} to ${(b / 60).toFixed(1)} hours`; return a === b ? `about ${a} min` : `about ${a} to ${b} min`; };
  const amount = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} million` : `${Math.round(n / 1e4) * 10},000`);
  const tokens = opts.crossBrowser ? [150e3 + types * 150e3 + extra * 3e3, 300e3 + types * 250e3 + extra * 10e3] : [20e3 + pages * 10e3, 60e3 + pages * 40e3];
  return [
    `- Pages: ${pages}${extra ? ` (${types} judged in full, one per page type; ${extra} more measured by the scripts)` : ''}`,
    ...opts.urls.slice(0, 10).map((u) => `  - ${u}`), ...(pages > 10 ? [`  - and ${pages - 10} more`] : []),
    `- Screenshots: ${shots} (${opts.browsers.map((name) => `${widthsFor(opts, name).length} widths in ${name}`).join(', ')})`,
    `- Time: ${span(total(1), total(2))}`, ...parts.map(([name, low, high]) => `  - ${name}: ${span(low, high)}`),
    `- Browsers at the same time: up to ${opts.parallel ?? power()}, on this computer`,
    `- Claude cloud: ${cloud(opts)}`,
    `- Tokens: about ${amount(tokens[0])} to ${amount(tokens[1])}`,
  ].join('\n');
}

export function parseArgs(argv) {
  const opts = { urls: [], browsers: ['chromium'], maxLinks: 200 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => {
      if (argv[i + 1] === undefined) throw new Error(`${a} needs a value`);
      return argv[++i];
    };
    if (a === '--config') opts.config = next();
    else if (a === '--out') opts.out = next();
    else if (a === '--widths') opts.widths = next().split(',').map(Number);
    else if (a === '--browsers') opts.browsers = next().split(',');
    else if (a === '--cross-browser') { opts.crossBrowser = true; opts.browsers = ['chromium', 'firefox', 'webkit']; }
    else if (a === '--page-types') { opts.pageTypes = Number(next()); if (!(opts.pageTypes >= 1)) throw new Error('bad --page-types'); }
    else if (a === '--parallel') { opts.parallel = Number(next()); if (!(opts.parallel >= 1 && opts.parallel <= 4)) throw new Error('bad --parallel, use 1 to 4'); }
    else if (a === '--resume') opts.resume = true;
    else if (a === '--color-scheme') opts.colorScheme = next();
    else if (a === '--max-links') opts.maxLinks = Number(next());
    else if (a === '--storage-state') opts.storageState = next();
    else if (a === '--external-links') opts.externalLinks = true;
    else if (a === '--headers') opts.headers = true;
    else if (a === '--estimate') opts.estimate = true;
    else if (a.startsWith('--')) throw new Error(`unknown option ${a}`);
    else opts.urls.push(a);
  }
  if (opts.config) {
    const cfg = JSON.parse(readFileSync(opts.config, 'utf8'));
    if (!opts.urls.length) opts.urls = cfg.pages ?? [];
    opts.widths ??= cfg.widths;
  }
  opts.widths ??= WIDTHS;
  opts.out ??= join('audit-report', new Date().toISOString().replace(/[:.]/g, '-'));
  if (!opts.urls.length) throw new Error('give at least one URL, or "pages" in --config');
  opts.urls = [...new Set(opts.urls.map(address))];
  if (opts.widths.some((w) => !Number.isInteger(w) || w < 200)) throw new Error('bad --widths');
  return opts;
}

// Runs inside the page, after the helpers of shared.mjs.
function inspect() {
  const { every, up, near, seen, sel, lost } = window.__audit, vw = document.documentElement.clientWidth, MOST = 15000;
  const visible = (el, s, r) =>
    s.display !== 'none' && s.visibility !== 'hidden' && Number(s.opacity) > 0 && r.width > 0 && r.height > 0;
  const scrolls = (el) => !!near(up(el), (p) => p !== document.body && ['auto', 'scroll', 'hidden', 'clip'].includes(getComputedStyle(p).overflowX));

  // Screen-reader-only blocks are clipped to nothing on purpose; their children still report a size.
  const srOnly = (el) => !!near(el, (p) => {
    if (p === document.body) return false;
    const s = getComputedStyle(p);
    return s.clip === 'rect(0px, 0px, 0px, 0px)' || s.clipPath === 'inset(50%)' || (['hidden', 'clip'].includes(s.overflow) && (p.offsetWidth <= 1 || p.offsetHeight <= 1));
  });

  const elements = [], overflowing = [], clipped = [], vertical = [], targets = [], images = [], all = every('*', document.body);
  for (const el of all.slice(0, MOST)) {
    const s = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    if (!visible(el, s, r) || srOnly(el)) continue;
    const text = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join(' ').trim();
    const tag = el.tagName.toLowerCase(), role = el.getAttribute('role');
    const isButton = tag === 'button' || role === 'button' || (tag === 'input' && ['button', 'submit'].includes(el.type));
    const isControl = isButton || ['a', 'input', 'select', 'textarea', 'summary'].includes(tag) || ['tab', 'switch', 'checkbox', 'radio', 'link', 'menuitem', 'option', 'slider'].includes(role);
    elements.push({
      selector: sel(el), tag, isButton, text: text.slice(0, 80),
      color: s.color, background: s.backgroundColor, borderColor: s.borderTopWidth === '0px' ? null : s.borderTopColor,
      fontFamily: s.fontFamily, fontSize: parseFloat(s.fontSize), fontWeight: s.fontWeight, lineHeight: s.lineHeight,
      spacing: [s.marginTop, s.marginBottom, s.paddingTop, s.paddingBottom, s.paddingLeft, s.paddingRight, s.rowGap, s.columnGap]
        .map(parseFloat).filter((n) => n > 0),
      radius: s.borderTopLeftRadius, shadow: s.boxShadow, height: Math.round(r.height), padding: s.padding,
    });
    if ((r.right > vw + 1 || r.left < -1) && r.right > 0 && !scrolls(el)) overflowing.push({ selector: sel(el), right: Math.round(r.right) });
    if (text && el.scrollWidth - el.clientWidth > 1 && ['hidden', 'clip'].includes(s.overflowX) && s.textOverflow !== 'ellipsis' && el.clientWidth > 1) clipped.push({ selector: sel(el), text: text.slice(0, 60) });
    if (text.length >= 5 && r.width < 30 && r.height > r.width * 3 && s.writingMode === 'horizontal-tb') vertical.push({ selector: sel(el), text: text.slice(0, 60) });
    const inSentence = tag === 'a' && s.display === 'inline' && el.parentElement && el.parentElement.textContent.trim().length > el.textContent.trim().length;
    if (isControl && !inSentence && el.type !== 'hidden' && r.width > 1 && r.height > 1) targets.push({ selector: sel(el), width: Math.round(r.width), height: Math.round(r.height), x: r.left + r.width / 2, y: r.top + r.height / 2, left: r.left, top: r.top, right: r.right, bottom: r.bottom });
    if (tag === 'img') {
      const ratio = el.naturalHeight ? el.naturalWidth / el.naturalHeight : 0;
      images.push({
        selector: sel(el), src: el.currentSrc || el.src, alt: el.getAttribute('alt'),
        broken: el.complete && el.naturalWidth === 0,
        // An SVG keeps its shape inside the box by itself.
        distorted: s.objectFit === 'fill' && !/\.svg([?#]|$)|image\/svg/.test(el.currentSrc || el.src) && ratio > 0 && Math.abs(r.width / r.height - ratio) / ratio > 0.1,
      });
    }
  }

  // WCAG 2.5.8 spacing exception: a small target passes if a 24px circle on its center touches no other target.
  for (const t of targets) {
    t.spaced = targets.every((o) => o === t
      || (o.left >= t.left && o.right <= t.right && o.top >= t.top && o.bottom <= t.bottom)
      || Math.hypot(t.x - Math.max(o.left, Math.min(t.x, o.right)), t.y - Math.max(o.top, Math.min(t.y, o.bottom))) >= 12);
  }

  const ids = [...document.querySelectorAll('[id]')].map((e) => e.id);
  const links = every('a[href]').map((a) => ({
    selector: sel(a), href: a.href, raw: a.getAttribute('href').trim(), target: a.target, rel: a.rel, button: a.getAttribute('role') === 'button',
    text: (a.textContent || a.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 60), named: !!a.getAttribute('aria-label'),
  }));
  // A name only a screen reader hears is not a label for the people who see the field.
  const labelOf = (f) => {
    const own = [...(f.labels ?? [])].concat((f.getAttribute('aria-labelledby') ?? '').split(/\s+/).map((id) => id && f.getRootNode().getElementById?.(id)).filter(Boolean));
    if (own.some((l) => seen(l) && !srOnly(l) && l.innerText.trim())) return 'visible';
    return own.length || f.getAttribute('aria-label') || f.title ? 'hidden' : 'none';
  };
  const fields = every('input, select, textarea')
    .filter((f) => !['hidden', 'submit', 'button', 'reset', 'image', 'checkbox', 'radio'].includes(f.type))
    .map((f) => {
      const hint = `${f.name} ${f.id} ${f.placeholder} ${f.getAttribute('aria-label') ?? ''}`.toLowerCase();
      return {
        selector: sel(f), type: f.type, hint, label: labelOf(f), search: f.type === 'search' || /search/.test(hint) || !!f.closest('[role=search]'),
        autocomplete: f.getAttribute('autocomplete') ?? '',
        pasteBlocked: /return\s+false|preventDefault/.test(f.getAttribute('onpaste') ?? ''),
      };
    });
  const body = document.body.innerText;
  const meta = (name) => document.querySelector(`meta[name="${name}" i], meta[property="${name}" i]`)?.content?.trim() ?? '';
  const jsonLdErrors = [], jsonLd = [...document.querySelectorAll('script[type="application/ld+json"]')];
  for (const script of jsonLd) {
    try { JSON.parse(script.textContent); } catch (e) { jsonLdErrors.push(e.message.slice(0, 120)); }
  }
  const seo = {
    description: meta('description'),
    robots: meta('robots'),
    canonicals: [...document.querySelectorAll('link[rel~="canonical" i]')].map((l) => l.href),
    ogTitle: meta('og:title'),
    ogImage: meta('og:image'),
    twitterCard: meta('twitter:card'),
    icon: !!document.querySelector('link[rel*="icon" i]'),
    jsonLd: jsonLd.length, jsonLdErrors,
  };
  const target = (raw) => { try { return decodeURIComponent(raw.slice(1)); } catch { return raw.slice(1); } };
  return {
    fields,
    media: every('video, audio').length,
    // A theme that a switch turns on, not the system setting.
    darkClass: [...document.styleSheets].some((sheet) => { try { return [...sheet.cssRules].some((r) => /(^|[\s,(])(html|:root|body)?(\.dark|\[data-(theme|mode|color-scheme|bs-theme)=["']?dark)/.test(r.selectorText ?? '')); } catch { return false; } }),
    seo,
    title: document.title,
    lang: document.documentElement.lang,
    viewportMeta: document.querySelector('meta[name=viewport]')?.content ?? null,
    horizontalOverflow: Math.max(0, document.documentElement.scrollWidth - vw),
    headings: every('h1,h2,h3,h4,h5,h6').map((h) => ({ level: Number(h.tagName[1]), text: h.textContent.trim().slice(0, 60) })),
    duplicateIds: [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))],
    missingAnchors: links.filter((l) => l.raw.length > 1 && l.raw.startsWith('#') && l.raw !== '#top' && !document.getElementById(target(l.raw)) && !document.getElementsByName(target(l.raw)).length).map((l) => l.raw),
    placeholderText: (body.match(/lorem ipsum|\[object Object\]|\bundefined\b|\bNaN\b|\{\{[^}]*\}\}/gi) ?? []).slice(0, 5),
    elements, overflowing: overflowing.slice(0, 20), clipped: clipped.slice(0, 20), vertical: vertical.slice(0, 20), targets, images, links,
    lost: lost().slice(0, 20), uncounted: Math.max(0, all.length - MOST),
    frames: every('iframe').filter((f) => seen(f) && f.offsetWidth * f.offsetHeight > innerWidth * innerHeight * 0.1).map((f) => f.src.slice(0, 120)),
  };
}

// Paste into each field, as a password manager or a visitor does, and put the old value back. For test sites.
async function pasteBlocked() {
  const blocked = [];
  for (const f of window.__audit.every('input, textarea')) {
    if (['hidden', 'submit', 'button', 'reset', 'image', 'checkbox', 'radio', 'file', 'range', 'color'].includes(f.type) || f.readOnly || f.disabled || !window.__audit.seen(f)) continue;
    const before = f.value, clip = new DataTransfer();
    clip.setData('text/plain', '1');
    const event = new ClipboardEvent('paste', { bubbles: true, cancelable: true, composed: true, clipboardData: clip });
    f.dispatchEvent(event);
    await new Promise((ok) => setTimeout(ok, 60));
    // A page may insert the text itself. Only a paste that ends in nothing is blocked.
    if (event.defaultPrevented && f.value === before) blocked.push(window.__audit.name(f));
    if (f.value !== before) f.value = before;
  }
  return blocked;
}

const focusStyle = (el) => {
  const s = getComputedStyle(el);
  return [s.outlineStyle, s.outlineWidth, s.outlineColor, s.boxShadow, s.borderColor, s.backgroundColor, s.color, s.textDecorationLine].join('|');
};

async function keyboardPass(page, max = 800) {
  const noFocusStyle = [], controls = await page.evaluate(() => window.__audit.stops());
  let previous, repeats = 0, trap = null, stops = 0, wrapped = false;
  const seen = new Set();
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab');
    const info = await page.evaluate((fn) => {
      const { up, seen, deep, label } = window.__audit;
      let el = document.activeElement;
      while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
      if (!el || el === document.body) return null;
      const read = new Function(`return (${fn})`)(), box = el.getBoundingClientRect();
      el.__auditId ??= Math.random().toString(36).slice(2);
      // The ring may be drawn on the box around the control, or on the label that stands for a hidden checkbox.
      const drawn = seen(el) && box.width > 3 && box.height > 3, places = (drawn ? [el, up(el), el.firstElementChild] : [el.closest('label'), el.labels?.[0], el.nextElementSibling, up(el)]).filter(Boolean), look = () => places.map(read).join('~');
      const focused = look();
      el.blur();
      const blurred = look();
      el.focus({ focusVisible: true });
      return { id: el.__auditId, label: el.id ? `#${el.id}` : `${el.tagName.toLowerCase()} "${label(el).slice(0, 30)}"`, changed: focused !== blurred, deep: deep(el) };
    }, focusStyle.toString()).catch(() => null);
    if (!info) continue;
    stops++;
    if (seen.has(info.id) && info.id !== previous) { wrapped = true; break; }
    seen.add(info.id);
    repeats = info.id === previous ? repeats + 1 : 0;
    previous = info.id;
    if (repeats >= (info.deep ? 40 : 3)) { trap = info.label; break; }
    if (!info.changed && !noFocusStyle.includes(info.label)) noFocusStyle.push(info.label);
  }
  return { stops, reached: seen.size, controls, trap, capped: !wrapped && !trap && stops >= max, noFocusStyle: noFocusStyle.slice(0, 20) };
}

// Buttons that look the same react the same, so three of each kind are enough, and every kind gets its turn.
async function noHoverChange(page, most = 60) {
  const flat = [], kinds = new Map();
  const buttons = await page.locator('button:visible:enabled, [role=button]:visible').all();
  for (const button of buttons) {
    const kind = await button.evaluate((el) => { const s = getComputedStyle(el); return [el.tagName, el.className?.baseVal ?? el.className, s.color, s.backgroundColor, s.borderColor, s.height].join('|'); }).catch(() => null);
    if (kind) kinds.set(kind, [...(kinds.get(kind) ?? []), button]);
  }
  let tested = 0;
  for (const group of [...kinds.values()].slice(0, most)) {
    tested++;
    for (const button of group.slice(0, 3)) {
      try {
        await page.mouse.move(0, 0);
        // A selected tab or open panel need not react. A change in the icon inside, or the row or card around it, counts.
        if (await button.evaluate((el) => ['aria-pressed', 'aria-selected', 'aria-current', 'aria-expanded'].some((a) => !['false', null].includes(el.getAttribute(a))))) continue;
        const look = () => button.evaluate((el, fn) => {
          const read = new Function(`return (${fn})`)();
          return [el, ...[...el.children].slice(0, 4), el.parentElement, el.closest('tr, li, article')].filter(Boolean).map(read).join('~');
        }, focusStyle.toString());
        const before = await look();
        await button.hover({ timeout: 1000 });
        await page.waitForTimeout(350);
        if ((await look()) === before) flat.push((await button.innerText()).trim().slice(0, 40) || 'icon button');
        break;
      } catch { /* covered or moving: the next one of the same kind may do */ }
    }
  }
  return { flat, total: kinds.size, tested };
}

// Firefox and WebKit leave lazy images blank in a full-page screenshot until they have been scrolled to.
async function loadLazyImages(page) {
  await page.evaluate(async () => {
    const step = window.innerHeight, end = Math.min(document.documentElement.scrollHeight, step * 40);
    for (let y = 0; y < end; y += step) { window.scrollTo({ top: y, behavior: 'instant' }); await new Promise((ok) => setTimeout(ok, 50)); }
    window.scrollTo({ top: 0, behavior: 'instant' });
    await new Promise((ok) => setTimeout(ok, 300));
  });
}

// Lab values from one load, not field data.
const vitalsScript = () => {
  // Firefox and Safari lack one or both entry types, and log a warning when asked for them.
  if (!['largest-contentful-paint', 'layout-shift'].every((t) => PerformanceObserver.supportedEntryTypes?.includes(t))) { window.__vitals = null; return; }
  window.__vitals = { lcp: 0, cls: 0 };
  try {
    new PerformanceObserver((list) => { for (const e of list.getEntries()) window.__vitals.lcp = e.startTime; })
      .observe({ type: 'largest-contentful-paint', buffered: true });
    // Shifts count together while they follow each other within a second, five seconds at most. The worst group is the score.
    let sum = 0, first = 0, last = 0;
    new PerformanceObserver((list) => { for (const e of list.getEntries()) if (!e.hadRecentInput) { if (sum && e.startTime - last < 1000 && e.startTime - first < 5000) sum += e.value; else { sum = e.value; first = e.startTime; } last = e.startTime; window.__vitals.cls = Math.max(window.__vitals.cls, sum); } })
      .observe({ type: 'layout-shift', buffered: true });
  } catch { window.__vitals = null; }
};

// Runs last on a page: it changes emulation and styles.
async function variants(page, shot) {
  const background = () => page.evaluate(() => `${getComputedStyle(document.body).backgroundColor}|${getComputedStyle(document.documentElement).backgroundColor}|${getComputedStyle(document.body).color}`);
  await page.emulateMedia({ colorScheme: 'light' });
  const light = await background();
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.waitForTimeout(300);
  const dark = { supported: (await background()) !== light };
  if (!dark.supported) {
    // Many themes hang on a class or attribute that a switch sets.
    const set = (on) => page.evaluate((on) => { const h = document.documentElement; h.classList.toggle('dark', on); for (const a of ['data-theme', 'data-mode', 'data-bs-theme']) if (on) { h.dataset.auditOld ??= JSON.stringify({}); const o = JSON.parse(h.dataset.auditOld); o[a] = h.getAttribute(a); h.dataset.auditOld = JSON.stringify(o); h.setAttribute(a, 'dark'); } else { const v = JSON.parse(h.dataset.auditOld ?? '{}')[a]; if (v === null || v === undefined) h.removeAttribute(a); else h.setAttribute(a, v); } }, on);
    await set(true);
    await page.waitForTimeout(200);
    dark.supported = dark.byClass = (await background()) !== light;
    if (!dark.supported) await set(false);
    else dark.undo = () => set(false);
  }
  if (dark.supported) {
    dark.contrast = (await runAxe(page)).violations.filter((v) => v.id === 'color-contrast');
    dark.screenshot = await shot('dark');
    await dark.undo?.();
    delete dark.undo;
  }
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  await page.waitForTimeout(300);
  const motion = await page.evaluate(() => document.getAnimations()
    .filter((a) => a.playState === 'running' && a.effect?.getTiming().iterations === Infinity)
    .filter((a) => { const r = a.effect.target?.getBoundingClientRect(); return r && r.width > 1 && r.height > 1; })
    .map((a) => a.animationName ?? a.effect.target?.tagName.toLowerCase() ?? 'animation').slice(0, 10));
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  // Only overflow that the larger text adds counts; existing overflow is reported elsewhere.
  const textZoomOverflow = await page.evaluate(() => {
    const root = document.documentElement;
    const before = Math.max(0, root.scrollWidth - root.clientWidth);
    root.style.fontSize = '200%';
    return Math.max(0, root.scrollWidth - root.clientWidth) - before;
  });
  return { dark, motion, textZoomOverflow };
}

async function validateHtml(html) {
  const { HtmlValidate } = await import('html-validate');
  const validator = new HtmlValidate({
    root: true,
    rules: {
      'element-permitted-content': 'error', 'element-permitted-parent': 'error', 'element-required-content': 'error',
      'element-required-attributes': 'error', 'element-required-ancestor': 'error', 'close-order': 'error',
      'no-dup-attr': 'error', 'no-dup-class': 'error', 'void-content': 'error', 'deprecated': 'error', 'multiple-labeled-controls': 'error',
    },
  });
  const report = await validator.validateString(html);
  return report.results.flatMap((r) => r.messages).map((m) => ({ rule: m.ruleId, message: m.message }));
}

// MDN HTTP Observatory, run locally. Public hosts only; needs Node 24+.
async function scanHeaders(urls) {
  const results = [];
  for (const host of new Set(urls.map((u) => new URL(u).hostname))) {
    if (/^(localhost|127\.|\[?::1|10\.|192\.168\.)|\.(test|local|localhost)$/.test(host)) {
      results.push({ host, skipped: 'local host' });
      continue;
    }
    try {
      const { stdout } = await run('npx', ['--yes', '--package', '@mdn/mdn-http-observatory@1', 'mdn-http-observatory-scan', host], { timeout: 180000, maxBuffer: 4e6, shell: process.platform === 'win32' });
      const { scan, tests } = JSON.parse(stdout.slice(stdout.indexOf('{')));
      results.push({ host, grade: scan.grade, score: scan.score, failed: Object.entries(tests).filter(([, t]) => !t.pass).map(([name, t]) => ({ name, result: t.result })) });
    } catch (e) {
      results.push({ host, skipped: e.message.split('\n')[0].slice(0, 200) });
    }
  }
  return results;
}

async function checkExternalLinks(context, pages, max) {
  const origins = new Set(pages.map((p) => new URL(p.url).origin));
  const urls = [...new Set(pages.flatMap((p) => p.links ?? []).map((l) => l.href))]
    .filter((u) => /^https?:/.test(u) && !origins.has(new URL(u).origin) && !UNSAFE_LINK.test(u)).slice(0, max);
  if (!urls.length) return { checked: 0, tool: 'none', broken: [], unverified: [] };
  // lychee is faster and also checks #fragments; use it when it is installed.
  const lychee = await run('lychee', ['--format', 'json', '--include-fragments', '--no-progress', ...urls], { maxBuffer: 8e6 })
    .then((r) => r.stdout, (e) => (e.code === 'ENOENT' ? null : e.stdout || null));
  const results = [];
  if (lychee) {
    const json = JSON.parse(lychee);
    for (const entry of Object.values(json.error_map ?? json.fail_map ?? {}).flat()) results.push({ url: entry.url, status: entry.status?.code ?? entry.status?.text ?? 'error' });
  } else {
    for (const url of urls) {
      try {
        const res = await context.request.get(url, { timeout: 15000 });
        if (res.status() >= 400) results.push({ url, status: res.status() });
      } catch (e) {
        results.push({ url, status: e.message.split('\n')[0].slice(0, 120) });
      }
    }
  }
  // 401, 403, 429 and 999 are usually bot blocking, not a broken link.
  const blocked = (r) => [401, 403, 429, 999].includes(r.status);
  return { checked: urls.length, tool: lychee ? 'lychee' : 'fetch', broken: results.filter((r) => !blocked(r)), unverified: results.filter(blocked) };
}

// example.com for static.example.com, and example.co.uk for www.example.co.uk.
export const baseDomain = (host) => { const p = host.split('.'); return /^[\d.]+$|:/.test(host) ? host : p.slice(p.at(-1).length === 2 && p.at(-2)?.length <= 3 ? -3 : -2).join('.'); };

export async function runAxe(page, part = null) {
  if (!(await page.evaluate(() => !!window.axe))) await page.evaluate(readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8'));
  const result = await page.evaluate((part) =>
    window.axe.run(part ?? document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }).then((r) => {
      // Decoration that is hidden from screen readers is worth knowing about: it is often dimmed on purpose.
      const hidden = (n) => { try { return !!document.querySelector(n.target[0])?.closest('[aria-hidden=true], [inert]'); } catch { return false; } };
      for (const v of [...r.violations, ...r.incomplete]) for (const n of v.nodes) n.decor = hidden(n);
      return { violations: r.violations, incomplete: r.incomplete };
    }), part);
  const trim = (list) => list.map((v) => ({
    id: v.id, impact: v.impact, help: v.help, count: v.nodes.length, decor: v.nodes.filter((n) => n.decor).length,
    nodes: v.nodes.toSorted((a, b) => a.decor - b.decor).slice(0, 3).map((n) => ({ target: n.target.join(' '), data: n.any[0]?.data ?? null })),
    targets: v.nodes.slice(0, 120).map((n) => n.target.join(' ')),
  }));
  return { violations: trim(result.violations), incomplete: trim(result.incomplete) };
}

// Hides every text for a moment, so that only what is behind it is left.
export const BARE = '[data-audit-bare] * { color: transparent !important; -webkit-text-fill-color: transparent !important; text-decoration-color: transparent !important; text-shadow: none !important; transition: none !important }';

// axe gives up on text over a picture, a gradient or another layer. Hide the text, look at what is behind it, and measure.
export async function settleContrast(page, axe, most = 120) {
  const open = axe.incomplete.find((v) => v.id === 'color-contrast');
  if (!open) return;
  const low = [], unsure = [];
  let fine = 0;
  for (const target of open.targets.slice(0, most)) {
    try {
      const el = page.locator(target).first();
      // The longest line of its own text: the box around it may hold a border, an underline or other words.
      const read = () => el.evaluate((el) => {
        const { up, holds } = window.__audit, range = document.createRange(), lines = [];
        for (const n of el.childNodes) if (n.nodeType === 3 && n.textContent.trim()) { range.selectNodeContents(n); lines.push(...range.getClientRects()); }
        const r = lines.sort((a, b) => b.width - a.width)[0], s = getComputedStyle(el);
        if (!r || s.webkitBackgroundClip === 'text') return null;
        const x = Math.max(0, r.left), y = Math.max(0, r.top), clip = { x, y, width: Math.min(r.right, innerWidth) - x, height: Math.min(r.bottom, innerHeight) - y };
        // A bar or bubble over the text would be measured instead of its background.
        const spots = [0.1, 0.5, 0.9].map((k) => document.elementFromPoint(x + clip.width * k, y + clip.height / 2));
        if (clip.width < 4 || clip.height < 4 || spots.some((t) => t && !holds(el, t) && !holds(t, el))) return null;
        const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
        c.fillStyle = s.color; c.fillRect(0, 0, 1, 1);
        const [red, green, blue, a] = c.getImageData(0, 0, 1, 1).data, size = parseFloat(s.fontSize);
        let alpha = a / 255;
        for (let p = el; p; p = up(p)) alpha *= Number(getComputedStyle(p).opacity);
        return { decor: !!el.closest('[aria-hidden=true], [inert]'), color: [red, green, blue, alpha], need: size >= 24 || (size >= 18.66 && Number(s.fontWeight) >= 700) ? 3 : 4.5, clip };
      });
      await el.evaluate((el) => { el.scrollIntoView({ block: 'center', behavior: 'instant' }); return new Promise((ok) => requestAnimationFrame(() => setTimeout(ok, 60))); });
      const info = await read();
      if (!info) { unsure.push(target); continue; }
      await page.evaluate(() => document.documentElement.setAttribute('data-audit-bare', ''));
      const picture = await page.screenshot({ clip: info.clip });
      await page.evaluate(() => document.documentElement.removeAttribute('data-audit-bare'));
      const after = await read();
      // The page may still move after scrolling. Then the picture shows another spot, and says nothing.
      if (!after || Math.abs(after.clip.y - info.clip.y) > 1 || Math.abs(after.clip.x - info.clip.x) > 1 || after.color.join() !== info.color.join()) { unsure.push(target); continue; }
      const got = contrastOn(decode(picture), info.color);
      if (got !== null && got < info.need) low.push({ target, got, need: info.need, decor: info.decor }); else fine++;
    } catch { unsure.push(target); }
  }
  axe.measured = { fine, low, unsure: unsure.length + Math.max(0, open.count - Math.min(open.targets.length, most)) };
}

async function checkLinks(context, pages, max) {
  const origins = new Set(pages.map((p) => new URL(p.url).origin));
  const urls = [...new Set(pages.flatMap((p) => p.links ?? []).map((l) => l.href.split('#')[0]))]
    .filter((u) => /^https?:/.test(u) && origins.has(new URL(u).origin) && !UNSAFE_LINK.test(u));
  const broken = [], unverified = [];
  // Slow development servers often need a second try, so no answer is "unverified", not "broken".
  const get = (url, timeout) => context.request.get(url, { timeout }).then((r) => r.status(), () => 0);
  let answered = false;
  await pool(urls.slice(0, max), 4, async (url) => {
    if (!answered && unverified.length >= 8) { unverified.push({ url }); return; } // the server is not answering at all
    const status = (await get(url, 15000)) || (await get(url, 45000));
    if (status) answered = true;
    if (!status) unverified.push({ url });
    else if (status >= 400) broken.push({ url, status });
  });
  broken.sort((a, b) => urls.indexOf(a.url) - urls.indexOf(b.url));
  const kept = [...new Set(pages.flatMap((p) => p.links ?? []).map((l) => l.href.split('#')[0]))].filter((u) => /^https?:/.test(u) && origins.has(new URL(u).origin) && UNSAFE_LINK.test(u));
  return { leftOut: kept, checked: Math.min(urls.length, max), skipped: Math.max(0, urls.length - max), broken, unverified };
}

// robots.txt, sitemap and the default favicon, once per origin.
async function checkSiteFiles(context, urls) {
  const sites = [];
  const get = (url) => context.request.get(url, { timeout: 15000 }).then(
    async (r) => ({ status: r.status(), body: r.status() < 400 ? (await r.text()).slice(0, 5000) : '' }),
    () => ({ status: 0, body: '' }));
  for (const origin of new Set(urls.map((u) => new URL(u).origin))) {
    const robots = await get(`${origin}/robots.txt`);
    const declared = robots.body.match(/^sitemap:\s*(\S+)/im)?.[1];
    const sitemap = await get(declared ?? `${origin}/sitemap.xml`);
    const favicon = await get(`${origin}/favicon.ico`);
    const missing = await get(`${origin}/audit-missing-page-check`);
    const page404 = await context.request.get(`${origin}/audit-missing-page-check`, { timeout: 15000 }).then((r) => r.text(), () => '');
    sites.push({
      notFound: { status: missing.status, hasLinks: /<a\s[^>]*href/i.test(page404) },
      origin,
      robots: { status: robots.status, blocksAll: /user-agent:\s*\*\s*[\r\n]+(?:allow:.*[\r\n]+)*disallow:\s*\/\s*$/im.test(robots.body) },
      sitemap: { url: declared ?? `${origin}/sitemap.xml`, status: sitemap.status, valid: /<(urlset|sitemapindex)[\s>]/.test(sitemap.body) },
      favicon: favicon.status,
    });
  }
  return sites;
}

// Keep every element only where the whole design is compared. Elsewhere keep what a rule can still report, so 60 pages fit in one file.
const trim = (r, full) => ({
  elements: full ? r.elements : r.elements.filter((e) => e.text && (e.fontSize < 12 || (e.tag === 'p' && e.fontSize < 16))),
  targets: r.width < 768 ? r.targets.filter((t) => Math.min(t.width, t.height) < 44) : [],
});

export { pool };

export async function capture(opts) {
  const playwright = await import('playwright');
  mkdirSync(join(opts.out, 'screenshots'), { recursive: true });
  const pages = [], failures = [];
  console.error(`estimate: ${estimate(opts)}`);
  const started = Date.now(), total = countShots(opts);
  let done = 0;
  // Each finished page is saved at once, so a stopped run can go on with --resume.
  const parts = join(opts.out, 'parts'), partOf = (name, index, width) => join(parts, `${name}-p${index + 1}-${width}.json`);
  if (!opts.resume) rmSync(parts, { recursive: true, force: true });
  mkdirSync(parts, { recursive: true });
  const checkWidth = opts.widths.find((w) => w >= 1280) ?? opts.widths.at(-1);
  const left = () => (++done < total ? ` (${done}/${total}, about ${duration(((Date.now() - started) / done / 1000) * (total - done))} left)` : ` (${done}/${total})`);
  let links = { checked: 0, skipped: 0, broken: [], unverified: [] };
  let sites = [], externalLinks = null;

  for (const name of opts.browsers) {
    if (!playwright[name]) throw new Error(`unknown browser ${name}`);
    let browser;
    try {
      browser = await playwright[name].launch();
    } catch (e) {
      const error = `${name} could not start; try "npx playwright install --with-deps ${name}"`;
      failures.push({ url: '*', width: '*', browser: name, error });
      console.error(`fail ${error}`);
      continue;
    }
    // A fresh context per page, so cookies from one page never count against the next.
    const newContext = async (width) => {
      const context = await browser.newContext({
        colorScheme: opts.colorScheme, storageState: opts.storageState, viewport: { width, height: 900 },
        // Firefox cannot emulate a mobile viewport.
        // A phone's own user agent, because sites show prompts and menus only to phones.
        ...(width < 768 && name !== 'firefox' ? { isMobile: true, hasTouch: true, userAgent: playwright.devices[name === 'webkit' ? 'iPhone 14' : 'Pixel 7'].userAgent } : {}),
      });
      await context.addInitScript(helpers);
      await context.addInitScript(vitalsScript);
      return context;
    };
    const visit = async (index, url, width) => {
        const part = partOf(name, index, width);
        if (existsSync(part)) {
          const saved = JSON.parse(readFileSync(part, 'utf8'));
          if (saved.url === url) { pages.push(saved); console.error(`kept ${name} ${width} ${url}${left()}`); return; }
        }
        const context = await newContext(width);
        const page = await context.newPage();
        const consoleErrors = [], failedRequests = [], thirdParty = new Set();
        const host = new URL(url).hostname.replace(/^www\./, '');
        page.on('request', (r) => { const h = new URL(r.url()).hostname; if (h && h !== host && !h.endsWith(`.${host}`)) thirdParty.add(h); });
        page.on('console', (m) => ['error', 'warning'].includes(m.type()) && consoleErrors.push({ type: m.type(), text: m.text().slice(0, 300) }));
        page.on('pageerror', (e) => consoleErrors.push({ type: 'error', text: e.message.slice(0, 300) }));
        page.on('response', (r) => r.status() >= 400 && failedRequests.push({ url: r.url(), status: r.status() }));
        // A dead host sends no status at all.
        page.on('requestfailed', (r) => { const why = r.failure()?.errorText ?? ''; if (!/ABORTED|cancel|blocked/i.test(why) && ['script', 'stylesheet', 'image', 'font', 'fetch', 'xhr'].includes(r.resourceType())) failedRequests.push({ url: r.url(), status: 'no answer' }); });
        try {
          const response = await go(page, url);
          const finished = await settle(page);
          const loaded = await page.evaluate(() => (window.__vitals ? { ...window.__vitals } : null));
          // Sections and pictures that wait for scrolling belong to the page too.
          await loadLazyImages(page);
          const data = await page.evaluate(inspect);
          // The site's other hosts are its own, also when a local build names the live site as canonical.
          const own = new Set([url, ...data.seo.canonicals].map((u) => baseDomain(new URL(u).hostname)));
          const screenshot = posix.join('screenshots', `${name}-p${index + 1}-${width}.png`);
          // Pictures that load while scrolling can still push the page around.
          const vitals = loaded && { lcp: loaded.lcp, cls: await page.evaluate(() => window.__vitals.cls) };
          await page.screenshot({ path: join(opts.out, screenshot), fullPage: true, animations: 'disabled' });
          // Nothing has been clicked, so these exist before any consent choice. Trackers often start late.
          const cookies = (await context.cookies()).map((c) => ({ name: c.name, domain: c.domain }));
          const record = { url, width, browser: name, status: response?.status() ?? null, robotsHeader: response?.headers()['x-robots-tag'] ?? '', screenshot, consoleErrors, failedRequests, thirdParty: [...thirdParty].filter((h) => !own.has(baseDomain(h))), cookies, vitals, finished, landed: page.url(), ...data };
          // One width in one browser is enough for checks that do not depend on layout. Safari also skips links when
          // tabbing by default, so a keyboard pass there would report false problems.
          if (name === opts.browsers[0] && width === checkWidth) {
            record.axe = await runAxe(page);
            await page.addStyleTag({ content: BARE }).catch(() => {});
            await settleContrast(page, record.axe);
            await page.evaluate(() => scrollTo(0, 0));
            if (LOCAL.test(new URL(url).hostname)) record.pasteBlocked = await page.evaluate(pasteBlocked).catch(() => undefined);
            record.hover = await noHoverChange(page);
            record.keyboard = await keyboardPass(page);
            record.html = await validateHtml(await page.content());
            record.variants = await variants(page, async (kind) => {
              const file = screenshot.replace(/\.png$/, `-${kind}.png`);
              await page.screenshot({ path: join(opts.out, file), fullPage: true, animations: 'disabled' });
              return file;
            });
          }
          // The phone layout has its own colors, menus and hidden parts.
          else if (name === opts.browsers[0] && width === (opts.widths.includes(375) ? 375 : opts.widths[0]) && width < 768) record.axe = await runAxe(page);
          Object.assign(record, trim(record, name === opts.browsers[0] && (width === checkWidth || !opts.widths.some((w) => w >= 1280))));
          writeFileSync(part, JSON.stringify(record));
          pages.push(record);
          console.error(`${record.status >= 400 ? `ERROR PAGE (${record.status})` : 'ok'} ${name} ${width} ${url}${left()}`);
        } catch (e) {
          failures.push({ url, width, browser: name, error: e.message.split('\n')[0] });
          console.error(`fail ${name} ${width} ${url}: ${e.message.split('\n')[0]}${left()}`);
        } finally {
          await context.close();
        }
    };
    const jobs = opts.urls.flatMap((url, index) => widthsFor(opts, name).map((width) => [index, url, width]));
    // Speed, hover and keyboard are measured at one width with nothing else running, so the load does not bend the numbers.
    const alone = ([, , width]) => name === opts.browsers[0] && width === checkWidth;
    for (const job of jobs.filter(alone)) await visit(...job);
    await pool(jobs.filter((job) => !alone(job)), opts.parallel ?? power(), (job) => visit(...job));
    if (!sites.length) {
      const context = await newContext(1280);
      links = await checkLinks(context, pages, opts.maxLinks);
      sites = await checkSiteFiles(context, opts.urls);
      if (opts.externalLinks) externalLinks = await checkExternalLinks(context, pages, opts.maxLinks);
      await context.close();
    }
    await browser.close();
  }
  // Finished in any order, saved in one order, so two runs can be compared.
  const order = (p) => [opts.browsers.indexOf(p.browser), opts.urls.indexOf(p.url), opts.widths.indexOf(p.width)];
  pages.sort((a, b) => { const x = order(a), y = order(b); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; });
  const headers = opts.headers ? await scanHeaders(opts.urls) : null;
  const result = { capturedAt: new Date().toISOString(), signedIn: !!opts.storageState, urls: opts.urls, widths: opts.widths, pages, links, externalLinks, sites, headers, failures };
  writeFileSync(join(opts.out, 'styles.json'), JSON.stringify(result));
  if (!failures.length) rmSync(parts, { recursive: true, force: true });
  return result;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (e) {
    console.error(`${e.message}\nusage: capture.mjs <url...> [--config f] [--out dir] [--widths 320,1440] [--browsers chromium,firefox,webkit] [--cross-browser] [--color-scheme dark] [--max-links n] [--storage-state f] [--external-links] [--headers] [--parallel 2] [--resume] [--estimate [--page-types n]]`);
    process.exit(2);
  }
  if (opts.estimate) {
    console.log(plan(opts));
    process.exit(0);
  }
  // Playwright closes the browser on these signals; without this, the rest of the run would be saved as failures.
  for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143]]) process.once(signal, () => process.exit(code));
  const result = await capture(opts);
  console.log(opts.out);
  process.exit(result.failures.length ? 1 : 0);
}
