#!/usr/bin/env node
// Visit pages at several widths and record screenshots, computed styles and DOM checks.
// Read-only: it navigates, hovers and presses Tab. It never clicks, types or submits.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
export const WIDTHS = [320, 375, 768, 1024, 1280, 1440, 1920, 2560];
const UNSAFE_LINK = /log-?out|sign-?out|delete|remove|unsubscribe|cancel/i;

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
    else if (a === '--color-scheme') opts.colorScheme = next();
    else if (a === '--max-links') opts.maxLinks = Number(next());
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
  if (opts.widths.some((w) => !Number.isInteger(w) || w < 200)) throw new Error('bad --widths');
  return opts;
}

// Runs inside the page. Must stay self-contained.
function inspect() {
  const vw = document.documentElement.clientWidth;
  const sel = (el) => {
    if (el.id) return `#${el.id}`;
    const cls = [...el.classList].slice(0, 2).join('.');
    const parent = el.parentElement;
    const index = parent ? [...parent.children].indexOf(el) + 1 : 1;
    const own = el.tagName.toLowerCase() + (cls ? `.${cls}` : `:nth-child(${index})`);
    return parent && parent !== document.body ? `${parent.tagName.toLowerCase()} > ${own}` : own;
  };
  const visible = (el, s, r) =>
    s.display !== 'none' && s.visibility !== 'hidden' && Number(s.opacity) > 0 && r.width > 0 && r.height > 0;
  const scrolls = (el) => {
    for (let p = el.parentElement; p; p = p.parentElement) {
      if (['auto', 'scroll', 'hidden', 'clip'].includes(getComputedStyle(p).overflowX) && p !== document.body && p !== document.documentElement) return true;
    }
    return false;
  };

  // Screen-reader-only blocks are clipped to nothing on purpose; their children still report a size.
  const srOnly = (el) => {
    for (let p = el; p && p !== document.body; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (s.clip === 'rect(0px, 0px, 0px, 0px)' || s.clipPath === 'inset(50%)') return true;
      if (['hidden', 'clip'].includes(s.overflow) && (p.offsetWidth <= 1 || p.offsetHeight <= 1)) return true;
    }
    return false;
  };

  const elements = [], overflowing = [], clipped = [], vertical = [], targets = [], images = [];
  for (const el of [...document.body.querySelectorAll('*')].slice(0, 4000)) {
    const s = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    if (!visible(el, s, r) || srOnly(el)) continue;
    const text = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join(' ').trim();
    const tag = el.tagName.toLowerCase();
    const isButton = tag === 'button' || el.getAttribute('role') === 'button' || (tag === 'input' && ['button', 'submit'].includes(el.type));
    const isControl = isButton || ['a', 'input', 'select', 'textarea'].includes(tag);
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
    if (text.length >= 5 && r.width < 30 && r.height > r.width * 3) vertical.push({ selector: sel(el), text: text.slice(0, 60) });
    const inSentence = tag === 'a' && s.display === 'inline' && el.parentElement.textContent.trim().length > el.textContent.trim().length;
    if (isControl && !inSentence && el.type !== 'hidden' && r.width > 1 && r.height > 1) targets.push({ selector: sel(el), width: Math.round(r.width), height: Math.round(r.height), x: r.left + r.width / 2, y: r.top + r.height / 2, left: r.left, top: r.top, right: r.right, bottom: r.bottom });
    if (tag === 'img') {
      const ratio = el.naturalHeight ? el.naturalWidth / el.naturalHeight : 0;
      images.push({
        selector: sel(el), src: el.currentSrc || el.src, alt: el.getAttribute('alt'),
        broken: el.complete && el.naturalWidth === 0,
        distorted: s.objectFit === 'fill' && ratio > 0 && Math.abs(r.width / r.height - ratio) / ratio > 0.1,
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
  const links = [...document.querySelectorAll('a[href]')].map((a) => ({
    selector: sel(a), href: a.href, raw: a.getAttribute('href'), target: a.target, rel: a.rel,
    text: (a.textContent || a.getAttribute('aria-label') || '').trim().slice(0, 60),
  }));
  const body = document.body.innerText;
  const meta = (name) => document.querySelector(`meta[name="${name}" i], meta[property="${name}" i]`)?.content?.trim() ?? '';
  const jsonLdErrors = [];
  for (const script of document.querySelectorAll('script[type="application/ld+json"]')) {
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
    jsonLdErrors,
  };
  return {
    seo,
    title: document.title,
    lang: document.documentElement.lang,
    viewportMeta: document.querySelector('meta[name=viewport]')?.content ?? null,
    horizontalOverflow: Math.max(0, document.documentElement.scrollWidth - vw),
    headings: [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].map((h) => ({ level: Number(h.tagName[1]), text: h.textContent.trim().slice(0, 60) })),
    duplicateIds: [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))],
    missingAnchors: links.filter((l) => l.raw.length > 1 && l.raw.startsWith('#') && !document.getElementById(decodeURIComponent(l.raw.slice(1)))).map((l) => l.raw),
    placeholderText: (body.match(/lorem ipsum|\[object Object\]|\bundefined\b|\bNaN\b|\{\{[^}]*\}\}/gi) ?? []).slice(0, 5),
    elements, overflowing: overflowing.slice(0, 20), clipped: clipped.slice(0, 20), vertical: vertical.slice(0, 20), targets, images, links,
  };
}

const focusStyle = (el) => {
  const s = getComputedStyle(el);
  return [s.outlineStyle, s.outlineWidth, s.outlineColor, s.boxShadow, s.borderColor, s.backgroundColor, s.color, s.textDecorationLine].join('|');
};

async function keyboardPass(page, max = 60) {
  const noFocusStyle = [];
  let previous, repeats = 0, trap = null, stops = 0;
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab');
    const info = await page.evaluate((fn) => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      const read = new Function(`return (${fn})`)();
      el.__auditId ??= Math.random().toString(36).slice(2);
      const focused = read(el);
      el.blur();
      const blurred = read(el);
      el.focus({ focusVisible: true });
      const label = el.id ? `#${el.id}` : `${el.tagName.toLowerCase()} "${(el.textContent || el.name || '').trim().slice(0, 30)}"`;
      return { id: el.__auditId, label, changed: focused !== blurred };
    }, focusStyle.toString()).catch(() => null);
    if (!info) continue;
    stops++;
    repeats = info.id === previous ? repeats + 1 : 0;
    previous = info.id;
    if (repeats >= 3) { trap = info.label; break; }
    if (!info.changed && !noFocusStyle.includes(info.label)) noFocusStyle.push(info.label);
  }
  return { stops, trap, noFocusStyle: noFocusStyle.slice(0, 20) };
}

