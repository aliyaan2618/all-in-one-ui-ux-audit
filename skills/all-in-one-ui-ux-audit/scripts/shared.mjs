import { availableParallelism, freemem, totalmem } from 'node:os';

// Used by every script that opens a page: how to open it, when it is ready, and the helpers that run inside it.

export const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\]|.+\.(localhost|test))$/;

// One spelling for each address. "http://localhost:3000" and what the browser calls it differ by a slash.
export const address = (u) => new URL(u).href;
// Buttons that end a session, delete or pay are never pressed, whatever the site.
export const UNSAFE = /log ?out|sign ?out|abmelden|d[eé]connexion|cerrar sesi[oó]n|delete|remove account|l[öo]schen|supprimer|eliminar|borrar|unsubscribe|\bpay\b|buy now|place order|jetzt kaufen|bezahlen|payer|pagar|comprar/i;
// Statistics and chat services answer nobody's press.
export const TRACKER = /analytics|googletagmanager|doubleclick|facebook|hotjar|clarity|segment|sentry|mixpanel|posthog|intercom|tawk|amplitude|plausible|matomo/i;

export const REFUSE = /^(reject|decline|refuse|deny|only necessary|necessary only|essential only|(alle )?ablehnen|nur notwendige|(tout )?refuser|rechazar|rifiuta)/i;

// A consent wall over the whole page has to be answered before anything behind it can be tested. Refuse, as a careful visitor does.
export async function clearWay(page) {
  const found = await page.evaluate(() => {
    const { every, near, seen, label } = window.__audit, fixed = (el) => el && near(el, (p) => getComputedStyle(p).position === 'fixed' || p.matches('dialog[open]'));
    if (![[0.5, 0.5], [0.08, 0.5], [0.92, 0.5]].every(([x, y]) => fixed(document.elementFromPoint(innerWidth * x, innerHeight * y)))) return false;
    const inside = every('button, [role=button], a').filter((b) => seen(b) && fixed(b)), by = (re) => inside.find((b) => re.test(label(b)));
    const el = by(/reject|decline|refuse|deny|only necessary|essential|ablehnen|nur notwendige|refuser|rechazar|rifiuta/i) ?? by(/accept|agree|allow|akzeptieren|zustimmen|accepter|aceptar|accetta/i) ?? by(/^(close|x|×|✕|schlie|fermer|cerrar|chiudi)/i);
    every('[data-audit-way]').forEach((e) => e.removeAttribute('data-audit-way'));
    el?.setAttribute('data-audit-way', '');
    return !!el;
  }).catch(() => false);
  if (found) { await page.locator('[data-audit-way]').first().click({ timeout: 2000 }).catch(() => {}); await page.waitForTimeout(500); }
  return found;
}

// How many browsers this computer can run at once without slowing the person down who works on it. Two is safe almost everywhere.
export function power({ cores = availableParallelism(), total = totalmem() / 2 ** 30, free = freemem() / 2 ** 30, system = process.platform } = {}) {
  if (cores <= 2 || total < 6) return 1;
  // macOS counts its cache as used memory, so there only the total says something.
  const room = system === 'darwin' ? total / 3 : free;
  if (cores >= 12 && total >= 23 && room >= 8) return 4;
  return cores >= 10 && total >= 15 && room >= 5 ? 3 : 2;
}

// Run the jobs with at most n at the same time.
export async function pool(jobs, n, run) {
  const waiting = [...jobs];
  await Promise.all(Array.from({ length: Math.max(1, n) }, async () => { while (waiting.length) await run(waiting.shift()); }));
}

// Go to a page. A third party that never answers must not stop the test of the page itself.
export async function go(page, url, wait = 15000) {
  const answer = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForLoadState('load', { timeout: wait }).catch(() => {});
  return answer;
}

// The same, but stop on an error page: testing that would only look like a result.
export async function visit(page, url, wait) {
  const answer = await go(page, url, wait);
  if (answer && answer.status() >= 400) throw new Error(`${url} answered ${answer.status()}, so nothing was tested`);
  return answer;
}

// Catching requests switches the browser's own cache off, so every reload would download the whole page again. This keeps
// scripts, styles, fonts and pictures in memory for the run. Not in Firefox: there it now and then hands a script over broken.
export const memoryFor = (browser) => (browser === 'firefox' ? null : new Map());
export async function fromMemory(route, store) {
  if (!store) return route.continue();
  const r = route.request(), key = r.url();
  if (r.method() !== 'GET' || !['script', 'stylesheet', 'image', 'font'].includes(r.resourceType())) return route.continue();
  try {
    if (!store.has(key)) {
      const got = await route.fetch({ timeout: 15000 }), headers = { ...got.headers() };
      // The body comes back unpacked. With the old header, Firefox would try to unpack it again and break the script.
      for (const h of ['content-encoding', 'content-length', 'transfer-encoding']) delete headers[h];
      store.set(key, { status: got.status(), headers, body: await got.body() });
    }
    return await route.fulfill(store.get(key));
  } catch { return route.continue().catch(() => {}); }
}

