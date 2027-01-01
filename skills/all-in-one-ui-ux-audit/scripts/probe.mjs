#!/usr/bin/env node
// Measure tests that used to need judging: layout at every width, zoom, long text, sticky bars, line length, tables, anchors,
// old storage, slow network and the Back button. It navigates and scrolls, and never clicks a button, types or submits.
// A pass needs a measurement that covers the whole test. A failure needs only one clear break. Anything else is a fact shown next to the test.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { pathToFileURL } from 'node:url';
import { changedParts, decode } from './pixels.mjs';
import { address, helpers, pool, settle, visit } from './shared.mjs';

const SWEEP = Array.from({ length: 21 }, (_, i) => 320 + i * 80);
const hash = (s) => createHash('sha1').update(s).digest('hex').slice(0, 12);
const few = (list, n = 3) => `${list.slice(0, n).join('; ')}${list.length > n ? `; and ${list.length - n} more` : ''}`;

// Colored, filled buttons and links outside the header: the likely main actions.
const actionsInView = () => {
  const { seen, name, pinned } = window.__audit;
  const { every, holds, vivid } = window.__audit, all = every('a[href], button').filter((el) => seen(el) && !pinned(el) && !el.closest('nav, footer') && !el.closest('header')?.querySelector('nav') && vivid(getComputedStyle(el).backgroundColor) && el.getBoundingClientRect().width > 60).map((el) => ({ el, r: el.getBoundingClientRect() })).sort((a, b) => a.r.top - b.r.top);
  const first = all[0];
  if (!first) return null;
  const x = first.r.left + first.r.width / 2, y = first.r.top + first.r.height / 2, on = y < innerHeight ? document.elementFromPoint(x, y) : null;
  const by = on && !holds(first.el, on) && !holds(on, first.el) ? pinned(on) : null;
  return { label: name(first.el), visible: first.r.bottom <= innerHeight, covered: by ? name(by) : '' };
};

// Bars and bubbles that stay on the screen: how much they take, and whether they lie on each other.
const pinnedShare = () => {
  const { every, seen, name, holds } = window.__audit;
  const bars = every('*', document.body).filter((el) => ['fixed', 'sticky'].includes(getComputedStyle(el).position) && seen(el) && getComputedStyle(el).pointerEvents !== 'none')
    .map((el) => { const r = el.getBoundingClientRect(), stuck = getComputedStyle(el).position === 'fixed' || Math.abs(r.top - (parseFloat(getComputedStyle(el).top) || 0)) < 2; return { el, stuck, box: [Math.max(r.left, 0), Math.max(r.top, 0), Math.min(r.right, innerWidth), Math.min(r.bottom, innerHeight)] }; })
    .map((b) => ({ ...b, area: Math.max(0, b.box[2] - b.box[0]) * Math.max(0, b.box[3] - b.box[1]) }))
    .filter((b) => b.stuck && b.area > 0).filter((b, _, all) => !all.some((o) => o !== b && holds(o.el, b.el)));
  // A column that sticks beside the text covers nothing. Only what lies over other content counts.
  const over = bars.filter((b) => getComputedStyle(b.el).position === 'fixed' || b.el.getBoundingClientRect().width > innerWidth * 0.8), clash = [];
  for (let i = 0; i < over.length; i++) for (let j = i + 1; j < over.length; j++) {
    const a = over[i].box, b = over[j].box, w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), h = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
    if (w > 6 && h > 6) clash.push(`${name(over[i].el)} and ${name(over[j].el)}`);
  }
  return { share: Math.round((over.reduce((n, b) => n + b.area, 0) / (innerWidth * innerHeight)) * 100), bars: over.map((b) => name(b.el)), clash };
};