async function noHoverChange(page) {
  const flat = [];
  const buttons = await page.locator('button:visible:enabled, [role=button]:visible').all();
  for (const button of buttons.slice(0, 15)) {
    try {
      await page.mouse.move(0, 0);
      const before = await button.evaluate(focusStyle);
      await button.hover({ timeout: 1000 });
      await page.waitForTimeout(350);
      if ((await button.evaluate(focusStyle)) === before) flat.push((await button.innerText()).trim().slice(0, 40) || 'icon button');
    } catch { /* covered or moving: not measurable, so not reported */ }
  }
  return flat;
}

async function runAxe(page) {
  const source = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
  await page.evaluate(source);
  const result = await page.evaluate(() =>
    window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }));
  const trim = (list) => list.map((v) => ({
    id: v.id, impact: v.impact, help: v.help, count: v.nodes.length,
    nodes: v.nodes.slice(0, 3).map((n) => ({ target: n.target.join(' '), data: n.any[0]?.data ?? null })),
  }));
  return { violations: trim(result.violations), incomplete: trim(result.incomplete) };
}

async function checkLinks(context, pages, max) {
  const origins = new Set(pages.map((p) => new URL(p.url).origin));
  const urls = [...new Set(pages.flatMap((p) => p.links ?? []).map((l) => l.href.split('#')[0]))]
    .filter((u) => /^https?:/.test(u) && origins.has(new URL(u).origin) && !UNSAFE_LINK.test(u));
  const broken = [];
  for (const url of urls.slice(0, max)) {
    try {
      const res = await context.request.get(url, { timeout: 15000 });
      if (res.status() >= 400) broken.push({ url, status: res.status() });
    } catch (e) {
      broken.push({ url, status: e.message.split('\n')[0] });
    }
  }
  return { checked: Math.min(urls.length, max), skipped: Math.max(0, urls.length - max), broken };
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
    sites.push({
      origin,
      robots: { status: robots.status, blocksAll: /user-agent:\s*\*\s*[\r\n]+(?:allow:.*[\r\n]+)*disallow:\s*\/\s*$/im.test(robots.body) },
      sitemap: { url: declared ?? `${origin}/sitemap.xml`, status: sitemap.status, valid: /<(urlset|sitemapindex)[\s>]/.test(sitemap.body) },
      favicon: favicon.status,
    });
  }
  return sites;
}