// Wait until the page has stopped building itself. A fixed pause measures the skeleton of a slow app instead of the app.
// Gives back false when it was still loading at the end, so nobody takes the result for a finished page.
export async function settle(page, max = 8000) {
  await page.evaluate(() => document.fonts.ready.then(() => true)).catch(() => {});
  const quiet = page.waitForLoadState('networkidle', { timeout: Math.min(max, 3000) }).catch(() => {});
  const still = page.evaluate(async (max) => {
    const busy = () => [...document.querySelectorAll('[aria-busy=true], [class*=skeleton i], [class*=shimmer i], [class*=spinner i], [role=progressbar]:not([aria-valuenow])')]
      .some((e) => { const r = e.getBoundingClientRect(); return r.width > 8 && r.height > 8 && r.top < innerHeight && r.bottom > 0 && e.checkVisibility({ visibilityProperty: true, opacityProperty: true }); });
    const read = () => `${document.querySelectorAll('*').length}|${Math.round(document.documentElement.scrollHeight / 8)}`;
    let last = read(), same = 0;
    for (let t = 0; t < max; t += 250) {
      await new Promise((ok) => setTimeout(ok, 250));
      const now = read();
      same = now === last ? same + 1 : 0;
      last = now;
      if (same >= 2 && !busy()) return true;
      if (t >= 3000 && !busy()) return true; // it never stands still, but it is not loading either
    }
    return !busy();
  }, max).catch(() => true);
  await quiet;
  return still;
}