// Everything that is read once, at 1440px.
const readPage = () => {
  const { every, up, near, seen, words, name, code, texts } = window.__audit, css = (el) => getComputedStyle(el), px = parseFloat, uniq = (l) => [...new Set(l)], dom = every('*', document.body).slice(0, 15000), all = dom.filter(seen);
  const t = texts(), body = document.body.innerText;
  const counts = (l) => Object.entries(l.reduce((m, k) => ((m[k] = (m[k] ?? 0) + 1), m), {})).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} (${n})`);
  const canvas = document.createElement('canvas').getContext('2d');
  const long = [], tight = [];
  for (const { el, rects } of t.filter(({ el }) => !el.matches('a, button, h1, h2, h3, h4, td, th, label') && !code(el) && words(el).length > 90)) {
    const s = css(el), size = px(s.fontSize), tops = uniq(rects.map((r) => Math.round(r.top))).sort((a, b) => a - b).filter((y, i, l) => !i || y - l[i - 1] > size * 0.6), lines = tops.length;
    // The real distance between two lines. "normal" is about 1.2, which is too tight for body text.
    const pitch = lines > 1 ? (tops.at(-1) - tops[0]) / (lines - 1) / size : 0;
    canvas.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
    const text = words(el), each = canvas.measureText(text).width / text.length, perLine = Math.round(Math.max(...rects.map((r) => r.right - r.left)) / each);
    if (lines > 1 && perLine > 90) long.push(`${name(el)} has about ${perLine} characters a line`);
    if (pitch && pitch < 1.28) tight.push(`${name(el)} has line height ${pitch.toFixed(2)}`);
  }
  const caps = t.filter(({ el }) => css(el).textTransform === 'uppercase' || (/[A-Z]{4}/.test(words(el)) && words(el) === words(el).toUpperCase()));
  const headings = every('h1,h2,h3,h4').filter(seen), levels = {};
  for (const h of headings) (levels[h.tagName.toLowerCase()] ??= new Set()).add(css(h).fontWeight);
  const numeric = every('td, [role=cell]').filter((c) => seen(c) && /^[-+$€£]?\d[\d,]*(\.\d+)?\s?%?$/.test(words(c)) && c.cellIndex !== 0);
  const fields = every('input, select, textarea').filter((f) => seen(f) && !['hidden', 'checkbox', 'radio', 'submit', 'button', 'range', 'file'].includes(f.type));
  const links = every('a[href]'), outside = links.filter((a) => /^https?:/.test(a.href) && a.host !== location.host);
  const running = document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations === Infinity && a.effect.target && seen(a.effect.target));
  const sheets = [...document.styleSheets].flatMap((s) => { try { return [...s.cssRules]; } catch { return []; } }), deep = (r) => [r, ...[...(r.cssRules ?? [])].flatMap(deep)], rules = sheets.flatMap(deep);
  const used = new Set(all.flatMap((e) => css(e).animationName.split(', ')));
  const moving = uniq(rules.filter((r) => r.type === CSSRule.KEYFRAMES_RULE && used.has(r.name)).flatMap((r) => [...r.cssRules].flatMap((k) => [...k.style].filter((p) => /^(width|height|top|left|right|bottom|margin|padding)/.test(p)).map((p) => `${r.name} animates ${p}`))));
  const transitions = all.map((e) => [e, css(e)]).filter(([, s]) => s.transitionDuration.split(', ').some((d) => px(d) > 0));
  const everything = transitions.filter(([, s]) => s.transitionProperty.split(', ').includes('all')).map(([e]) => name(e));
  const boxes = all.filter((e) => px(css(e).borderTopLeftRadius) > 0 && px(css(e).borderTopLeftRadius) < 100), nested = [];
  for (const e of boxes) {
    const p = e.parentElement?.closest('*'); if (!p || !boxes.includes(p)) continue;
    const outer = px(css(p).borderTopLeftRadius), inner = px(css(e).borderTopLeftRadius), a = p.getBoundingClientRect(), b = e.getBoundingClientRect(), gap = Math.min(b.left - a.left, b.top - a.top);
    if (gap >= 0 && gap < outer && Math.abs(b.left - a.left - (b.top - a.top)) < 3 && inner - (outer - gap) > 3) nested.push(`${name(e)} ${inner}px inside ${outer}px with a ${Math.round(gap)}px gap`);
  }
  const sections = [...document.querySelectorAll('main > *, main > * > section, body > section')].filter((e) => seen(e) && e.getBoundingClientRect().height > 150);
  const lefts = counts(headings.concat([...document.querySelectorAll('main p')].filter(seen)).map((e) => Math.round(e.getBoundingClientRect().left / 4) * 4 + 'px').filter(Boolean));
  const grids = all.filter((e) => css(e).display === 'grid' && e.children.length > 2).map((e) => { const cols = css(e).gridTemplateColumns.split(' ').length, n = [...e.children].filter(seen).length; return cols > 1 && n > cols && n % cols === 1 && new Set([...e.children].map((c) => Math.round(c.getBoundingClientRect().width))).size === 1 ? `${name(e)}: ${n} items in ${cols} columns leaves one alone` : null; }).filter(Boolean);
  const pictures = [...document.images].filter(seen), svgs = [...document.querySelectorAll('svg')].filter((s) => seen(s) && s.getBoundingClientRect().width <= 48);
  const prose = t.filter(({ el }) => !code(el) && !el.closest('table, [aria-hidden=true]')).map(({ el }) => words(el)).join('\n');
  const mail = [...prose.matchAll(/[\w.+-]+@[\w-]+\.[a-z]{2,}/gi)].map((m) => m[0]);
  const labels = uniq(every('button, [role=button], a').filter((e) => seen(e) && (e.tagName !== 'A' || px(css(e).paddingLeft) > 8 && css(e).borderTopLeftRadius !== '0px')).map(words).filter(Boolean));
  const mismatched = every('a[aria-label], button[aria-label], [role=button][aria-label]').filter((e) => { const v = (e.innerText || '').trim().replace(/\s+/g, ' ').toLowerCase(); return seen(e) && v.length > 1 && /[a-z]/.test(v) && !e.getAttribute('aria-label').toLowerCase().includes(v); }).map((e) => `"${words(e).slice(0, 30)}" is named "${e.getAttribute('aria-label').slice(0, 40)}"`);
  const shape = (f) => [Math.round(f.getBoundingClientRect().height), css(f).borderTopWidth, css(f).borderTopColor, css(f).borderTopLeftRadius, css(f).paddingLeft].join('/');
  const textFields = fields.filter((f) => f.tagName !== 'TEXTAREA');
  const headingCase = headings.map(words).filter((h) => h.split(' ').length > 2).map((h) => { const w = h.split(' ').slice(1).filter((x) => /^[a-z]{4,}/i.test(x)); return w.length ? (w.filter((x) => /^[A-Z]/.test(x)).length / w.length > 0.6 ? 'Title Case' : 'Sentence case') : null; }).filter(Boolean);
  const nav = every('header a[href], nav a[href], footer a[href]');
  // Text that ends in dots, or lines cut by a limit, and whether the full text is offered anywhere.
  const dots = t.filter(({ el }) => { const s = css(el); return (s.textOverflow === 'ellipsis' && el.scrollWidth - el.clientWidth > 1) || (s.webkitLineClamp !== 'none' && el.scrollHeight - el.clientHeight > 4); }).map(({ el }) => ({ el, key: el.matches('h1,h2,h3,h4,button,a') || !!el.closest('h1,h2,h3,h4,button'), full: !!near(el, (p) => p.title || p.getAttribute('aria-label') || p.getAttribute('data-tooltip')) }));
  const buttons = every('button, [role=button], input[type=submit]').map((b) => window.__audit.label(b)), has = (q) => every(q).length > 0, says = (re) => buttons.some((b) => re.test(b));
  // What is on the page, seen or not, so that a test is left out only when there is nothing to test.
  const inventory = {
    search: has('input[type=search], [role=search], [role=searchbox]') || fields.some((f) => /search|suche|recherche|buscar|cerca/i.test(`${f.name} ${f.placeholder} ${f.getAttribute('aria-label')}`)) || says(/search|suche|recherche|buscar|cerca/i),
    filter: has('[role=tablist], [aria-pressed], [role=listbox], [role=combobox], [aria-haspopup=listbox]') || every('select, input[type=checkbox], input[type=range]').some((e) => !e.form) || says(/filter|sort|sortier|trier|ordenar/i),
    pages: has('[aria-label*=pagin i], a[rel=next], [class*=pagination i]') || links.some((a) => /[?&/]page[=/]\d/.test(a.href)) || says(/(load|show|view|see) more|mehr (laden|anzeigen)|voir plus|ver m[aá]s/i),
    fields: every('input, select, textarea').some((f) => !['hidden', 'submit', 'button', 'checkbox', 'radio', 'range'].includes(f.type)), form: document.forms.length > 0, signin: has('input[type=password]'),
    steps: has('[class*=stepper i], [class*=wizard i], [aria-label*=step i]') || /\bstep \d+ (of|\/) \d+/i.test(body), reset: has('[type=reset]') || says(/^(reset|clear)/i),
    price: /[$€£¥₹₨]\s?\d|\d\s?(USD|EUR|GBP|PKR|INR|AED|€)/.test(body), panels: every('aside, [role=complementary], [class*=sidebar i]').length > 1 || has('[role=separator][aria-valuenow], [class*=splitter i]'),
    rtl: [document.documentElement, document.body].some((e) => getComputedStyle(e).direction === 'rtl') || every('link[hreflang], a[hreflang]').concat([document.documentElement]).some((e) => /^(ar|he|fa|ur|ps|yi)\b/i.test(e.getAttribute('hreflang') ?? e.lang ?? '')),
    erase: says(/delete|remove account|l[öo]schen|supprimer|eliminar|borrar/i), longForm: [...document.forms].some((f) => [...f.elements].filter((e) => e.matches('input, select, textarea') && !['hidden', 'submit', 'button', 'checkbox', 'radio'].includes(e.type)).length > 1),
    destroy: says(/delete|remove|clear|discard|l[öo]schen|entfernen|supprimer|effacer|eliminar|borrar/i), options: every('select').some((x) => x.options.length > 15),
    list: every('ul, ol, tbody, [role=list], [role=rowgroup]').some((l) => l.children.length > 20), contact: links.some((a) => /^(mailto|tel):/.test(a.href)) || mail.length > 0, download: links.some((a) => a.hasAttribute('download') || /\.(zip|pdf|csv|xlsx?|docx?|dmg|exe|gz|mmdb)$/i.test(a.pathname)),
    pictures: pictures.some((i) => !/\.svg|svg\+xml/.test(i.currentSrc) && i.getBoundingClientRect().width >= 150), media: has('video, audio'),
  };
  return {
    inventory, dots: { key: dots.filter((d) => d.key && !d.full).map((d) => name(d.el)), rest: dots.filter((d) => !d.key && !d.full).map((d) => name(d.el)), offered: dots.filter((d) => d.full).length },
    lang: document.documentElement.lang, height: (document.documentElement.scrollHeight / innerHeight).toFixed(1), long, tight,
    caps: { long: caps.filter(({ el }) => words(el).length > 40).map(({ el }) => name(el)), spaceless: caps.filter(({ el }) => words(el).length > 4 && !(px(css(el).letterSpacing) > 0) && !code(el) && css(el).textTransform === 'uppercase').map(({ el }) => name(el)) },
    weights: counts(t.map(({ el }) => css(el).fontWeight)), mixed: Object.entries(levels).filter(([, w]) => w.size > 1).map(([l, w]) => `${l} uses ${[...w].join(' and ')}`),
    numbers: { cells: numeric.length, bad: numeric.filter((c) => !(css(c).fontVariantNumeric.includes('tabular') || /mono/i.test(css(c).fontFamily)) || !['right', 'end'].includes(css(c).textAlign)).map(name) },
    images: { noSize: pictures.filter((i) => !(i.getAttribute('width') && i.getAttribute('height')) && css(i).aspectRatio === 'auto' && css(i).position !== 'absolute').map((i) => i.alt || (i.currentSrc || i.src).split('/').pop().slice(0, 40)), soft: pictures.filter((i) => i.naturalWidth && !/\.svg|svg\+xml/.test(i.currentSrc) && i.naturalWidth < i.getBoundingClientRect().width * 1.5).map((i) => `${i.currentSrc.split('/').pop().slice(0, 40)} is ${i.naturalWidth}px, shown at ${Math.round(i.getBoundingClientRect().width)}px`) },
    lists: every('ul, ol, tbody, [role=list]').filter(seen).map((l) => [l, [...l.children].filter(seen).length]).filter(([, n]) => n > 50).map(([l, n]) => `${name(l)} has ${n} rows`),
    fields: { n: textFields.length, shapes: uniq(textFields.map(shape)), noType: fields.filter((f) => f.type === 'text' && /e-?mail|phone|tel|url|website/i.test(`${f.name} ${f.id} ${f.placeholder}`) && !f.inputMode).map(name), noAuto: fields.filter((f) => /e-?mail|phone|tel\b|first.?name|last.?name|company|organi/i.test(`${f.name} ${f.id} ${f.placeholder}`) && !f.getAttribute('autocomplete')).map(name) },
    forms: [...document.forms].filter(seen).map((f) => ({ name: name(f).slice(0, 50), fields: [...f.elements].filter((e) => e.matches('input, select, textarea') && !['hidden', 'submit', 'button'].includes(e.type)).length })),
    links: { insecure: links.filter((a) => a.href.startsWith('http://') && !/^(localhost|127\.)/.test(a.hostname)).map((a) => a.href), tabs: [outside.filter((a) => a.target === '_blank').length, outside.filter((a) => a.target !== '_blank').length], plainMail: uniq(mail).filter((m) => !links.some((a) => a.href === `mailto:${m}`) && !/example\.|test@/.test(m)), social: uniq(outside.filter((a) => /(twitter|x|facebook|linkedin|github|youtube|instagram|tiktok|slack|discord)\.com|discord\.gg/.test(a.host)).map((a) => a.href)), help: nav.concat(links).filter((a) => /^(contact( us)?|support|help( cent(er|re))?|get help|customer (service|support)|kontakt|hilfe|contacto|ayuda|aide)$/i.test(words(a)) || /\/(contact|support|help)([-_/.]|$)/i.test(a.pathname)).map((a) => words(a) || a.href).slice(0, 1), js: links.filter((a) => /^javascript:/i.test(a.getAttribute('href'))).map(name) },
    animation: { endless: uniq(running.map((a) => `${name(a.effect.target)} (${a.animationName ?? 'animation'}, ${Math.round(a.effect.getComputedTiming().duration / 100) / 10}s)`)), moving, everything: uniq(everything), timing: counts(transitions.map(([, s]) => `${s.transitionDuration.split(', ')[0]} ${s.transitionTimingFunction.split(/, (?=[a-z])/)[0]}`)) },
    nested, grids, lefts, gaps: sections.map((s) => `${Math.round(px(css(s).paddingTop))}/${Math.round(px(css(s).paddingBottom))}`),
    icons: { emoji: uniq((prose.match(/\p{Extended_Pictographic}/gu) ?? []).filter((c) => !'©®™'.includes(c))), sizes: counts(svgs.map((s) => `${Math.round(s.getBoundingClientRect().width)}px`)), strokes: counts(svgs.map((s) => s.getAttribute('stroke-width') ?? (css(s).stroke !== 'none' ? css(s).strokeWidth : 'filled'))) },
    effects: { gradients: uniq(all.filter((e) => /gradient/.test(css(e).backgroundImage)).map((e) => `${name(e).slice(0, 40)}${css(e).webkitBackgroundClip === 'text' ? ' (text)' : ''}`)), blur: all.filter((e) => /blur/.test(css(e).backdropFilter)).length, shadows: all.filter((e) => css(e).boxShadow !== 'none').length, sideBars: all.filter((e) => px(css(e).borderLeftWidth) >= 3 && px(css(e).borderTopWidth) < 2 && px(css(e).borderTopLeftRadius) > 0).length },
    copy: { hype: uniq((prose.match(/\b(seamless(ly)?|unlock|elevate|supercharge|effortless(ly)?|cutting-edge|game-chang\w+|revolutioni[sz]e|leverage|robust|empower\w*|fast-paced|delve|world-class|next-level)\b/gi) ?? []).map((w) => w.toLowerCase())), notJust: (prose.match(/not (just|only)[^.\n]{3,60}(but|it's|it is)/gi) ?? []).length, dashes: (prose.match(/\s—\s|\w—\w/g) ?? []).length, sentences: (prose.match(/[.!?](\s|$)/g) ?? []).length, numbers: uniq(prose.match(/\b\d[\d,.]*\s?(?:%|\+|million|billion|k\b|M\b|ms\b)/gi) ?? []) },
    typography: { dots: (prose.match(/\w\.\.\.(\s|$)/g) ?? []).length, straight: (prose.match(/\w'\w|"\w[^"\n]*"/g) ?? []).slice(0, 3), units: uniq(prose.match(/\b\d+ (?:ms|px|km|MB|GB|TB|kg)\b/g) ?? []) },
    labels: { long: labels.filter((l) => l.split(' ').length > 4 && l.length < 80), bare: labels.filter((l) => /^(submit|ok|click|go|yes|no)$/i.test(l)), all: labels.slice(0, 30) }, headingCase: counts(headingCase),
    legal: t.filter(({ el }) => /terms|privacy|cookie|©|copyright/i.test(words(el)) && px(css(el).fontSize) < 12).map(({ el }) => name(el)), mismatched, bareUrls: links.filter((a) => /^https?:\/\//.test(words(a))).map(words),
    code: { tabindex: every('[tabindex]').filter((e) => e.tabIndex > 0).map(name), autofocus: [...document.querySelectorAll('[autofocus]')].map(name), pointer: uniq(all.filter((e) => css(e).cursor === 'pointer' && css(up(e) ?? e).cursor !== 'pointer' && !e.closest('a, button, summary, label, input, select, textarea, [role], [tabindex]')).map(name)), styled: document.querySelectorAll('[style]').length },
    live: document.querySelectorAll('[aria-live], [role=status], [role=alert], output').length, skip: links.filter((a) => a.getAttribute('href').startsWith('#') && /skip/i.test(a.textContent)).length > 0,
    cover: /viewport-fit\s*=\s*cover/.test(document.querySelector('meta[name=viewport]')?.content ?? ''), current: [...document.querySelectorAll('[aria-current]')].map(words).slice(0, 3), crumbs: !!document.querySelector('[aria-label*=breadcrumb i]'),
    anchors: uniq(links.filter((a) => a.hash.length > 1 && a.origin === location.origin && a.pathname === location.pathname && a.search === location.search).map((a) => a.hash)).slice(0, 40), storage: Object.keys(localStorage).length + Object.keys(sessionStorage).length, unknownRoles: [...document.querySelectorAll('[role=button], [role=tab], [role=switch], [role=checkbox]')].filter((e) => !words(e) && !e.getAttribute('aria-labelledby')).map(name),
    backgrounds: all.filter((e) => /url\(/.test(css(e).backgroundImage) && e.offsetWidth > 200).length, sheet: [...document.querySelectorAll('style')].map((e) => e.textContent).join('\n'),
    // Code written into the page itself. Data blocks are left out: some frameworks put a new build number there every time.
    inline: [...document.scripts].filter((s) => !s.src && (!s.type || /javascript|module/.test(s.type)) && !/^\s*(self\.__next|window\.__(NUXT|remix|NEXT))/.test(s.textContent)).map((s) => s.textContent).join('\n'),
    text: body, skeleton: [...document.body.querySelectorAll('*')].map((e) => `${e.tagName}${e.getAttribute('role') ?? ''}${e.getAttribute('type') ?? ''}${e.getAttribute('href') ?? ''}`).join(),
    parts: Object.fromEntries([['header', 'body > header, header'], ['menu', 'nav'], ['footer', 'body > footer, footer'], ['cookie bar', '[id*=cookie i], [class*=cookie i], [class*=consent i], [aria-label*=cookie i]']].map(([k, q]) => { const e = [...document.querySelectorAll(q)].find((x) => seen(x) && !x.closest('main, article')); return [k, e ? `${words(e)}|${css(e).backgroundColor}|${css(e).color}|${Math.round(e.getBoundingClientRect().height)}|${[...e.querySelectorAll('*')].map((x) => x.tagName + (x.getAttribute('href') ?? '')).join()}` : '']; })),
  };
};

// Double every text, also where sizes are fixed in pixels. Changing only the root size would leave those pages untouched and call them fine.
const doubleText = () => {
  const { every } = window.__audit, plan = [];
  for (const el of every('*', document.body)) {
    if (el.closest('svg, script, style') || !([...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) || el.matches('input, select, textarea, button'))) continue;
    const s = getComputedStyle(el);
    plan.push([el, parseFloat(s.fontSize) * 2, s.lineHeight === 'normal' ? null : parseFloat(s.lineHeight) * 2]);
  }
  for (const [el, size, line] of plan) { el.style.setProperty('font-size', `${size}px`, 'important'); if (line) el.style.setProperty('line-height', `${line}px`, 'important'); }
  return plan.length;
};

async function probePage(browser, url, index, out) {
  const tests = {}, facts = {}, shots = [], lost = [], at0 = new Date().toISOString();
  const fail = (id, evidence, extra = {}) => { tests[id] = { status: 'fail', evidence, ...extra }; }, pass = (id, note) => { tests[id] = { status: 'pass', note }; };
  const set = (id, bad, good, evidence, extra) => (bad ? fail(id, evidence, extra) : pass(id, good));
  const skip = (id, why) => { tests[id] = { status: 'skipped', why }; };
  const fact = (id, text) => { if (text) facts[id] = facts[id] ? `${facts[id]} ${text}` : text; };
  // A measurement that covers only part of a test can still prove that the test fails.
  const flag = (id, bad, evidence, good, extra) => (bad ? fail(id, evidence, extra) : fact(id, good));
  // One part that breaks must not take the others with it.
  const part = async (what, run) => { try { await run(); } catch (e) { lost.push(`${what}: ${e.message.split('\n')[0].slice(0, 120)}`); } };
  const start = async (options = {}, script) => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, bypassCSP: true, ...options });
    await context.addInitScript(helpers);
    if (script) await context.addInitScript(script);
    const page = await context.newPage(), errors = [], bodies = [], styles = [], headers = {}, data = new Set();
    page.on('pageerror', (e) => errors.push(e.message.slice(0, 120)));
    page.on('response', (r) => {
      const kind = r.request().resourceType(), own = new URL(r.url()).host === new URL(url).host;
      // A script of another host is named, not read: statistics services change theirs every day.
      if (kind === 'script') bodies.push(own ? r.body().then((b) => hash(b), () => '') : r.url().split('?')[0]);
      if (kind === 'stylesheet') styles.push(r.body().then((b) => hash(b), () => ''));
      if (['fetch', 'xhr'].includes(kind) && own && /json/.test(r.headers()['content-type'] ?? '')) data.add(r.url());
      if (r.url() === url) Object.assign(headers, r.headers());
    });
    await visit(page, url);
    await settle(page);
    return { page, context, errors, bodies, styles, headers, data };
  };
  const at = async (page, width, height = 900) => { await page.setViewportSize({ width, height }); await page.waitForTimeout(180); };
  const state = (page) => page.evaluate(() => { const a = window.__audit; return { wide: a.wide(), over: a.overlaps(), cut: a.cut(), lost: a.wide() > 1 ? [] : a.lost() }; });
  const broken = (s) => s.wide > 1 || s.over.length > 0 || s.cut.length > 0 || s.lost.length > 0;
  const say = (s) => [s.wide > 1 ? `${s.wide}px of sideways scroll` : '', s.over.length ? `text overlaps: ${few(s.over, 2)}` : '', s.cut.length ? `text cut off: ${few(s.cut, 2)}` : '', s.lost.length ? `runs past the right edge: ${few(s.lost, 2)}` : ''].filter(Boolean).join('. ');

  const main = await start(), { page } = main, prints = {};
  // Bring content that waits for scrolling onto the page first.
  await page.evaluate(async () => { for (let y = 0; y < Math.min(document.body.scrollHeight, 40000); y += 700) { scrollTo(0, y); await new Promise((ok) => setTimeout(ok, 40)); } scrollTo(0, 0); });
  await page.waitForTimeout(400);
  const base = await state(page), r = await page.evaluate(readPage), fresh = (s) => ({ wide: s.wide, over: s.over.filter((o) => !base.over.includes(o)), cut: s.cut.filter((c) => !base.cut.includes(c)), lost: s.lost.filter((c) => !base.lost.includes(c)) });
  const tall = Math.round(r.height * 900);
  let ranges = [], sweep = [], moving = [], movingBoxes = {};

  // Meanwhile, another copy of the page stays untouched for 20 seconds, tall enough to have every section in view.
  const watching = part('watching the page', async () => {
    const quiet = await start({ viewport: { width: 1440, height: Math.min(9000, Math.max(900, tall)) } }), calm = await start({ viewport: { width: 1440, height: Math.min(9000, Math.max(900, tall)) }, reducedMotion: 'reduce' });
    const look = (p) => p.evaluate(async () => {
      const { movers, seen, name, every, label } = window.__audit, from = performance.now();
      await new Promise((ok) => setTimeout(ok, 20000));
      const running = document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getComputedTiming().iterations === Infinity && a.effect.target && seen(a.effect.target) && a.effect.target.getBoundingClientRect().width > 1);
      return {
        self: movers(from + 5000).map(({ path, name, times }) => ({ path, name, times: times.length, every: times.length > 1 ? Math.round((times.at(-1) - times[0]) / (times.length - 1) / 100) / 10 : null })).slice(0, 40),
        endless: [...new Set(running.map((a) => `${name(a.effect.target)} (${a.animationName ?? 'animation'})`))], paths: running.map((a) => window.__audit.path(a.effect.target)).slice(0, 40),
        videos: every('video').filter((v) => seen(v) && !v.paused && !v.controls).map(name), stop: every('button, [role=button]').filter((b) => seen(b) && /pause|stop|play|anhalten|arr[eê]ter|pausar/i.test(label(b))).map(label),
      };
    });
    // A drawing on a canvas changes no element, so only two pictures show that it moves.
    const drawn = async (p) => {
      const found = [];
      for (const c of (await p.locator('canvas:visible').all()).slice(0, 4)) {
        const box = await c.boundingBox().catch(() => null);
        if (!box || box.width * box.height < 10000) continue;
        const one = await c.screenshot({ timeout: 4000 }).catch(() => null);
        await p.waitForTimeout(900);
        const two = one && await c.screenshot({ timeout: 4000 }).catch(() => null);
        if (two && changedParts(decode(one), decode(two)).length) found.push(`canvas of ${Math.round(box.width)}x${Math.round(box.height)}px`);
      }
      return found;
    };
    const [a, b] = await Promise.all([look(quiet.page), look(calm.page)]);
    [a.canvas, b.canvas] = await Promise.all([drawn(quiet.page), drawn(calm.page)]);
    await quiet.context.close(); await calm.context.close();
    moving = [...new Set([...a.self.map((m) => m.path), ...a.paths])];
    const tell = (x) => [...x.self.map((m) => `${m.name}${m.every ? ` every ${m.every}s` : ''}`), ...x.endless, ...x.canvas, ...x.videos.map((v) => `${v} plays by itself`)], moves = tell(a), still = tell({ ...b, endless: [] });
    if (!moves.length) pass('A11-05', 'Nothing moved by itself in 20 seconds');
    else if (!a.stop.length) fail('A11-05', `Keeps moving for more than 5s with no pause button: ${few(moves, 4)}`, { fix: 'Add a pause button, or stop the movement within 5 seconds.' });
    else fact('A11-05', `Keeps moving: ${few(moves, 4)}. Controls that may stop it: ${few(a.stop)}.`);
    if (still.length) fail('motion-not-reduced', `With reduced motion it still changes by itself: ${few(still, 3)}`, { severity: 'Medium', fix: 'Stop it when prefers-reduced-motion is set.' });
  });

  await part('layout at every width', async () => {
    for (const width of SWEEP) { await at(page, width); sweep.push({ width, ...fresh(await state(page)), boxes: await page.evaluate(() => [...document.images, ...window.__audit.every('video, iframe')].filter((i) => window.__audit.seen(i) && i.parentElement && i.getBoundingClientRect().width > i.parentElement.clientWidth + 2 && !window.__audit.near(i.parentElement, (p) => p !== document.body && getComputedStyle(p).overflowX !== 'visible')).map((i) => window.__audit.name(i))) }); }
    for (const x of sweep.filter(broken)) { const last = ranges.at(-1); if (last && x.width - last.to === 80) last.to = x.width; else ranges.push({ from: x.width, to: x.width, first: x }); }
    set('RSP-11', ranges.length, 'No sideways scroll, overlap or cut text at 21 widths, 320 to 1920px', ranges.map((x) => `${x.from}${x.to > x.from ? ` to ${x.to}` : ''}px: ${say(x.first)}`).join(' | '), { severity: 'High', fix: 'Fix the layout in the widths named.' });
    const spill = sweep.filter((x) => x.boxes.length);
    set('RSP-05', spill.length, 'Images, video and frames stay inside their boxes at 21 widths', spill.slice(0, 2).map((x) => `${x.width}px: ${few(x.boxes, 2)}`).join(' | '), { fix: 'Set max-width: 100% and height: auto.' });
  });
  if (base.over.length) fail('RSP-02', `Text drawn over other text at 1440px: ${few(base.over)}`, { severity: 'High', fix: 'Give the texts room of their own.' });

  // Bars, bubbles and the main action on screens people really have. 900px is no phone.
  await part('bars and the main action', async () => {
    const heavy = [], covered = [], below = [], clash = new Set(), most = [];
    let named = '';
    for (const [w, h] of [[320, 568], [375, 667], [667, 375], [768, 1024], [1366, 768]]) {
      await at(page, w, h);
      const size = `${w}x${h}`, action = await page.evaluate(actionsInView), top = await page.evaluate(pinnedShare);
      await page.evaluate(() => scrollTo({ top: innerHeight * 2, behavior: 'instant' }));
      await page.waitForTimeout(250);
      const down = await page.evaluate(pinnedShare);
      await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
      if (action) { named ||= action.label; if (action.covered) covered.push(`${size}: ${action.label} is under ${action.covered}`); else if (!action.visible) below.push(`${size}: ${action.label}`); }
      const worst = top.share > down.share ? top : down;
      most.push(worst.share);
      if (worst.share > 20) heavy.push(`${size}: ${worst.share}% covered by ${few(worst.bars, 2)}`);
      for (const c of [...top.clash, ...down.clash]) clash.add(`${size}: ${c}`);
    }
    set('RSP-08', heavy.length + covered.length, `Pinned bars take ${Math.max(...most)}% at most, and none covers the main button`, [...covered, ...heavy].join('. '), { fix: 'Make the bar smaller, move it, or let it scroll away.' });
    if (clash.size) fail('RSP-02', `Pinned parts lie on each other. ${few([...clash], 2)}`, { fix: 'Stack them, or show one at a time.' });
    if (!named) fact('RSP-09', 'No filled, colored button was found outside the header.');
    else if (!below.length && !covered.length) pass('RSP-09', `${named.slice(0, 40)} is in the first screen on 5 screen sizes`);
    else fact('RSP-09', `Below the first screen: ${few(below, 5) || 'none'}.`);
  });

  // Cards such as "Install our app" come up only on phones, and often after some scrolling.
  await part('what comes up on a phone', async () => {
    const { devices } = await import('playwright'), phone = await start({ viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true, userAgent: devices['Pixel 7'].userAgent });
    await phone.page.evaluate(() => scrollTo({ top: 700, behavior: 'instant' }));
    await phone.page.waitForTimeout(2500);
    const seen = await phone.page.evaluate(pinnedShare), file = posix.join('screenshots', `probe-p${index + 1}-phone-scrolled.png`);
    await phone.page.screenshot({ path: join(out, file) });
    shots.push(file);
    await phone.context.close();
    const worse = (id, text, extra) => { if (tests[id]?.status === 'fail') tests[id].evidence += `. ${text}`; else fail(id, text, extra); };
    if (seen.share > 20) worse('RSP-08', `On an Android phone, after scrolling: ${seen.share}% covered by ${few(seen.bars, 3)}`, { fix: 'Show one at a time, and keep it small.', screenshot: file });
    if (seen.clash.length) worse('RSP-02', `On an Android phone these lie on each other: ${few(seen.clash, 2)}`, { fix: 'Stack them, or show one at a time.', screenshot: file });
  });

  await part('wide screens', async () => {
    for (const width of [1920, 2560]) {
      await at(page, width);
      const w = await page.evaluate(() => { const l = window.__audit.texts().filter(({ el }) => !window.__audit.pinned(el)).flatMap((t) => t.rects), left = Math.min(...l.map((x) => x.left)), right = Math.max(...l.map((x) => x.right)); return Math.round(right - left); });
      fact('RSP-10', `At ${width}px the text spans ${w}px.`);
    }
  });

  await part('tables and fields on a phone', async () => {
    await at(page, 375, 667);
    const { tables, small } = await page.evaluate(() => {
      const { every, seen, near, name, up } = window.__audit;
      return {
        tables: every('table, [role=table], [role=grid]').filter(seen).map((t) => ({ name: name(t).slice(0, 60), fits: t.getBoundingClientRect().right <= innerWidth + 1 && t.scrollWidth <= t.clientWidth + 1, scrolls: !!near(t, (p) => ['auto', 'scroll'].includes(getComputedStyle(p).overflowX)), cut: !!near(up(t), (p) => ['hidden', 'clip'].includes(getComputedStyle(p).overflowX) && t.getBoundingClientRect().right > p.getBoundingClientRect().right + 4) })),
        small: every('input, select, textarea').filter((f) => seen(f) && !['checkbox', 'radio', 'hidden', 'submit', 'button', 'range', 'file'].includes(f.type) && parseFloat(getComputedStyle(f).fontSize) < 16).map((f) => `${name(f)} is ${getComputedStyle(f).fontSize}`),
      };
    });
    if (tables.length) { const stuck = tables.filter((t) => (!t.fits || t.cut) && !t.scrolls); set('RSP-06', stuck.length, `${tables.length} table(s) fit or scroll at 375px`, `At 375px, ${few(stuck.map((t) => t.name))} is cut off and cannot scroll`, { severity: 'Medium', fix: 'Let the table scroll sideways, or stack its rows.' }); }
    else skip('RSP-06', 'There is no table on this page.');
    if (r.fields.n) { const wrong = [...r.fields.noType.map((f) => `${f} has the wrong type`), ...r.fields.noAuto.map((f) => `${f} has no autocomplete`), ...small]; (/^en\b/i.test(r.lang || 'en') ? set : (id, bad, good, evidence, extra) => flag(id, bad, evidence, 'Field names were checked for English words only. The text is at least 16px on phones.', extra))('FRM-03', wrong.length, 'Fields set type and autocomplete, with 16px text on phones', few(wrong), { severity: 'Low', fix: 'Set type, autocomplete and a 16px font size.' }); }
  });

  // Long words and long labels in the places that usually hold short ones.
  await part('long words', async () => {
    const swap = () => page.evaluate(() => {
      const word = 'Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamten', { every, seen, words, code } = window.__audit, kept = [];
      for (const q of ['h1, h2, h3', 'button, a', 'td, th', 'label', 'p, li']) for (const el of every(q).filter((e) => seen(e) && !code(e) && words(e).length > 2).slice(0, 25)) {
        const node = [...el.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim().length > 2);
        if (node) { kept.push([node, node.textContent]); node.textContent = el.matches('button, a, label, th') ? `${node.textContent} und mehr anzeigen` : word; }
      }
      window.__kept = kept;
    });
    const long = [];
    for (const width of [375, 1440]) {
      await at(page, width);
      const before = await state(page);
      await swap();
      await page.waitForTimeout(150);
      const x = await state(page), added = { wide: x.wide - before.wide, over: x.over.length > before.over.length + 1 ? x.over : [], cut: x.cut.filter((c) => !before.cut.includes(c)), lost: x.lost.length > before.lost.length ? x.lost : [] };
      if (broken(added)) long.push(`${width}px: ${say(added)}`);
      if (width === 375) { const file = posix.join('screenshots', `probe-p${index + 1}-long-text.png`); await page.screenshot({ path: join(out, file), fullPage: true, animations: 'disabled' }); shots.push(file); }
      await page.evaluate(() => { for (const [n, text] of window.__kept ?? []) n.textContent = text; });
    }
    set('RSP-18', long.length, 'A 68-letter word and longer labels fit at 375 and 1440px', long.join(' | '), { fix: 'Set overflow-wrap: anywhere, and let buttons wrap or grow.', severity: 'Low', screenshot: shots[0] });
  });

  // Wider text spacing (WCAG 1.4.12), then 200% text and 400% zoom (320px).
  await part('text spacing', async () => {
    const bad = [];
    for (const [w, h] of [[1440, 900], [375, 667]]) {
      await at(page, w, h);
      const before = await state(page);
      const style = await page.addStyleTag({ content: '*{line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important}p{margin-bottom:2em!important}' });
      await page.waitForTimeout(250);
      const x = await state(page), added = { wide: x.wide - before.wide, over: x.over.filter((o) => !before.over.includes(o)), cut: x.cut.filter((o) => !before.cut.includes(o)), lost: x.lost.filter((o) => !before.lost.includes(o)) };
      await style.evaluate((e) => e.remove());
      if (broken(added)) bad.push(`${w}px: ${say(added)}`);
    }
    set('A11-03', bad.length, 'Wider text spacing hides nothing at 375 and 1440px', bad.join(' | '), { fix: 'Remove fixed heights and widths around text.' });
  });
  await part('large text', async () => {
    await at(page, 1440);
    await page.evaluate(doubleText);
    await page.waitForTimeout(300);
    const big = fresh(await state(page)), narrow = sweep[0], zoom = [broken(big) ? `200% text: ${say(big)}` : '', narrow && broken(narrow) ? `400% zoom: ${say(narrow)}` : ''].filter(Boolean);
    if (narrow || zoom.length) set('RSP-15', zoom.length, 'No overlap, cut text or sideways scroll at 200% text or 400% zoom', zoom.join(' | '), { fix: 'Let the boxes grow and wrap with their text.' });
  });

  await part('what the page holds', async () => {
    set('RSP-22', r.lists.length + r.images.noSize.length, 'No list over 50 rows, and every image has a size', [r.lists.length ? few(r.lists) : '', r.images.noSize.length ? `${r.images.noSize.length} image(s) without width and height: ${few(r.images.noSize)}` : ''].filter(Boolean).join('. '), { severity: 'Low', fix: 'Page long lists. Set width and height on images.' });
    if (!tests['RSP-02'] && r.dots.key.length) fail('RSP-02', `Cut with dots, with no way to read the rest: ${few(r.dots.key)}`, { fix: 'Let it wrap, or offer the full text.' });
    else if (!tests['RSP-02']) fact('RSP-02', `At 1440px no text lies over other text, look at the phone sheet yourself. ${r.dots.rest.length ? `Cut with dots and no full text: ${few(r.dots.rest)}.` : 'Nothing is cut with dots without its full text.'}`);
    set('TYP-06', r.weights.length > 4 || r.mixed.length, `Font weights: ${r.weights.map((w) => w.split(' ')[0]).join(', ')}, one per heading level`, `${r.weights.length} weights: ${r.weights.join(', ')}. ${r.mixed.join('; ')}`, { severity: 'Low', fix: 'Keep three or four weights, one for each purpose.' });
    set('TYP-07', r.long.length + r.tight.length, 'Lines have at most 90 characters and a height of 1.3 or more', few([...r.long, ...r.tight]), { severity: 'Low', fix: 'Limit the text width to about 70 characters, line height 1.5.' });
    set('TYP-09', r.caps.long.length + r.caps.spaceless.length, 'No long capitals, and uppercase labels have letter spacing', [r.caps.long.length ? `Long capitals: ${few(r.caps.long)}` : '', r.caps.spaceless.length ? `No letter spacing: ${few(r.caps.spaceless)}` : ''].filter(Boolean).join('. '), { severity: 'Low', fix: 'Write it in sentence case, or add 0.05em letter spacing.' });
    if (r.numbers.cells) set('TYP-10', r.numbers.bad.length, `${r.numbers.cells} number cells line up`, `${r.numbers.bad.length} of ${r.numbers.cells} number cells are not right aligned with equal-width digits: ${few(r.numbers.bad)}`, { severity: 'Low', fix: 'Use text-align: end and font-variant-numeric: tabular-nums.' });
    else skip('TYP-10', 'No table has cells with only numbers.');
    fact('LAY-02', `Left edges of headings and text: ${few(r.lefts, 8)}.`);
    fact('LAY-04', r.gaps.length ? `Section padding, top/bottom: ${r.gaps.join(', ')}px.` : '');
    flag('LAY-06', r.grids.length, `One item is left alone on its row. ${few(r.grids)}`, 'No grid leaves a single item on its last row.', { severity: 'Low', fix: 'Change the number of columns or items.' });
    fact('LAY-10', `The page is ${r.height} screens long at 1440px.`);
    if (r.fields.n > 1) flag('CMP-02', r.fields.shapes.length > 1, `${r.fields.shapes.length} field styles (height/border/color/radius/padding): ${few(r.fields.shapes, 5)}`, `${r.fields.n} fields share height, border, radius and padding.`, { severity: 'Low', fix: 'Give every field the same style.' });
    else skip('CMP-02', 'There are fewer than two text fields to compare.');
    fact('CMP-06', `Icon sizes: ${few(r.icons.sizes, 6)}. Stroke widths: ${few(r.icons.strokes, 5)}. Emoji: ${r.icons.emoji.join(' ') || 'none'}.`);
    const pale = await page.evaluate(() => {
      const { every, near, seen, name } = window.__audit, parts = (c) => (c.match(/[\d.]+/g) ?? []).map(Number), light = (c) => { const [r, g, b] = c.map((n) => { const v = n / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      return every('input[placeholder], textarea[placeholder]').filter((f) => seen(f) && f.placeholder.trim()).map((f) => {
        const s = getComputedStyle(f, '::placeholder'), solid = near(f, (p) => (parts(getComputedStyle(p).backgroundColor)[3] ?? 1) > 0.95 || getComputedStyle(p).backgroundImage !== 'none');
        if (solid && getComputedStyle(solid).backgroundImage !== 'none') return null;
        const bg = solid ? parts(getComputedStyle(solid).backgroundColor).slice(0, 3) : [255, 255, 255], [r, g, b, a = 1] = parts(s.color), alpha = a * Number(s.opacity), fg = [r, g, b].map((n, i) => n * alpha + bg[i] * (1 - alpha)), [x, y] = [light(fg), light(bg)].sort((p, q) => q - p), ratio = Math.round((x + 0.05) / (y + 0.05) * 100) / 100;
        return ratio < 4.5 ? `${name(f)} "${f.placeholder}" is ${ratio}:1` : null;
      }).filter(Boolean);
    });
    flag('CLR-07', pale.length, `The hint inside a field is too pale: ${few(pale)}. It needs 4.5:1`, 'Every hint inside a field has at least 4.5:1, where its background is one color.', { fix: 'Use a darker gray for the hint.' });
    const apps = await page.evaluate(() => window.__audit.every('a[href]').filter((a) => window.__audit.seen(a) && !/^(https?|mailto|tel|sms|javascript|blob|data|about):$/.test(a.protocol)).map((a) => `"${window.__audit.label(a)}" (${a.protocol})`));
    if (apps.length) fact('LNK-01', `These open an app, and do nothing without it: ${few(apps)}. Check that the page says so.`);
    fact('CMP-09', `${r.code.styled} elements have inline styles.`);
    flag('POL-06', r.images.soft.length, `Too small for sharp screens: ${few(r.images.soft)}`, `Every <img> bitmap is at least 1.5 times its shown size.${r.backgrounds ? ` ${r.backgrounds} large CSS background picture(s) were not checked.` : ''}`, { severity: 'Low', fix: 'Serve a picture twice the shown size.' });
    fact('AIT-01', `Gradients: ${few(r.effects.gradients, 5) || 'none'}.`);
    const english = /^en\b/i.test(r.lang || 'en');
    if (english) flag('AIT-11', r.copy.hype.length, `Hype words: ${r.copy.hype.join(', ')}`, 'None of 18 common hype words was found.', { severity: 'Low', fix: 'Say what it does, in plain words.' });
    fact('AIT-13', `Numbers with a unit in the running text: ${few(r.copy.numbers, 12) || 'none'}. Numbers in pictures, tables and maps are not listed.`);
    flag('CNT-01', r.labels.bare.length, `Buttons that do not name the action: ${r.labels.bare.map((l) => `"${l}"`).join(', ')}`, `${r.labels.long.length ? `Over four words: ${few(r.labels.long)}. ` : ''}Labels: ${r.labels.all.slice(0, 24).join(', ')}.`, { severity: 'Low', fix: 'Name the action, such as "Subscribe".' });
    flag('CNT-10', r.bareUrls.length, `Links that show a bare address: ${few(r.bareUrls)}`, 'No link shows a bare address.', { severity: 'Low', fix: 'Say where the link goes.' });
    flag('CNT-11', r.legal.length, `Legal text under 12px: ${few(r.legal)}`, 'No legal text is under 12px.', { severity: 'Low', fix: 'Use at least 12px.' });
    if (english) { const marks = [r.typography.dots ? `${r.typography.dots} times three dots` : '', r.typography.straight.length ? `straight quotes, such as ${few(r.typography.straight, 2)}` : '', r.typography.units.length ? `plain space in ${few(r.typography.units)}` : ''].filter(Boolean); set('CNT-13', marks.length, 'Ellipsis, curly quotes and unit spacing are right', marks.join('; '), { severity: 'Low', fix: 'Use the … character, curly quotes and a non-breaking space.' }); }
    set('LNK-03', r.links.insecure.length, 'No link uses http://', few(r.links.insecure), { fix: 'Link to the https:// address.' });
    flag('LNK-04', r.links.plainMail.length, `Email addresses that are not links: ${few(r.links.plainMail)}`, 'Every email address in the text is a mailto: link.', { severity: 'Low', fix: 'Link them with mailto:.' });
    const [fresh1, same1] = r.links.tabs;
    if (!fresh1 && !same1) skip('LNK-07', 'There are no links to other sites.');
    else set('LNK-07', fresh1 && same1, `All ${fresh1 + same1} links to other sites open ${fresh1 ? 'a new tab' : 'in the same tab'}`, `Links to other sites: ${fresh1} open a new tab, ${same1} the same tab`, { severity: 'Low', fix: 'Pick one behavior.' });
    if (r.links.help.length) pass('FLW-15', `Help or contact is one click away: "${r.links.help[0].slice(0, 40)}"`); else fact('FLW-15', 'No link to help, support or contact was found on this page.');
    fact('FLW-02', `Marked as current: ${r.current.join(', ') || 'nothing'}. Breadcrumbs: ${r.crumbs ? 'yes' : 'no'}.`);
    const asked = Math.max(0, ...r.forms.map((f) => f.fields));
    if (r.forms.length) { if (asked <= 2) pass('CNV-02', `No form asks for more than ${asked} thing(s)`); else fact('CNV-02', `Fields per form: ${r.forms.map((f) => `${f.name} ${f.fields}`).join(', ')}.`); }
    const animated = [...r.animation.moving, ...(r.animation.everything.length ? [`transition: all on ${r.animation.everything.length} element(s): ${few(r.animation.everything, 2)}`] : [])];
    flag('STA-14', animated.length, few(animated), 'No keyframes move layout, and nothing uses transition: all.', { severity: 'Low', fix: 'Animate transform and opacity, and name the properties.' });
    flag('A11-07', r.mismatched.length, `The spoken name differs from the visible label: ${few(r.mismatched)}`, 'Every aria-label contains the visible label.', { fix: 'Start the aria-label with the visible text.' });
    fact('A11-10', `Live regions on the page: ${r.live}.${r.unknownRoles.length ? ` Widgets without a name: ${few(r.unknownRoles)}.` : ''}`);
    fact('A11-01', `Skip link: ${r.skip ? 'yes' : 'none'}.`);
    const wrong = [r.links.js.length ? `javascript: links: ${few(r.links.js)}` : '', r.code.tabindex.length ? `positive tabindex on ${r.code.tabindex.length}: ${few(r.code.tabindex, 2)}` : '', r.code.pointer.length ? `hand cursor on something that is not a control: ${few(r.code.pointer, 2)}` : ''].filter(Boolean);
    flag('SRC-03', wrong.length, wrong.join('. '), `No javascript: links or positive tabindex. Autofocus: ${few(r.code.autofocus) || 'none'}.`, { severity: r.code.tabindex.length ? 'Medium' : 'Low', fix: 'Use real buttons and links, in page order.' });
    const leaky = ['x-powered-by', 'server', 'x-aspnet-version'].filter((h) => main.headers[h] && (h !== 'server' || /\d/.test(main.headers[h]))).map((h) => `${h}: ${main.headers[h]}`);
    flag('STA-13', leaky.length, `The server names its software: ${leaky.join(', ')}`, 'Response headers name no software version.', { severity: 'Low', fix: 'Remove the header.' });
  });

  // Fonts that were really drawn, not only the declared ones.
  await part('fonts', async () => {
    const cdp = await main.context.newCDPSession(page), drawn = new Map(), kinds = ['h1', 'h2', 'p', 'button', 'a', 'td', 'code', 'li'];
    await cdp.send('DOM.enable'); await cdp.send('CSS.enable');
    const { root } = await cdp.send('DOM.getDocument', { depth: 0 });
    const faces = await page.evaluate(() => [...new Set([...document.fonts].map((f) => `${f.family.replace(/["']/g, '')}|${f.display}|${f.status}`))]);
    await page.evaluate((kinds) => { const t = window.__audit.texts(); for (const k of kinds) t.find(({ el }) => el.matches(`main ${k}, main ${k} span`) || el.matches(k))?.el.setAttribute('data-audit-font', k); }, kinds);
    for (const q of kinds) {
      const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: `[data-audit-font="${q}"]` }).catch(() => ({}));
      if (nodeId) for (const f of (await cdp.send('CSS.getPlatformFontsForNode', { nodeId }).catch(() => ({ fonts: [] }))).fonts) { const k = `${f.familyName}${f.isCustomFont ? '' : ' (from the system)'}`; drawn.set(k, [...(drawn.get(k) ?? []), q]); }
    }
    const slow = faces.filter((f) => ['block', 'auto'].includes(f.split('|')[1]) && f.split('|')[2] === 'loaded').map((f) => f.split('|')[0]);
    fact('TYP-02', `Drawn: ${[...drawn].map(([f, q]) => `${f} for ${q.join(', ')}`).join('; ')}.${slow.length ? ` Without font-display swap or optional: ${few(slow)}.` : ' Loaded web fonts use swap, optional or fallback.'}`);
  });

  // Anchors: the target must be on screen, below any sticky bar, and named in the address.
  await part('links within the page', async () => {
    if (!r.anchors.length) { skip('FLW-05', 'There are no links to a place on this page.'); return; }
    await visit(page, url);
    await page.waitForTimeout(500);
    await page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; });
    const missed = [];
    for (const h of r.anchors) {
      const got = await page.evaluate(async (h) => {
        scrollTo(0, 0);
        let id = h.slice(1);
        try { id = decodeURIComponent(id); } catch { /* keep it as it is */ }
        const el = document.getElementById(id), link = window.__audit.every('a[href]').find((a) => a.hash === h);
        if (!el) return id === 'top' ? '' : 'has no target';
        link?.click();
        await new Promise((ok) => setTimeout(ok, 700));
        const b = el.getBoundingClientRect();
        if (location.hash !== h) return 'does not change the address';
        if (b.top > innerHeight * 0.75 || b.bottom < 0) return 'does not scroll to its target';
        const top = document.elementFromPoint(Math.min(innerWidth - 2, Math.max(1, b.left + 20)), Math.max(1, b.top + 4)), bar = top && !el.contains(top) && !top.contains(el) ? window.__audit.pinned(top) : null;
        return bar ? `lands under ${window.__audit.name(bar).slice(0, 40)}` : '';
      }, h).catch(() => 'left the page');
      if (got) missed.push(`${h} ${got}`);
      if (got === 'left the page') break;
    }
    set('FLW-05', missed.length, `${r.anchors.length} anchor link(s) scroll to their target and update the address`, few(missed), { fix: 'Add the id, and scroll-margin-top for the sticky bar.', severity: 'Low' });
  });

  // Back must return to the same place. Reload must show the same page.
  await part('Back and reload', async () => {
    await at(page, 1440);
    await visit(page, url);
    await settle(page, 3000);
    const from = await page.evaluate(() => { scrollTo({ top: Math.min(1500, document.body.scrollHeight - innerHeight), behavior: 'instant' }); return new Promise((ok) => setTimeout(() => ok(scrollY), 300)); });
    const inside = await page.evaluate(() => window.__audit.every('main a[href], a[href]').find((a) => a.origin === location.origin && a.pathname !== location.pathname && a.target !== '_blank' && !/log|sign|out|delete|\.(zip|pdf|csv)$/i.test(a.pathname))?.href ?? null);
    if (inside && from > 200) {
      const went = await page.evaluate((h) => { window.__audit.every('a[href]').find((a) => a.href === h).click(); }, inside).then(() => page.waitForURL((u) => u.pathname !== new URL(url).pathname, { timeout: 15000 })).then(() => true, () => false);
      if (went) {
        await page.waitForTimeout(500);
        await page.goBack({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => {});
        await page.waitForTimeout(1200);
        const back = await page.evaluate(() => ({ y: scrollY, path: location.pathname })).catch(() => ({})), right = back.path === new URL(url).pathname, near = Math.abs((back.y ?? 0) - from) < 200;
        flag('FLW-03', !right || !near, right ? `Back returns to ${Math.round(back.y ?? 0)}px instead of ${from}px` : 'Back goes to the wrong page', 'Back returns to the page, at the same place.', { fix: 'Restore the scroll position.' });
      }
    }
    await visit(page, url);
    await settle(page, 3000);
    const again = await page.evaluate(() => document.body.innerText.length);
    fact('FLW-04', `Reload shows ${Math.abs(again - r.text.length) < r.text.length * 0.02 ? 'the same content' : 'different content'}.`);
  });

  await watching;
  // Where the self-moving parts are at each width of the capture, so that a later audit does not take them for a change.
  await part('fingerprint', async () => {
    const unique = async (list) => [...new Set(await Promise.all(list))].sort().join();
    for (const width of [320, 375, 768, 1024, 1280, 1440, 1920, 2560]) {
      if (!moving.length) break;
      await at(page, width);
      movingBoxes[width] = await page.evaluate((paths) => paths.map((p) => window.__audit.at(p)).filter((el) => el && el.getClientRects().length).map((el) => { const b = el.getBoundingClientRect(); return [b.left + scrollX, b.top + scrollY, b.width, b.height].map(Math.round); }), moving);
    }
    await at(page, 1440);
    const still = await page.evaluate((paths) => { const out = paths.map((p) => window.__audit.at(p)).filter(Boolean); return window.__audit.texts().filter(({ el }) => !out.some((o) => window.__audit.holds(o, el))).map(({ el }) => window.__audit.words(el)).join('\n'); }, moving);
    Object.assign(prints, { text: hash(still), code: hash(await unique(main.bodies) + r.inline + r.skeleton), css: hash(await unique(main.styles) + r.sheet) });
  });
  const errorsBefore = main.errors.length;
  await main.context.close();

  // Old or damaged values left in storage by an earlier version.
  await part('damaged storage', async () => {
    if (!r.storage) { fact('STR-08', 'The page stores nothing by itself.'); return; }
    const old = await start();
    const keys = await old.page.evaluate(() => { const keys = []; for (const s of [localStorage, sessionStorage]) for (const k of Object.keys(s)) { keys.push(k); s.setItem(k, '{"old":[1,'); } return keys; });
    const before = old.errors.length;
    await visit(old.page, url);
    await settle(old.page, 3000);
    const left = await old.page.evaluate(() => document.body.innerText.length), fails = old.errors.slice(before);
    if (left < r.text.length / 2 || fails.length > errorsBefore) fail('STR-08', `Damaged values in ${few(keys)} ${left < r.text.length / 2 ? 'break the page' : `cause an error: ${fails[0]}`}`, { fix: 'Read stored values inside try/catch and fall back to a default.', severity: 'High' });
    else pass('STR-08', `Damaged values in ${keys.length} stored key(s) do no harm`);
    await old.context.close();
  });

  // Slow 3G: what a visitor sees while waiting.
  await part('slow network', async () => {
    const context = await browser.newContext({ viewport: { width: 375, height: 667 } }), crawl = await context.newPage(), net = await context.newCDPSession(crawl), began = Date.now();
    await net.send('Network.enable');
    await net.send('Network.emulateNetworkConditions', { offline: false, latency: 400, downloadThroughput: 50 * 1024, uploadThroughput: 50 * 1024 });
    const loading = crawl.goto(url, { waitUntil: 'load', timeout: 45000 }).then(() => 'finished', () => 'did not finish');
    const words = await crawl.waitForFunction(() => document.body && document.body.innerText.trim().length > 40, null, { timeout: 45000 }).then(() => ((Date.now() - began) / 1000).toFixed(1), () => null);
    const picture = posix.join('screenshots', `probe-p${index + 1}-slow.png`);
    await crawl.screenshot({ path: join(out, picture), timeout: 20000 }).then(() => shots.push(picture), () => {});
    const ended = await loading;
    fact('STR-04', `On slow 3G (400 kbit/s) text shows after ${words ?? 'more than 45'}s and loading ${ended === 'finished' ? `ends after ${((Date.now() - began) / 1000).toFixed(0)}s` : 'is not done after 45s'}. See ${picture}.`);
    await context.close();
  });

  return {
    url, at: at0, tests, facts, lost, screenshots: shots, lang: r.lang, inventory: { ...r.inventory, data: main.data.size > 0 }, sweep: ranges.map(({ from, to }) => [from, to]), moving: movingBoxes, movingPaths: moving,
    parts: Object.fromEntries(Object.entries(r.parts).filter(([, v]) => v).map(([k, v]) => [k, hash(v)])), prints,
  };
}