export async function capture(opts) {
  const playwright = await import('playwright');
  mkdirSync(join(opts.out, 'screenshots'), { recursive: true });
  const pages = [], failures = [];
  let links = { checked: 0, skipped: 0, broken: [] };
  let sites = [];

  for (const name of opts.browsers) {
    if (!playwright[name]) throw new Error(`unknown browser ${name}`);
    const browser = await playwright[name].launch();
    const context = await browser.newContext({ colorScheme: opts.colorScheme });
    for (const [index, url] of opts.urls.entries()) {
      for (const width of opts.widths) {
        const page = await context.newPage();
        const consoleErrors = [], failedRequests = [];
        page.on('console', (m) => ['error', 'warning'].includes(m.type()) && consoleErrors.push({ type: m.type(), text: m.text().slice(0, 300) }));
        page.on('pageerror', (e) => consoleErrors.push({ type: 'error', text: e.message.slice(0, 300) }));
        page.on('response', (r) => r.status() >= 400 && failedRequests.push({ url: r.url(), status: r.status() }));
        try {
          await page.setViewportSize({ width, height: 900 });
          const response = await page.goto(url, { waitUntil: 'load', timeout: 45000 });
          await page.evaluate(() => document.fonts.ready.then(() => true));
          await page.waitForTimeout(500);
          const data = await page.evaluate(inspect);
          const screenshot = join('screenshots', `${name}-p${index + 1}-${width}.png`);
          await page.screenshot({ path: join(opts.out, screenshot), fullPage: true, animations: 'disabled' });
          const record = { url, width, browser: name, status: response?.status() ?? null, robotsHeader: response?.headers()['x-robots-tag'] ?? '', screenshot, consoleErrors, failedRequests, ...data };
          // One width is enough for checks that do not depend on layout.
          if (width === (opts.widths.find((w) => w >= 1280) ?? opts.widths.at(-1))) {
            record.axe = await runAxe(page);
            record.noHoverChange = await noHoverChange(page);
            record.keyboard = await keyboardPass(page);
          }
          pages.push(record);
          console.error(`ok ${name} ${width} ${url}`);
        } catch (e) {
          failures.push({ url, width, browser: name, error: e.message.split('\n')[0] });
          console.error(`fail ${name} ${width} ${url}: ${e.message.split('\n')[0]}`);
        } finally {
          await page.close();
        }
      }
    }
    if (name === opts.browsers[0]) {
      links = await checkLinks(context, pages, opts.maxLinks);
      sites = await checkSiteFiles(context, opts.urls);
    }
    await browser.close();
  }
  const result = { capturedAt: new Date().toISOString(), urls: opts.urls, widths: opts.widths, pages, links, sites, failures };
  writeFileSync(join(opts.out, 'styles.json'), JSON.stringify(result));
  return result;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (e) {
    console.error(`${e.message}\nusage: capture.mjs <url...> [--config f] [--out dir] [--widths 320,1440] [--browsers chromium,firefox,webkit] [--color-scheme dark] [--max-links n]`);
    process.exit(2);
  }
  const result = await capture(opts);
  console.log(opts.out);
  process.exit(result.failures.length ? 1 : 0);
}