// Installed in every page before its own scripts, as window.__audit.
export function helpers() {
  if (window.__audit) return;
  // Every element, also inside open shadow roots: a web component keeps its whole content there.
  const every = (selector = '*', root = document) => {
    const found = [], walk = (node) => { for (const el of node.querySelectorAll('*')) { if (selector === '*' || el.matches(selector)) found.push(el); if (el.shadowRoot) walk(el.shadowRoot); } };
    walk(root);
    return found;
  };
  const up = (el) => el.parentElement ?? el.getRootNode()?.host ?? null;
  const near = (el, test) => { for (let p = el; p && p !== document.documentElement; p = up(p)) if (test(p)) return p; return null; };
  const holds = (a, b) => !!near(b, (p) => p === a);
  const seen = (el) => el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && el.getClientRects().length > 0;
  const words = (el) => (el.innerText || el.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ');
  const name = (el) => { const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/)[0] : '', w = words(el).slice(0, 30); return `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : cls ? `.${cls}` : ''}${w ? ` "${w}"` : ''}`; };
  const sel = (el) => {
    if (el.id) return `#${el.id}`;
    const cls = [...el.classList].slice(0, 2).join('.');
    const parent = el.parentElement;
    const index = parent ? [...parent.children].indexOf(el) + 1 : 1;
    const own = el.tagName.toLowerCase() + (cls ? `.${cls}` : `:nth-child(${index})`);
    const path = parent && parent !== document.body ? `${parent.tagName.toLowerCase()} > ${own}` : own;
    const label = (el.getAttribute('aria-label') || el.textContent || el.getAttribute('placeholder') || '').trim().replace(/\s+/g, ' ').slice(0, 30);
    return label ? `${path} "${label}"` : path;
  };
  const label = (el) => (el.getAttribute('aria-label') || el.innerText || el.value || el.title || el.getAttribute('alt') || 'icon button').trim().replace(/\s+/g, ' ').slice(0, 50);
  // The place of an element in the page. It stays the same after a reload.
  const path = (el) => { const p = []; for (let n = el; n && n !== document.body; n = up(n)) { const home = n.parentElement ?? n.getRootNode(); p.unshift([...home.children].indexOf(n)); if (!n.parentElement) p.unshift('s'); } return p.join('.'); };
  const at = (place) => { let el = document.body; for (const step of place.split('.')) el = step === 's' ? el?.shadowRoot : el?.children[step]; return el ?? null; };
  const pinned = (el) => near(el, (p) => ['fixed', 'sticky'].includes(getComputedStyle(p).position));
  const code = (el) => !!el.closest('pre, code, kbd, samp');
  const vivid = (c) => { const [r, g, b, a = 1] = (c.match(/[\d.]+/g) ?? []).map(Number); return a > 0.5 && Math.max(r, g, b) - Math.min(r, g, b) >= 60; };

  // Elements with text of their own, and the box of that text, cut to what its scrolling or clipping parents show.
  const texts = () => {
    const found = [], boxes = new Map(), range = document.createRange();
    const shownBy = (el) => {
      if (!el || el === document.body || el === document.documentElement) return { left: -1e9, top: -1e9, right: 1e9, bottom: 1e9, cut: 1e9 };
      if (boxes.has(el)) return boxes.get(el);
      let box = shownBy(up(el));
      const s = getComputedStyle(el);
      if (s.overflowX !== 'visible' || s.overflowY !== 'visible') {
        const b = el.getBoundingClientRect();
        // Below a box that scrolls, text can be reached. Below one that hides, it is lost. A box closed to nothing is closed on purpose.
        const cut = ['auto', 'scroll'].includes(s.overflowY) ? 1e9 : ['hidden', 'clip'].includes(s.overflowY) && el.clientHeight >= 12 && s.webkitLineClamp === 'none' ? Math.min(box.cut, b.bottom) : box.cut;
        box = { left: Math.max(box.left, b.left), top: Math.max(box.top, b.top), right: Math.min(box.right, b.right), bottom: Math.min(box.bottom, b.bottom), cut };
      }
      boxes.set(el, box);
      return box;
    };
    for (const el of every().slice(0, 15000)) {
      if (el.closest('svg, script, style, noscript, option, template')) continue;
      const nodes = [...el.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim());
      if (!nodes.length || !seen(el)) continue;
      const rects = [];
      for (const n of nodes) { range.selectNodeContents(n); rects.push(...range.getClientRects()); }
      const box = shownBy(el), shown = rects.map((r) => ({ left: Math.max(r.left, box.left), top: Math.max(r.top, box.top), right: Math.min(r.right, box.right), bottom: Math.min(r.bottom, box.bottom), full: r.height })).filter((r) => r.right - r.left > 2 && r.bottom - r.top > 2);
      if (shown.length) found.push({ el, rects: shown, below: rects.some((r) => r.bottom > box.cut + r.height * 0.35 && r.height > 4) });
    }
    return found;
  };

  // Pairs of texts drawn on top of each other. A pinned bar passes over the page on purpose, so it is only compared with itself.
  const overlaps = () => {
    const lines = texts().filter((t) => !t.el.closest('[aria-hidden=true]')).flatMap((t) => { const bar = pinned(t.el); return t.rects.map((r) => ({ ...r, el: t.el, bar })); }).sort((a, b) => a.top - b.top), pairs = new Set();
    for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length && lines[j].top < lines[i].bottom - 3; j++) {
      const a = lines[i], b = lines[j];
      if (a.bar !== b.bar || a.el === b.el || holds(a.el, b.el) || holds(b.el, a.el)) continue;
      const w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (w > 4 && h > 0.35 * Math.min(a.bottom - a.top, b.bottom - b.top)) pairs.add(`${name(a.el)} over ${name(b.el)}`);
    }
    return [...pairs];
  };
  const wide = () => Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth);
  const cut = () => texts().filter(({ el, below }) => { const s = getComputedStyle(el); return below || (['hidden', 'clip'].includes(s.overflowX) && s.textOverflow !== 'ellipsis' && el.clientWidth > 1 && el.scrollWidth - el.clientWidth > 2); }).map(({ el }) => name(el));
  // Text or controls that start on the screen and run past its right edge. Where the page hides its own sideways scroll, nobody can reach the rest.
  const lost = () => {
    const vw = document.documentElement.clientWidth;
    return every('a, button, input, select, textarea, h1, h2, h3, h4, p, li, td, th, label').filter((el) => {
      if (!seen(el)) return false;
      const r = el.getBoundingClientRect();
      if (!(r.left < vw - 8 && r.right > vw + 8) || (!words(el) && !el.matches('input, select, textarea'))) return false;
      // A small box may cut a slide show on purpose. A box as large as the page only hides the mistake.
      return !near(up(el), (p) => { if (p === document.body) return false; const o = getComputedStyle(p).overflowX, b = p.getBoundingClientRect(); return o !== 'visible' && !(['hidden', 'clip'].includes(o) && b.width > vw * 0.9 && b.height > document.documentElement.scrollHeight * 0.6); });
    }).map(name);
  };

  // How much of an element is left after the boxes around it have cut it, from 0 to 1.
  const share = (el) => {
    const r = el.getBoundingClientRect(), b = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    for (let p = up(el); p && p !== document.body && p !== document.documentElement; p = up(p)) {
      const s = getComputedStyle(p);
      if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
      const q = p.getBoundingClientRect();
      Object.assign(b, { left: Math.max(b.left, q.left), top: Math.max(b.top, q.top), right: Math.min(b.right, q.right), bottom: Math.min(b.bottom, q.bottom) });
    }
    return Math.max(0, b.right - b.left) * Math.max(0, b.bottom - b.top) / Math.max(1, r.width * r.height);
  };

  // An address that opens the page right at an element: its own id, its words, or the closest id or words before it.
  // "#:~:text=" makes the browser scroll to a text and highlight it.
  let plain = null;
  const spot = (el) => {
    plain ??= ` ${document.body.innerText.replace(/\s+/g, ' ').toLowerCase()} `;
    const only = (e) => e.id && document.querySelectorAll(`[id="${CSS.escape(e.id)}"]`).length === 1, id = (e) => `#${encodeURIComponent(e.id)}`;
    const said = (e) => {
      const all = (e.innerText ?? '').trim().split('\n')[0].replace(/\s+/g, ' ').split(' ').filter(Boolean);
      for (const n of [4, 7, 12]) { const t = all.slice(0, n).join(' '); if (t.length > 3 && t.length < 160 && plain.split(t.toLowerCase()).length === 2) return `#:~:text=${encodeURIComponent(t).replace(/-/g, '%2D')}`; if (all.length <= n) break; }
      return null;
    };
    if (only(el)) return id(el);
    const own = said(el);
    if (own) return own;
    const home = near(el, (p) => only(p) && p.getBoundingClientRect().height < innerHeight * 1.2);
    if (home) return id(home);
    // Document order: the last text that stands only once before this element.
    const before = every('h1, h2, h3, h4, p, button, a, label, td, li', document.body).filter((e) => seen(e) && e.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING && !near(e, (p) => getComputedStyle(p).position === 'fixed')).slice(-40).reverse();
    for (const e of before) { const t = only(e) ? id(e) : said(e); if (t) return t; }
    return '';
  };

  // Everything Tab should reach. A group of radio buttons is one stop.
  const stops = () => { const groups = new Set(); return every('a[href], button, input, select, textarea, summary, iframe, audio[controls], video[controls], [tabindex], [contenteditable=true]').filter((el) => {
    if (el.tabIndex < 0 || el.disabled || el.type === 'hidden' || el.closest('[inert]') || !el.checkVisibility({ visibilityProperty: true }) || !el.getClientRects().length) return false;
    if (el.type !== 'radio') return true;
    const g = `${el.name}|${el.form?.id ?? ''}`; if (groups.has(g)) return false; groups.add(g); return true;
  }).length; };
  // These keep the focus for several presses of Tab.
  const deep = (el) => el.tagName.includes('-') || ['IFRAME', 'VIDEO', 'AUDIO'].includes(el.tagName) || ['date', 'time', 'datetime-local', 'month', 'week'].includes(el.type);

  // What changes while nobody touches the page: rotating heroes, clocks, typing effects.
  const changed = new Map();
  new MutationObserver((list) => {
    const now = performance.now();
    for (const m of list) {
      const el = m.target.nodeType === 1 ? m.target : m.target.parentElement;
      if (!el || (m.attributeName ?? '').startsWith('data-audit')) continue;
      const times = changed.get(el) ?? [];
      if (!times.length || now - times.at(-1) > 120) times.push(now);
      changed.set(el, times);
    }
  }).observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
  // The outermost elements that changed after a moment, with how often.
  const movers = (since = 0) => {
    const list = [...changed].map(([el, times]) => ({ el, times: times.filter((t) => t > since) })).filter(({ el, times }) => times.length && el.isConnected && el !== document.body && el !== document.documentElement && !el.closest('head') && seen(el) && el.getBoundingClientRect().width * el.getBoundingClientRect().height > 60);
    return list.filter(({ el }) => !list.some((o) => o.el !== el && holds(o.el, el))).map(({ el, times }) => ({ el, path: path(el), name: name(el), times }));
  };

  // What became visible since a moment, outermost first: this finds a menu or a window also when it has no role.
  let before = new Map();
  const mark = () => { before = new Map(every().filter(seen).map((el) => { const r = el.getBoundingClientRect(); return [el, [r.left, r.top, r.right, r.bottom]]; })); };
  // Tabs lay their panels on one spot: one goes as the other comes. That is no popup.
  const swapped = (el) => { const r = el.getBoundingClientRect(), size = r.width * r.height; return [...before].some(([old, b]) => { const w = Math.min(b[2], r.right) - Math.max(b[0], r.left), h = Math.min(b[3], r.bottom) - Math.max(b[1], r.top); return w > 0 && h > 0 && w * h > size * 0.5 && (!old.isConnected || !seen(old)); }); };
  const fresh = () => {
    const now = every().filter((el) => !before.has(el) && seen(el)), set = new Set(now);
    return now.filter((el) => !near(up(el), (p) => set.has(p))).map((el) => { const r = el.getBoundingClientRect(); return { el, area: r.width * r.height }; }).sort((a, b) => b.area - a.area);
  };
  window.__audit = { sel, spot, every, up, near, holds, seen, words, name, label, path, at, pinned, code, vivid, texts, overlaps, wide, cut, lost, share, stops, deep, movers, mark, fresh, swapped };
}
