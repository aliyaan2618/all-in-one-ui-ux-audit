#!/usr/bin/env node
// Turn styles.json from capture.mjs into findings. Every rule is measurable; judgment stays with the agent.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { RULES } from './tests.mjs';

const SEVERITY = ['Critical', 'High', 'Medium', 'Low'];
const GROUP = new Set(['target-size', 'target-comfort', 'tiny-text', 'small-body-text', 'blank-without-rel', 'clipped-text', 'vertical-text', 'broken-image', 'distorted-image', 'no-focus-style', 'no-hover-style', 'html-invalid', 'console-warning', 'heading-skip', 'field-without-label', 'no-autocomplete', 'vague-link-text']);
// These name one thing each, so each is tracked by itself. All other rules are tracked per page, and stay open until none is left.
const PER_ITEM = new Set(['broken-link', 'broken-external-link', 'broken-anchor', 'console-error', 'failed-request', 'security-header', 'paste-blocked', 'wrong-input-type']);
const AXE_SEVERITY = { critical: 'Critical', serious: 'High', moderate: 'Medium', minor: 'Low' };

export const parseColor = (value) => {
  if (!value) return null;
  if (value.startsWith('#')) {
    const h = value.length === 4 ? [...value.slice(1)].map((c) => c + c).join('') : value.slice(1);
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  }
  const m = value.match(/^rgba?\(([^)]+)\)/);
  if (!m) return null;
  const [r, g, b, a = 1] = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
  return a === 0 ? null : [r, g, b];
};
const hex = (c) => '#' + c.map((n) => Math.round(n).toString(16).padStart(2, '0')).join('');
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const isGray = (c) => Math.max(...c) - Math.min(...c) < 24;
const luminance = (c) => {
  const [r, g, b] = c.map((n) => { const v = n / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
// Blend the foreground toward black or white until it passes, keeping the hue as close as possible.
export const passingColor = (fg, bg, required) => {
  for (let step = 0; step <= 100; step++) {
    for (const end of [0, 255]) {
      const c = fg.map((n) => Math.round(n + ((end - n) * step) / 100));
      if (contrast(c, bg) >= required) return hex(c);
    }
  }
  return null;
};

// Next.js renames fonts to __Inter_4d2437 and __Inter_Fallback_4d2437; report them as Inter.
export const family = (value) => value.split(',')[0].trim().replace(/^["']|["']$/g, '')
  .replace(/^__(.+?)(_Fallback)?_[0-9a-f]{6}$/, '$1').replace(/_/g, ' ');
const isMono = (name) => /mono|monaco|fira code|consolas|courier|menlo/i.test(name);
const count = (values) => values.reduce((m, v) => m.set(v, (m.get(v) ?? 0) + 1), new Map());

// Measured once per page, in one browser at one width.
const ONCE = ['axe', 'keyboard-trap', 'no-focus-style', 'no-hover-style', 'html-invalid', 'motion-not-reduced', 'dark-contrast', 'text-zoom-overflow', 'lcp-slow', 'cls-high', 'cookies-before-consent', 'third-party-before-consent'];
// These say something about each width.
const PER_WIDTH = ['overflow-x', 'clipped-text', 'vertical-text', 'target-size', 'target-comfort', 'tiny-text', 'small-body-text', 'broken-image', 'distorted-image'];

export function analyze(all, config = {}) {
  const findings = new Map(), failed = new Map(all.pages.filter((p) => p.status >= 400).map((p) => [p.url, p.status]));
  // An error page is not the page. Its own colors and texts say nothing.
  // An address that ends on the sign-in page shows that page, not the one that was asked for.
  const place = (u) => new URL(u).pathname.replace(/\/+$/, ''), away = new Map(all.pages.filter((p) => p.landed && place(p.landed) !== place(p.url) && ((p.fields ?? []).some((f) => f.type === 'password') || /log-?in|sign-?in|\bauth\b/i.test(place(p.landed))) && !/log-?in|sign-?in|\bauth\b/i.test(place(p.url))).map((p) => [p.url, new URL(p.landed).pathname]));
  const data = { ...all, pages: all.pages.filter((p) => !(p.status >= 400) && !away.has(p.url)) };
  if (!data.pages.length && away.size) throw new Error(`Every page led to the sign-in page (${[...away.values()][0]}), so nothing was tested. Sign in with login.mjs and pass --storage-state.`);
  if (!data.pages.length) throw new Error(failed.size ? `Every page answered with an error (${[...failed].map(([u, s]) => `${s} ${u}`).join(', ')}), so nothing was tested. Check the address.` : 'No page could be captured, so nothing was tested.');
  const add = (rule, severity, area, evidence, fix, page) => {
    const key = `${rule}|${page?.url ?? 'site'}|${evidence}`;
    const found = findings.get(key);
    if (found) {
      if (page?.width && !found.widths.includes(page.width)) found.widths.push(page.width);
      if (page?.browser && !found.browsers.includes(page.browser)) found.browsers.push(page.browser);
      return;
    }
    findings.set(key, {
      rule, severity, area, page: page?.url ?? 'site', widths: page?.width ? [page.width] : [], browsers: page?.browser ? [page.browser] : [],
      evidence, screenshot: page?.screenshot ?? null, fix,
    });
  };

  for (const [url, status] of failed) add('failed-request', status >= 500 ? 'Critical' : 'High', 'states', `the page itself answers ${status}`, 'Fix the address or the server. Nothing else was tested on it.', { url });
  for (const [url, to] of away) add('failed-request', 'High', 'states', `the page leads to the sign-in page ${to}`, 'Sign in first, then capture it again. Nothing was tested on it.', { url });
  for (const u of all.urls ?? []) { const why = all.failures.find((f) => f.url === u); if (why && !all.pages.some((p) => p.url === u)) add('failed-request', 'High', 'states', `the page did not load: ${why.error}`, 'Find out why it does not load. Nothing was tested on it.', { url: u }); }
  const desk = new Map(data.pages.filter((p) => p.variants && p.axe).map((p) => [p.url, new Map(p.axe.violations.map((v) => [v.id, new Set(v.targets ?? [])]))]));

  for (const p of data.pages) {
    // Where the page hides its own sideways scroll, what sticks out is lost instead.
    if (!(p.horizontalOverflow > 1) && p.lost?.length) add('overflow-x', 'High', 'responsive', `content runs past the right edge and is cut off: ${p.lost.slice(0, 3).join('; ')}`, 'Let it wrap or shrink. Hiding the scroll bar hides the content too.', p);
    if (p.horizontalOverflow > 1) add('overflow-x', 'High', 'responsive', `page scrolls sideways; first culprit ${p.overflowing[0]?.selector ?? 'unknown'}`, 'Replace fixed widths, 100vw or negative margins with fluid sizing.', p);
    for (const e of p.clipped) add('clipped-text', 'High', 'responsive', `${e.selector} cuts off "${e.text}"`, 'Let the box grow or wrap the text.', p);
    for (const e of p.vertical) add('vertical-text', 'High', 'responsive', `${e.selector} stacks "${e.text}" one letter per line`, 'Give the column a minimum width or stack the layout.', p);
    if (p.width < 768) {
      for (const t of p.targets) {
        const small = Math.min(t.width, t.height);
        if (small < 24 && !t.spaced) add('target-size', 'High', 'responsive', `${t.selector} is ${t.width}x${t.height}px`, 'Make the target at least 24x24px, ideally 44x44px.', p);
        else if (small < 44) add('target-comfort', 'Low', 'responsive', `${t.selector} is ${t.width}x${t.height}px`, 'Grow the target to 44x44px.', p);
      }
    }
    for (const e of p.elements.filter((e) => e.text && e.fontSize < 12)) add('tiny-text', 'Medium', 'typography', `${e.selector} is ${e.fontSize}px`, 'Use at least 12px, 16px for body text.', p);
    if (p.width < 768) for (const e of p.elements.filter((e) => e.tag === 'p' && e.text.length > 60 && e.fontSize >= 12 && e.fontSize < 16)) add('small-body-text', 'Low', 'typography', `${e.selector} is ${e.fontSize}px on mobile`, 'Use 16px body text on small screens.', p);
    for (const i of p.images) {
      if (i.broken) add('broken-image', 'High', 'states', `${i.src} does not load`, 'Fix the source or remove the image.', p);
      if (i.distorted) add('distorted-image', 'Medium', 'responsive', `${i.selector} is stretched`, 'Set object-fit or keep the aspect ratio.', p);
    }
    if (!p.viewportMeta) add('no-viewport-meta', 'High', 'responsive', 'no viewport meta tag', 'Add <meta name="viewport" content="width=device-width, initial-scale=1">.', p);
    else if (/user-scalable\s*=\s*(no|0)|maximum-scale\s*=\s*1(\.0)?\b/.test(p.viewportMeta)) add('zoom-blocked', 'High', 'accessibility', p.viewportMeta, 'Remove user-scalable=no and maximum-scale.', p);
    if (!p.title) add('no-title', 'Medium', 'content', 'page has no title', 'Add a unique title.', p);
    if (!p.lang) add('no-lang', 'Medium', 'accessibility', '<html> has no lang', 'Set the page language.', p);
    if (p.duplicateIds.length) add('duplicate-id', 'Medium', 'accessibility', p.duplicateIds.join(', '), 'Make every id unique.', p);
    if (p.placeholderText.length) add('placeholder-text', 'High', 'content', p.placeholderText.join(', '), 'Replace template or placeholder output with real content.', p);
    for (const a of new Set(p.missingAnchors.filter((a) => !/^#[/!]/.test(a)))) add('broken-anchor', 'Medium', 'links', `${a} has no target`, 'Add the id or fix the link.', p);
    const dead = p.links.filter((l) => typeof l.raw === 'string' && !l.button && (['', '#'].includes(l.raw) || /^javascript:/i.test(l.raw)) && !/^(back to )?top$|^\W*$/i.test(l.text));
    if (dead.length) add('broken-anchor', 'Low', 'links', `${dead.length} link(s) lead nowhere, e.g. "${dead[0].text}" goes to "${dead[0].raw}"`, 'Link to a page, or use a button.', p);
    for (const l of p.links.filter((l) => l.target === '_blank' && !/noopener|noreferrer/.test(l.rel))) add('blank-without-rel', 'Low', 'links', l.href, 'Add rel="noopener".', p);
    const h1 = p.headings.filter((h) => h.level === 1).length;
    if (h1 !== 1) add('h1-count', 'Low', 'typography', `${h1} h1 headings`, 'Use one h1 that names the page.', p);
    p.headings.forEach((h, i) => { if (i && h.level - p.headings[i - 1].level > 1) add('heading-skip', 'Low', 'accessibility', `h${p.headings[i - 1].level} to h${h.level} at "${h.text}"`, 'Do not skip heading levels.', p); });
    for (const m of p.consoleErrors.filter((m) => !(p.failedRequests.length && m.text.startsWith('Failed to load resource')))) add(`console-${m.type}`, m.type === 'error' ? 'High' : 'Low', 'states', m.text, 'Fix the script or resource that logs this.', p);
    const images = new Set(p.images.filter((i) => i.broken).map((i) => i.src));
    for (const r of p.failedRequests.filter((r) => !images.has(r.url))) add('failed-request', r.status >= 500 ? 'Critical' : 'High', 'states', `${r.status} ${r.url}`, 'Fix the endpoint or the reference to it.', p);

    for (const f of p.fields ?? []) {
      if (f.pasteBlocked) add('paste-blocked', 'High', 'forms', `${f.selector} blocks paste`, 'Remove the paste handler; it breaks password managers.', p);
      if (f.label === 'none' || f.labelled === false) add('field-without-label', 'High', 'forms', `${f.selector} has no label`, 'Add a visible <label>; a placeholder is not one.', p);
      else if (f.label === 'hidden' && !f.search) add('field-without-label', 'Medium', 'forms', `${f.selector} has a name only for screen readers. Others see just the hint inside, until they type`, 'Add a visible <label>.', p);
      if (f.type === 'text' && /e-?mail/.test(f.hint)) add('wrong-input-type', 'Medium', 'forms', `${f.selector} is type=text for an email`, 'Use type="email".', p);
      if ((f.type === 'password' || /e-?mail|phone|first.?name|last.?name/.test(f.hint)) && !f.autocomplete) add('no-autocomplete', 'Low', 'forms', `${f.selector} has no autocomplete`, 'Set the autocomplete token.', p);
    }
    for (const name of p.pasteBlocked ?? []) add('paste-blocked', 'High', 'forms', `${name} blocks paste`, 'Remove the paste handler; it breaks password managers.', p);
    const same = new Map();
    for (const l of p.links.filter((l) => !l.named && l.text && l.text.length <= 30 && /^https?:/.test(l.href))) same.set(l.text, (same.get(l.text) ?? new Set()).add(l.href.split('#')[0]));
    for (const [text, to] of same) if (to.size > 2) add('vague-link-text', 'Low', 'links', `"${text}" names ${to.size} links to different pages`, 'Say in the link, or in its aria-label, what each one opens.', p);
    for (const l of p.links.filter((l) => /^(click here|here|read more|learn more|more|see more|details|link)\W*$/i.test(l.text))) add('vague-link-text', 'Low', 'links', `"${l.text}" to ${l.href}`, 'Say where the link goes.', p);
    for (const v of p.axe?.violations ?? []) {
      // These have their own, more specific rule above.
      if (['document-title', 'html-has-lang', 'target-size', 'image-alt'].includes(v.id) && v.id !== 'image-alt') continue;
      let detail = `${v.help} (${v.count} element${v.count > 1 ? 's' : ''}, e.g. ${v.nodes[0]?.target})`;
      if (!p.variants && desk.has(p.url)) {
        // The second look, at phone width: only what the wide page did not show.
        const extra = (v.targets ?? []).filter((t) => !desk.get(p.url).get(v.id)?.has(t));
        if (!extra.length) continue;
        detail = `${v.help} (only on phones: ${extra.length} element${extra.length > 1 ? 's' : ''}, e.g. ${extra[0]})`;
      }
      // Text that is dimmed on purpose and hidden from screen readers is often decoration, but people still see it.
      const decor = v.count > 0 && v.decor === v.count;
      if (v.decor) detail += `; ${decor ? 'all' : v.decor} hidden from screen readers`;
      const d = v.nodes[0]?.data;
      if (v.id === 'color-contrast' && d?.fgColor && d?.bgColor) {
        const need = parseFloat(d.expectedContrastRatio) || 4.5;
        const better = passingColor(parseColor(d.fgColor), parseColor(d.bgColor), need);
        detail += `; ${d.fgColor} on ${d.bgColor} is ${d.contrastRatio}:1, try ${better}`;
      }
      add(`axe-${v.id}`, decor ? 'Low' : AXE_SEVERITY[v.impact] ?? 'Medium', v.id === 'color-contrast' ? 'color' : 'accessibility', detail, 'Apply the axe-core rule guidance.', p);
    }
    const low = p.axe?.measured?.low ?? [], pale = low.filter((x) => !x.decor), dim = low.length - pale.length;
    if (dim) add('axe-color-contrast', 'Low', 'color', `${dim} pale text(s) over a picture or layer, all hidden from screen readers, e.g. ${low.find((x) => x.decor).target}`, 'Fine for decoration. Darken what a visitor should read.', p);
    if (pale.length) add('axe-color-contrast', 'High', 'color', `${pale.length} text(s) over a picture, gradient or layer are too pale, e.g. ${pale[0].target} is ${pale[0].got}:1, needs ${pale[0].need}:1`, 'Darken the text or calm the background.', p);
    if (p.keyboard?.trap) add('keyboard-trap', 'Critical', 'accessibility', `focus stays on ${p.keyboard.trap}`, 'Let Tab and Escape leave the element.', p);
    for (const label of p.keyboard?.noFocusStyle ?? []) add('no-focus-style', 'High', 'states', `${label} looks the same when focused`, 'Add a visible :focus-visible style.', p);
    for (const label of p.hover?.flat ?? []) add('no-hover-style', 'Low', 'states', `button "${label}" does not change on hover`, 'Add a hover style.', p);
    for (const m of p.html ?? []) add('html-invalid', 'Low', 'html', `${m.rule}: ${m.message}`, 'Fix the markup.', p);
    const v = p.variants;
    for (const c of v?.dark.contrast ?? []) add('dark-contrast', 'High', 'color', `${c.count} element(s) fail contrast in dark mode, e.g. ${c.nodes[0]?.target}`, 'Fix the dark theme colors.', { ...p, screenshot: v.dark.screenshot ?? p.screenshot });
    if (v?.motion.length) add('motion-not-reduced', 'Medium', 'accessibility', `still animating with reduced motion: ${[...new Set(v.motion)].join(', ')}`, 'Stop looping animation under prefers-reduced-motion.', p);
    if (v?.textZoomOverflow > 1) add('text-zoom-overflow', 'Medium', 'accessibility', 'page scrolls sideways at 200% text size', 'Use relative sizes and let content wrap.', p);
    // Speed is judged once, on the width where the other one-off checks ran.
    if (p.variants && p.vitals) {
      if (p.vitals.lcp > 2500) add('lcp-slow', p.vitals.lcp > 4000 ? 'High' : 'Medium', 'performance', `LCP ${(p.vitals.lcp / 1000).toFixed(1)}s (one lab load)`, 'Load the largest element earlier.', p);
      if (p.vitals.cls > 0.1) add('cls-high', p.vitals.cls > 0.25 ? 'High' : 'Medium', 'performance', `CLS ${p.vitals.cls.toFixed(2)} (one lab load)`, 'Reserve space for content that loads late.', p);
      if (p.cookies.length) add('cookies-before-consent', 'Low', 'privacy', `${p.cookies.length} cookie(s) set before any choice: ${p.cookies.slice(0, 8).map((c) => c.name).join(', ')}`, 'Check each is strictly necessary, or set it after consent.', p);
      if (p.thirdParty.length) add('third-party-before-consent', 'Low', 'privacy', `${p.thirdParty.length} third-party host(s) contacted before any choice: ${p.thirdParty.slice(0, 8).join(', ')}`, 'Load trackers only after consent.', p);
    }
  }

  // Metadata does not change with width, so each URL is judged once.
  const unique = [...new Map(data.pages.filter((p) => p.seo).sort((a, b) => Number(!!a.variants) - Number(!!b.variants)).map((p) => [p.url, p])).values()];
  for (const p of unique) {
    const page = { url: p.url, screenshot: p.screenshot };
    const m = p.seo;
    if (/noindex|\bnone\b/i.test(`${m.robots},${p.robotsHeader}`)) add('noindex', 'High', 'seo', 'page is set to noindex', 'Remove noindex if the page should appear in search.', page);
    if (!m.description) add('no-meta-description', 'Medium', 'seo', 'no meta description', 'Add a unique meta description.', page);
    if (!m.canonicals.length) add('no-canonical', 'Low', 'seo', 'no canonical link', 'Add a self-referencing canonical link.', page);
    else if (new Set(m.canonicals).size > 1) add('canonical-conflict', 'Medium', 'seo', m.canonicals.join(', '), 'Keep one canonical link.', page);
    else {
      // Compare paths only, so a local build that points at the production host is not flagged.
      const path = (u) => new URL(u).pathname.replace(/(index\.html)?\/*$/, '');
      if (path(m.canonicals[0]) !== path(p.url)) add('canonical-mismatch', 'Low', 'seo', `canonical points to ${m.canonicals[0]}`, 'Confirm this page should hand its ranking to that URL.', page);
    }
    const social = [['og:title', m.ogTitle], ['og:image', m.ogImage], ['twitter:card', m.twitterCard]].filter(([, v]) => !v).map(([k]) => k);
    if (social.length) add('no-social-tags', 'Low', 'seo', `missing ${social.join(', ')}`, 'Add the tags so shared links have a preview.', page);
    for (const error of m.jsonLdErrors) add('invalid-json-ld', 'Medium', 'seo', error, 'Fix the JSON in the ld+json block.', page);
    const site = data.sites?.find((s) => s.origin === new URL(p.url).origin);
    if (!m.icon && site && !(site.favicon >= 200 && site.favicon < 400)) add('no-favicon', 'Low', 'seo', 'no icon link and no /favicon.ico', 'Add a favicon.', page);
  }
  for (const [rule, what, read] of [['duplicate-title', 'title', (p) => p.title], ['duplicate-description', 'meta description', (p) => p.seo.description]]) {
    for (const [value, n] of count(unique.map(read).filter(Boolean))) {
      if (n > 1) add(rule, 'Medium', 'seo', `${n} pages share the ${what} "${value.slice(0, 80)}"`, `Give each page its own ${what}.`);
    }
  }
  for (const s of data.sites ?? []) {
    if (s.notFound && s.notFound.status === 200) add('soft-404', 'Medium', 'states', `${s.origin} answers 200 for a page that does not exist`, 'Return status 404.');
    else if (s.notFound?.status === 404 && !s.notFound.hasLinks) add('bare-404', 'Low', 'states', `${s.origin} 404 page has no links`, 'Add a custom 404 page with navigation.');
    if (s.robots.status !== 200) add('no-robots-txt', 'Low', 'seo', `${s.origin}/robots.txt returns ${s.robots.status}`, 'Serve a robots.txt that names the sitemap.');
    else if (s.robots.blocksAll) add('robots-blocks-all', 'High', 'seo', `${s.origin}/robots.txt disallows everything`, 'Allow crawling if the site should be indexed.');
    if (s.sitemap.status !== 200 || !s.sitemap.valid) add('no-sitemap', 'Medium', 'seo', `${s.sitemap.url} returns ${s.sitemap.status}${s.sitemap.status === 200 ? ' but is not a sitemap' : ''}`, 'Serve a valid XML sitemap.');
  }

  for (const h of data.headers ?? []) {
    for (const t of h.failed ?? []) add('security-header', 'Medium', 'security', `${h.host} (grade ${h.grade}): ${t.name}: ${t.result}`, 'Set the header as MDN HTTP Observatory describes.');
  }
  for (const b of data.externalLinks?.broken ?? []) add('broken-external-link', 'Medium', 'links', `${b.status} ${b.url}`, 'Fix or remove the link.');

  for (const b of data.links.broken) add('broken-link', typeof b.status === 'number' && b.status >= 500 ? 'Critical' : 'High', 'links', `${b.status} ${b.url}`, 'Fix or remove the link.');

  // Site-wide consistency, measured on desktop so responsive variants are not counted as drift.
  const main = data.pages.filter((p) => p.browser === data.pages[0].browser);
  const desktop = main.filter((p) => p.width >= 1280);
  const sample = desktop.length ? desktop.filter((p) => p.width === Math.min(...desktop.map((d) => d.width))) : main;
  const elements = sample.flatMap((p) => p.elements);
  const inferred = {};

  // Fields do not inherit the page's font unless told to, so they are the usual place for a stray one.
  const fonts = count(elements.filter((e) => e.text || ['input', 'select', 'textarea'].includes(e.tag)).map((e) => family(e.fontFamily)));
  inferred.fonts = [...fonts.keys()];
  if (config.fonts) {
    const allowed = new Set(config.fonts.map((f) => f.toLowerCase()));
    for (const [f, n] of fonts) if (!allowed.has(f.toLowerCase())) add('off-brand-font', 'High', 'typography', `"${f}" on ${n} elements`, `Use ${config.fonts.join(' or ')}.`);
  } else {
    const text = [...fonts.keys()].filter((f) => !isMono(f));
    if (text.length > 3) add('too-many-fonts', 'Medium', 'typography', `${text.length} families: ${text.join(', ')}`, 'Keep to two or three families.');
  }

  const sizes = count(elements.filter((e) => e.text).map((e) => e.fontSize));
  if (sizes.size > 10) add('type-scale', 'Medium', 'typography', `${sizes.size} font sizes: ${[...sizes.keys()].sort((a, b) => a - b).join(', ')}`, 'Reduce to a type scale of about 6 to 8 sizes.');

  const colors = count(elements.flatMap((e) => [e.text ? e.color : null, e.background, e.borderColor]).map(parseColor).filter(Boolean).map(hex));
  const list = [...colors].sort((a, b) => b[1] - a[1]).map(([c]) => c);
  // The most common strongly colored button or link color; slate grays are not a brand color.
  const vivid = (c) => c && Math.max(...c) - Math.min(...c) >= 80;
  const actions = count(elements.filter((e) => e.isButton || e.tag === 'a').flatMap((e) => [e.background, e.color]).map(parseColor).filter(vivid).map(hex));
  inferred.primaryColor = [...actions].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const near = [];
  list.forEach((c, i) => { const twin = list.slice(0, i).find((o) => distance(parseColor(c), parseColor(o)) < 12); if (twin) near.push(`${c}~${twin}`); });
  if (near.length) add('near-duplicate-colors', 'Low', 'color', near.slice(0, 10).join(', '), 'Merge near-identical shades into one token.');
  if (list.length > 15) add('palette-size', 'Medium', 'color', `${list.length} distinct colors`, 'Move colors to a smaller set of tokens.');

  const buttons = elements.filter((e) => e.isButton);
  if (config.primaryColor) {
    const primary = parseColor(config.primaryColor);
    if (!primary) throw new Error('primaryColor must be #rgb, #rrggbb or rgb()');
    const off = count(buttons.map((b) => parseColor(b.background)).filter((c) => c && !isGray(c) && distance(c, primary) > 40).map(hex));
    for (const [c, n] of off) add('off-primary-button', 'Medium', 'color', `${n} button(s) filled ${c}, primary is ${config.primaryColor}`, 'Use the primary color for primary actions, or a semantic color with a clear purpose.');
  }
  const styles = count(buttons.map((b) => [b.radius, b.height, b.fontSize, b.fontWeight].join('/')));
  if (styles.size > 4) add('button-variants', 'Medium', 'components', `${styles.size} button shapes (radius/height/size/weight): ${[...styles.keys()].slice(0, 8).join(', ')}`, 'Define a few button variants and reuse them.');
  const radii = count(elements.map((e) => e.radius).filter((r) => r !== '0px' && !r.includes('%')));
  if (radii.size > 5) add('radius-variety', 'Low', 'layout-spacing', `${radii.size} corner radii: ${[...radii.keys()].join(', ')}`, 'Use a small radius scale.');
  const shadows = count(elements.map((e) => e.shadow).filter((s) => s !== 'none'));
  const casts = [...shadows].flatMap(([s, n]) => [...s.matchAll(/(?:rgba?\([^)]*\)|#\w+)\s+(-?[\d.]+)px\s+(-?[\d.]+)px[^,]*/g)].filter((m) => !/inset/.test(m[0])).map((m) => [Number(m[1]), n])), left = casts.filter(([x]) => x <= -2).length, right = casts.filter(([x]) => x >= 2).length;
  if (left && right) add('shadow-variety', 'Low', 'layout-spacing', 'some shadows fall to the left and others to the right', 'Keep one light direction.');
  if (shadows.size > 4) add('shadow-variety', 'Low', 'layout-spacing', `${shadows.size} shadow styles`, 'Use one or two elevation levels.');
  const spacing = elements.flatMap((e) => e.spacing);
  const off = spacing.filter((n) => Math.abs(n - Math.round(n / 4) * 4) > 0.5);
  if (spacing.length > 20 && off.length / spacing.length > 0.15) add('off-scale-spacing', 'Low', 'layout-spacing', `${Math.round((off.length / spacing.length) * 100)}% of margins, paddings and gaps are not multiples of 4px`, 'Use a 4px or 8px spacing scale.');

  const ignored = (rule) => config.ignore?.includes(rule) || (rule.startsWith('axe-') && config.ignore?.includes('axe'));
  for (const [key, f] of findings) if (ignored(f.rule)) findings.delete(key);

  // Rules that repeat per element become one row per page, so the report stays readable.
  const grouped = new Map();
  for (const f of findings.values()) {
    const key = GROUP.has(f.rule) ? `${f.rule}|${f.page}|${f.severity}` : Symbol();
    const first = grouped.get(key);
    if (!first) { grouped.set(key, { ...f, count: 1, examples: [f.evidence] }); continue; }
    first.count++;
    if (first.examples.length < 3) first.examples.push(f.evidence);
    first.widths = [...new Set([...first.widths, ...f.widths])].sort((a, b) => a - b);
    first.browsers = [...new Set([...first.browsers, ...f.browsers])];
  }
  for (const f of grouped.values()) if (f.count > 1) f.evidence = `${f.count} places, e.g. ${f.examples.join('; ')}`;

  for (const f of grouped.values()) {
    const key = `${f.rule}|${f.page}${PER_ITEM.has(f.rule) ? `|${f.evidence}` : ''}`;
    f.id = createHash('sha1').update(key).digest('hex').slice(0, 8);
    f.link = linkTo(f, data);
    f.status = 'open';
  }

  const sorted = [...grouped.values()].sort((a, b) => SEVERITY.indexOf(a.severity) - SEVERITY.indexOf(b.severity));
  const limits = [], notRun = {}, nothing = {}, short = (urls) => urls.slice(0, 3).map((u) => new URL(u).pathname).join(', ') + (urls.length > 3 ? ` and ${urls.length - 3} more` : '');
  // No data, no pass. A capture that failed leaves its tests open instead of letting them through.
  const urls = [...new Set(data.pages.map((p) => p.url))], once = urls.filter((u) => !data.pages.some((p) => p.url === u && p.variants)), first = all.pages[0].browser, gaps = data.failures.filter((f) => f.browser === first && f.url !== '*');
  if (once.length) for (const rule of ONCE) notRun[rule] = `Not measured on ${short(once)}: the capture at this width failed`;
  if (gaps.length) for (const rule of PER_WIDTH) notRun[rule] = `Not captured: ${gaps.slice(0, 3).map((f) => `${new URL(f.url).pathname} at ${f.width}px`).join(', ')}`;
  for (const u of new Set(gaps.map((f) => f.url))) if (!urls.includes(u)) for (const rule of Object.keys(RULES)) notRun[rule] ??= `${new URL(u).pathname} could not be captured`;
  const phones = data.pages.filter((p) => p.width < 768);
  if (!phones.length) for (const rule of ['target-size', 'target-comfort', 'small-body-text']) notRun[rule] = 'No phone width was captured';
  const still = [...new Set(data.pages.filter((p) => p.finished === false).map((p) => p.url))];
  if (still.length) limits.push(`${short(still)}: still showing a loading sign after 8s, so these results may describe a half-loaded page`);
  const frames = [...new Set(data.pages.flatMap((p) => p.frames ?? []))];
  if (frames.length) limits.push(`${frames.length} frame(s) from another page were not looked into: ${frames.slice(0, 3).join(', ')}`);
  const huge = [...new Set(data.pages.filter((p) => p.uncounted).map((p) => p.url))];
  if (huge.length) { limits.push(`${short(huge)}: only the first 15,000 elements were measured`); for (const rule of PER_WIDTH) notRun[rule] ??= `Only the first 15,000 elements of ${short(huge)} were measured`; }
  for (const p of data.pages) if (p.keyboard?.controls && p.keyboard.reached < p.keyboard.controls * 0.85) for (const rule of ['no-focus-style', 'keyboard-trap']) notRun[rule] ??= `Tab reached only ${p.keyboard.reached} of ${p.keyboard.controls} controls on ${new URL(p.url).pathname}`;
  // Where missing pages answer 200, a link to nowhere looks fine.
  if (data.sites?.some((s) => s.notFound?.status === 200)) notRun['broken-link'] = 'The server answers 200 for pages that do not exist, so open the links and look';
  if (data.links.leftOut?.length) limits.push(`${data.links.leftOut.length} link(s) that may end a session or delete something were not opened: ${data.links.leftOut.slice(0, 3).join(', ')}`);
  for (const rule of config.ignore ?? []) nothing[rule] = 'You asked to leave it out, in audit.config.json.';
  // Nothing to look at is not a pass either.
  const none = (list, why, ...rules) => { if (!list.length) for (const rule of rules) nothing[rule] = why; }, links = data.pages.flatMap((p) => p.links ?? []), own = new Set(urls.map((u) => new URL(u).origin));
  none(data.pages.flatMap((p) => p.images ?? []), 'There are no images.', 'broken-image', 'distorted-image');
  none(data.pages.flatMap((p) => p.fields ?? []), 'There are no fields to type in.', 'paste-blocked', 'field-without-label');
  none(links, 'There are no links.', 'vague-link-text', 'broken-link', 'broken-external-link', 'blank-without-rel');
  none(links.filter((l) => l.target === '_blank'), 'No link opens a new tab.', 'blank-without-rel');
  none(links.filter((l) => /^https?:/.test(l.href) && !own.has(new URL(l.href).origin)), 'There are no links to other sites.', 'broken-external-link');
  if (data.pages.some((p) => p.hover) && data.pages.every((p) => !p.hover || p.hover.total === 0)) nothing['no-hover-style'] = 'There are no buttons.';
  if (data.pages.some((p) => p.seo?.jsonLd === 0) && data.pages.every((p) => !p.seo?.jsonLd)) nothing['invalid-json-ld'] = 'There is no structured data.';
  // Rules that only know English words cannot clear a page in another language.
  const foreign = [...new Set(data.pages.filter((p) => p.lang && !/^en\b/i.test(p.lang)).map((p) => p.url))];
  if (foreign.length) notRun['vague-link-text'] = `The script knows only English link words, and ${short(foreign)} is in another language`;
  if (data.pages.some((p) => p.variants && p.fields?.length && p.pasteBlocked === undefined)) notRun['paste-blocked'] = 'Pasting was not tried, only the markup was read';
  for (const p of data.pages.filter((p) => p.axe)) {
    const open = [...(p.axe.measured?.unsure ? [`contrast of ${p.axe.measured.unsure}`] : []), ...(p.axe.incomplete ?? []).filter((v) => v.id !== 'color-contrast' || !p.axe.measured).map((v) => `${v.help} (${v.count}, e.g. ${v.nodes[0]?.target})`)];
    if (open.length) notRun.axe ??= `axe could not decide, look at these yourself: ${[...new Set(open)].slice(0, 4).join('; ')}`;
  }
  for (const [url, status] of failed) limits.push(`${url} answered ${status} and was not tested`);
  for (const p of data.pages) {
    if (p.keyboard?.capped) { limits.push(`${p.url}: keyboard pass stopped at ${p.keyboard.stops} Tab presses`); for (const rule of ['no-focus-style', 'keyboard-trap']) notRun[rule] ??= `Only the first ${p.keyboard.stops} controls were reached`; }
    if (p.hover && p.hover.tested < p.hover.total) { limits.push(`${p.url}: hover tested on ${p.hover.tested} of ${p.hover.total} kinds of buttons`); notRun['no-hover-style'] ??= `Only ${p.hover.tested} of ${p.hover.total} kinds of buttons were tested`; }
    if (p.variants && !p.variants.dark.supported) limits.push(`${p.url}: no dark theme detected, dark contrast not tested`);
  }
  for (const h of data.headers ?? []) if (h.skipped) limits.push(`${h.host}: security headers not scanned (${h.skipped})`);
  if (data.links.unverified?.length) limits.push(`${data.links.unverified.length} internal link(s) did not answer in time, check them again: ${data.links.unverified.slice(0, 5).map((l) => l.url).join(', ')}`);
  if (!data.headers) limits.push('security headers not scanned (use --headers)');
  if (!data.externalLinks) limits.push('external links not checked (use --external-links)');
  else if (data.externalLinks.unverified.length) limits.push(`${data.externalLinks.unverified.length} external link(s) blocked automated checks`);
  // Rules this run could not test, so the report never shows them as passed.
  if (!data.headers?.some((h) => h.failed)) notRun['security-header'] = 'Security headers were not scanned';
  const late = data.links.unverified?.length ?? 0;
  if (data.links.skipped || late) notRun['broken-link'] ??= `${data.links.skipped} internal links were not checked and ${late} did not answer`;
  if (!data.externalLinks) notRun['broken-external-link'] = 'External links were not checked';
  if (!data.pages.some((p) => p.variants?.dark.supported)) notRun['dark-contrast'] ??= data.pages.some((p) => p.darkClass) ? 'The styles hold a dark theme, but it could not be turned on' : 'No dark theme was found';
  if (!config.fonts) notRun['off-brand-font'] = 'No brand fonts were given';
  if (!config.primaryColor) notRun['off-primary-button'] = 'No brand color was given';
  return { v: 2, limits, notRun, nothing, findings: sorted, inferred: { ...inferred, used: { primaryColor: !config.primaryColor, fonts: !config.fonts } }, failures: data.failures };
}

// Where to see the problem: the page, at the element when it has an id.
function linkTo(f, data) {
  if (f.rule === 'broken-link' || f.rule === 'broken-external-link') {
    const url = f.evidence.slice(f.evidence.indexOf('http'));
    return data.pages.find((p) => p.links?.some((l) => l.href.split('#')[0] === url.split('#')[0]))?.url ?? url;
  }
  if (f.page === 'site') return data.pages[0]?.url ?? data.urls?.[0] ?? null;
  const id = f.evidence.match(/(?:^|e\.g\. )#([A-Za-z][\w-]*)/)?.[1];
  return id && f.rule !== 'broken-anchor' && f.rule !== 'duplicate-id' ? `${f.page.split('#')[0]}#${id}` : f.page;
}

// Mark what an earlier run found and this one does not. A finding counts as solved only if this run repeated the check:
// same page, loaded without an error, at the same widths and in the same browsers. Otherwise it stays open.
export function markSolved(result, data, previous, config = {}) {
  const now = new Set(result.findings.map((f) => f.id));
  const loaded = data.pages.filter((p) => !(p.status >= 400));
  const repeated = (f) => {
    if (f.rule === 'security-header') return !!data.headers?.some((h) => h.failed && f.evidence.startsWith(`${h.host} `));
    if (f.rule === 'broken-external-link') return !!data.externalLinks && !data.externalLinks.unverified.some((l) => f.evidence.endsWith(l.url));
    if (f.page === 'site') return !data.links.skipped && !data.links.unverified?.length && previous.pages.every((url) => loaded.some((p) => p.url === url));
    const widths = f.widths.length ? f.widths : [null], browsers = f.browsers?.length ? f.browsers : [null];
    return widths.every((w) => loaded.some((p) => p.url === f.page && (w === null || p.width === w)))
      && browsers.every((b) => loaded.some((p) => p.url === f.page && (b === null || p.browser === b)));
  };
  for (const f of previous.findings) {
    if (now.has(f.id) || config.ignore?.includes(f.rule)) continue;
    const solved = repeated(f);
    result.findings.push({ ...f, status: solved || f.status === 'solved' ? 'solved' : 'open', ...(solved || f.status === 'solved' ? {} : { notRechecked: true }) });
  }
  return result;
}

export function toMarkdown(result, data) {
  const cell = (s) => String(s).replace(/\|/g, '\\|').replace(/\s+/g, ' ');
  const counts = SEVERITY.map((s) => `${s}: ${result.findings.filter((f) => f.severity === s && f.status !== 'solved').length}`).join(', ');
  const solved = result.findings.filter((f) => f.status === 'solved').length;
  const state = (f) => (f.status === 'solved' ? '✅ Solved' : f.notRechecked ? '⬜ Open (not rechecked)' : '⬜ Open');
  const rows = result.findings.map((f) => `| ${state(f)} | ${f.id} | ${f.severity} | ${f.area} | ${f.rule} | ${cell(f.page)} | ${f.widths.join(', ') || '-'} | ${f.browsers?.join(', ') || '-'} | ${cell(f.evidence)} | ${f.link ? `[open](${f.link})` : '-'} | ${f.screenshot ? `[${f.screenshot.split('/').pop()}](${f.screenshot})` : '-'} | ${cell(f.fix)} |`);
  return [
    '# Measured findings', '', `Open: ${counts}. Solved: ${solved}.`, '',
    `Pages: ${data.urls.length}. Widths: ${data.widths.join(', ')}. Links checked: ${data.links.checked} (${data.links.skipped} skipped).`,
    result.inferred.used.fonts ? `Fonts were inferred from the site: ${result.inferred.fonts.join(', ')}.` : '',
    result.inferred.used.primaryColor ? `Primary color was inferred: ${result.inferred.primaryColor}.` : '', '',
    '| Status | Id | Severity | Area | Rule | Page | Widths | Browsers | Evidence | Link | Screenshot | Suggested fix |', '|---|---|---|---|---|---|---|---|---|---|---|---|', ...rows, '',
    ...(result.limits.length ? ['## Limits of this run', '', ...result.limits.map((l) => `- ${l}`), ''] : []),
    ...(data.failures.length ? ['## Not captured', '', ...data.failures.map((f) => `- ${f.browser} ${f.width} ${f.url}: ${f.error}`), ''] : []),
  ].join('\n');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [dir, ...rest] = process.argv.slice(2);
  const options = {};
  let bad = !dir || rest.length % 2 === 1;
  for (let i = 0; i < rest.length; i += 2) { if (['--config', '--previous'].includes(rest[i])) options[rest[i]] = rest[i + 1]; else bad = true; }
  if (bad) {
    console.error('usage: analyze.mjs <capture-dir> [--config audit.config.json] [--previous <older-capture-dir>]');
    process.exit(2);
  }
  const data = JSON.parse(readFileSync(join(dir, 'styles.json'), 'utf8'));
  const config = options['--config'] ? JSON.parse(readFileSync(options['--config'], 'utf8')) : {};
  let result;
  try { result = analyze(data, config); } catch (e) { console.error(e.message); process.exit(1); }
  result.pages = [...new Set(data.pages.map((p) => p.url))];
  if (options['--previous']) {
    const previous = JSON.parse(readFileSync(join(options['--previous'], 'findings.json'), 'utf8'));
    if (previous.findings.some((f) => !f.id) || !previous.pages) {
      console.error('The older findings.json has no ids. Run analyze.mjs on that folder first, then try again.');
      process.exit(1);
    }
    markSolved(result, data, previous, config);
  }
  writeFileSync(join(dir, 'findings.json'), JSON.stringify(result, null, 2));
  writeFileSync(join(dir, 'findings.md'), toMarkdown(result, data));
  console.log(join(dir, 'findings.md'));
}