export async function probe(list, out, { resume = false, parallel = 2 } = {}) {
  const urls = [...new Set(list.map(address))];
  const { chromium } = await import('playwright');
  mkdirSync(join(out, 'screenshots'), { recursive: true });
  const file = join(out, 'probe.json'), saved = resume && existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).filter((r) => !r.error) : [];
  const browser = await chromium.launch(), results = [];
  const save = () => writeFileSync(file, JSON.stringify(results.toSorted((a, b) => urls.indexOf(a.url) - urls.indexOf(b.url)), null, 1));
  try {
    await pool(urls.map((url, i) => [url, i]), parallel, async ([url, i]) => {
      const kept = saved.find((s) => s.url === url);
      results.push(kept ?? await probePage(browser, url, i, out).catch((e) => ({ url, at: new Date().toISOString(), error: e.message.split('\n')[0], tests: {}, facts: {}, lost: [], screenshots: [] })));
      save();
      console.error(`${results.at(-1).error ? 'fail' : 'ok'} ${url}`);
    });
  } finally { await browser.close(); }
  save();
  return results.sort((a, b) => urls.indexOf(a.url) - urls.indexOf(b.url));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const args = process.argv.slice(2), many = Number(args[args.indexOf('--parallel') + 1]) || 2, resume = args.includes('--resume'), at = args.indexOf('--out'), out = at < 0 ? 'audit-report' : args[at + 1], urls = args.filter((a, i) => /^https?:/.test(a) && i !== at + 1);
  if (!urls.length || !out) { console.error('usage: probe.mjs <url...> [--out dir] [--resume]'); process.exit(2); }
  for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143]]) process.once(signal, () => process.exit(code));
  const results = await probe(urls, out, { resume, parallel: args.includes('--parallel') ? many : 2 });
  for (const r of results) {
    const by = (s) => Object.entries(r.tests).filter(([, t]) => t.status === s);
    console.log(r.error ? `${r.url}: ${r.error}` : `${r.url}: ${by('pass').length} pass, ${by('fail').length} fail, ${by('skipped').length} nothing to test, ${Object.keys(r.facts).length} measured for judging`);
    for (const [id, t] of by('fail')) console.log(`  ${id}\t${t.evidence}`);
    for (const l of r.lost) console.log(`  not measured\t${l}`);
  }
  process.exit(results.some((r) => r.error) ? 1 : 0);
}
