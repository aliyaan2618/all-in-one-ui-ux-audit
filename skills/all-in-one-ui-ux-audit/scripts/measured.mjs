// Everything the scripts wrote into a report folder, put together for the report: rule findings, probe results, what pressing and
// typing showed, and what an earlier audit settled. A result that is older than the capture, or about other pages, does not count.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { problems } from './interact.mjs';
import { NEEDS } from './tests.mjs';

export const read = (dir, name) => (existsSync(join(dir, name)) ? JSON.parse(readFileSync(join(dir, name), 'utf8')) : null);
const path = (url) => new URL(url).pathname;
const few = (list, n = 3) => `${list.slice(0, n).join('; ')}${list.length > n ? `; and ${list.length - n} more` : ''}`;

// One result per test over all pages: it fails if one page fails, and passes only if every page was settled.
export function mergeProbe(pages, urls = pages.map((p) => p.url)) {
  const tests = {}, facts = {}, good = pages.filter((p) => !p.error), ids = new Set(good.flatMap((p) => [...Object.keys(p.tests), ...Object.keys(p.facts)])), whole = urls.every((u) => good.some((p) => p.url === u));
  const at = (list) => (list.length === good.length ? (good.length > 1 ? 'every page' : '') : list.length > 3 ? `${list.length} pages` : list.join(', '));
  const say = (rows) => {
    const same = new Map();
    for (const [url, text] of rows) same.set(text, [...(same.get(text) ?? []), path(url)]);
    return [...same].slice(0, 4).map(([text, on]) => `${at(on) ? `${at(on)}: ` : ''}${text}`).join(' ') + (same.size > 4 ? ` And ${same.size - 4} other answers, see probe.json.` : '');
  };
  for (const id of ids) {
    const rows = good.map((p) => [p.url, p.tests[id]]), failed = rows.filter(([, t]) => t?.status === 'fail');
    if (failed.length) { tests[id] = { ...failed[0][1], evidence: say(failed.map(([u, t]) => [u, t.evidence])), pages: failed.map(([u]) => path(u)) }; continue; }
    if (whole && rows.every(([, t]) => t)) {
      const passed = rows.filter(([, t]) => t.status === 'pass');
      tests[id] = passed.length ? { status: 'pass', note: passed.length > 1 ? `${passed.length} pages, e.g. ${passed[0][1].note}` : passed[0][1].note } : { status: 'skipped', why: rows[0][1].why };
      continue;
    }
    const known = good.flatMap((p) => (p.facts[id] ? [[p.url, p.facts[id]]] : p.tests[id] ? [[p.url, `${p.tests[id].note ?? p.tests[id].why}.`]] : []));
    if (known.length) facts[id] = say(known);
  }
  return { tests, facts };
}

// The parts that look the same on several pages need to be judged only once.
export function sharedParts(pages) {
  const groups = new Map();
  for (const p of pages) for (const [part, print] of Object.entries(p.parts ?? {})) { const k = `${part}|${print}`; groups.set(k, [...(groups.get(k) ?? []), path(p.url)]); }
  return [...groups].filter(([, on]) => on.length > 1).map(([k, on]) => ({ part: k.split('|')[0], pages: on }));
}

// Which test a problem from interact.mjs belongs to, and how bad it is.
const BELONGS = [
  [/^axe: /, 'axe', 'High'], [/double click|being sent/, 'STA-04', 'Medium'], [/empty|wrong address/, 'FRM-07', 'Medium'], [/no connection: nothing/, 'STR-05', 'High'], [/nothing is shown/, 'STR-06', 'High'],
  [/not announced/, 'A11-10', 'Medium'], [/types again/, 'FRM-08', 'Low'], [/5,000/, 'STR-09', 'Medium'], [/it worked|still says/, 'STA-08', 'Medium'], [/cannot be pressed/, 'buttons', 'High'], [/could not be/, null],
];
const belongs = (p) => BELONGS.find(([re]) => re.test(p.problem)) ?? (p.kind === 'choice' ? [null, 'A11-01', 'High'] : p.kind === 'error' ? [null, 'console-error', 'High'] : p.kind === 'dialog' ? [null, 'STA-09', /focus stays|not marked|Tab leaves|neither/.test(p.problem) ? 'High' : 'Medium'] : [null, 'STA-10', 'Medium']);

export function measurements(dir) {
  const rules = read(dir, 'findings.json'), data = read(dir, 'styles.json');
  if (!rules) return null;
  const urls = rules.pages ?? [...new Set((data?.pages ?? []).map((p) => p.url))], stale = [], dead = new Set((data?.pages ?? []).filter((p) => p.status >= 400).map((p) => p.url)), alive = urls.filter((u) => !dead.has(u));
  const current = (name) => {
    const rows = read(dir, name);
    if (!rows) return null;
    const list = (Array.isArray(rows) ? rows : [rows]), good = list.filter((r) => !data || !r.at || r.at >= data.capturedAt).filter((r) => !r.url || urls.includes(r.url));
    if (good.length < list.length || (rules.v && list.some((r) => !r.at && !r.error))) stale.push(name);
    return rules.v ? good.filter((r) => r.at || r.error) : good;
  };
  const pages = current('probe.json') ?? [], { tests, facts } = mergeProbe(pages, alive), modes = (current('modes.json') ?? []).filter((m) => m.focus && !m.error), pressed = current('press.json') ?? [], tried = current('interact.json') ?? [], quality = current('quality.json')?.[0] ?? null, unchanged = read(dir, 'unchanged.json');
  const fail = (id, evidence, extra) => { tests[id] = tests[id]?.status === 'fail' ? { ...tests[id], evidence: `${tests[id].evidence}. ${evidence}`, pages: [...new Set([...(tests[id].pages ?? []), ...(extra.pages ?? [])])] } : { status: 'fail', evidence, ...extra }; delete facts[id]; };
  // modes.mjs settles these together with the probe.
  if (modes.length) {
    const covered = modes.flatMap((m) => m.focus.covered.map((c) => `${path(m.url)}${c.width ? ` at ${c.width}px` : ''}: "${c.control}" is under ${c.by}`)), unseen = modes.flatMap((m) => (m.focus.unseen ?? []).map((c) => `"${c}"`));
    if (covered.length) fail('A11-02', `${covered.length} control(s) hidden when focused, e.g. ${covered[0]}`, { fix: 'Set scroll-padding to the height of the bar, or move the bar.', pages: [...new Set(modes.filter((m) => m.focus.covered.length).map((m) => path(m.url)))] });
    else if (alive.every((u) => modes.some((m) => m.url === u && m.focus.complete))) tests['A11-02'] = { status: 'pass', note: 'No control is covered while tabbing at 375 and 1440px' };
    if (unseen.length) fail('A11-01', `Tab reaches ${unseen.length} invisible control(s): ${few(unseen)}`, { severity: 'High', fix: 'Hide them with visibility: hidden or inert, not only with opacity.', pages: [...new Set(modes.filter((m) => m.focus.unseen?.length).map((m) => path(m.url)))] });
    const blocked = modes.filter((m) => m.storageBlocked.broken || m.storageBlocked.errors.length > m.normalErrors);
    if (blocked.length) fail('STR-08', `With storage blocked the page ${blocked[0].storageBlocked.broken ? 'breaks' : `logs: ${blocked[0].storageBlocked.errors[0]}`}`, { severity: 'High', fix: 'Read storage inside try/catch.', pages: blocked.map((m) => path(m.url)), screenshot: blocked[0].screenshots['storage-blocked'] });
    const wide = (k) => modes.filter((m) => m[k] > 1).map((m) => `${path(m.url)} by ${m[k]}px`);
    if (wide('landscapeOverflow').length) fail('RSP-14', `Scrolls sideways on a phone held sideways: ${few(wide('landscapeOverflow'))}`, { fix: 'Fix the layout at 667px width.', pages: modes.filter((m) => m.landscapeOverflow > 1).map((m) => path(m.url)) });
    if (wide('rtlOverflow').length) fail('RSP-19', `Scrolls sideways when read right to left: ${few(wide('rtlOverflow'))}`, { severity: 'Low', fix: 'Use logical properties, such as margin-inline.', pages: modes.filter((m) => m.rtlOverflow > 1).map((m) => path(m.url)) });
    for (const m of modes.filter((x) => x.print)) { const p = m.print, bad = [p.bars.length ? `prints over the text on every sheet: ${few(p.bars, 2)}` : '', p.closed.length ? `${p.closed.length} closed section(s) print without their text, e.g. "${p.closed[0]}"` : ''].filter(Boolean); if (bad.length) fail('RSP-16', `${p.rules ? '' : 'There are no print styles. '}${bad.join('. ')}`, { severity: 'Low', fix: 'Hide the bars and open all sections in @media print.', pages: [path(m.url)] }); }
  } else if (tests['STR-08']?.status === 'pass') { facts['STR-08'] = `${tests['STR-08'].note}. Blocked storage was not tried.`; delete tests['STR-08']; }

  // Lighthouse loads the page like a mid-range phone does. The capture runs on a fast computer and would call almost anything quick.
  const mobile = (quality?.lighthouse.rows ?? []).filter((r) => r.form === 'mobile' && !r.dev), slow = mobile.filter((r) => r.lcp > 2500), jumpy = mobile.filter((r) => r.cls > 0.1);
  if (slow.length) fail('lcp-slow', `On a phone the largest content shows after ${(Math.max(...slow.map((r) => r.lcp)) / 1000).toFixed(1)}s (Lighthouse), limit 2.5s`, { severity: slow.some((r) => r.lcp > 4000) ? 'High' : 'Medium', fix: 'Load the largest element earlier.', pages: slow.map((r) => path(r.url)) });
  if (jumpy.length) fail('cls-high', `On a phone the page jumps while loading: CLS ${Math.max(...jumpy.map((r) => r.cls))} (Lighthouse), limit 0.1`, { severity: jumpy.some((r) => r.cls > 0.25) ? 'High' : 'Medium', fix: 'Reserve space for content that loads late.', pages: jumpy.map((r) => path(r.url)) });

  // Buttons that do nothing or cannot be reached, and everything that went wrong in dialogs, menus and forms.
  const groups = new Map(), put = (id, severity, page, text, browsers) => { const g = groups.get(id) ?? { severity, pages: new Set(), browsers: new Set(), lines: [] }; if (['High', 'Critical'].includes(severity)) g.severity = severity; g.pages.add(page); browsers.forEach((b) => g.browsers.add(b)); if (!g.lines.includes(text)) g.lines.push(text); groups.set(id, g); };
  const bad = new Map();
  for (const r of pressed) for (const p of r.pressed.filter((p) => p.result !== 'ok' && !/by hand\)$/.test(p.result))) { const k = `${path(r.url)}|"${p.label}"${p.phone ? ' on a phone' : ''}: ${p.result}`; bad.set(k, [...(bad.get(k) ?? []), r.browser]); }
  for (const [k, browsers] of bad) put(/: error/.test(k) ? 'console-error' : 'buttons', 'High', k.split('|')[0], k.slice(k.indexOf('|') + 1), browsers);
  for (const r of pressed) { const lost = r.pressed.filter((p) => p.lostFocus).map((p) => `"${p.label}"`); if (lost.length) put('A11-01', 'Medium', path(r.url), `focus is lost after pressing ${few([...new Set(lost)])}, because the button goes away`, [r.browser]); }
  for (const r of tried.filter((x) => x.choices)) {
    const c = r.choices, gone = (list) => c.chosen.filter((t) => !list.includes(t)).map((t) => `"${t}"`);
    if (!c.address && gone(c.reload).length) put('FLW-16', 'Medium', path(r.url), `after a reload these choices are gone: ${few(gone(c.reload))}, and the address never changed`, [r.browser]);
    if (c.back && gone(c.back).length) put('FLW-03', 'Medium', path(r.url), `after Back these choices are gone: ${few(gone(c.back))}`, [r.browser]);
  }
  for (const p of problems(tried)) { const [, id, severity] = belongs(p); if (id) put(id, severity, p.page, `${p.what}: ${p.problem}`, p.browsers); }
  const FIX = { buttons: 'Make it work, or remove it.', 'STA-09': 'Use <dialog> with showModal(), which does all of this.', 'STA-10': 'Set aria-expanded, close on Escape and give focus back.', 'STA-04': 'Disable the button and show progress while sending.', 'FRM-07': 'Show a message next to the field, linked with aria-describedby.', 'A11-10': 'Put the message in an element with role="alert" or "status".', 'FRM-08': 'Clear the error when the user types.' };
  for (const [id, g] of groups) fail(id, few(g.lines, 4), { severity: g.severity, fix: FIX[id] ?? 'Fix the cause.', pages: [...g.pages], browsers: [...g.browsers] });

  // What the pages hold, so that a test is left out only when there is nothing to test, and never on somebody's word.
  const known = pages.length > 0 && alive.every((u) => pages.some((p) => p.url === u && p.inventory)), has = {};
  if (known) {
    for (const p of pages) for (const [k, v] of Object.entries(p.inventory)) has[k] ||= v;
    const complete = tried.length > 0 && alive.every((u) => tried.some((r) => r.url === u && r.popups && !r.lost?.length));
    // A form that only opens in a window is a form too.
    if (tried.some((r) => [...(r.popups?.tested ?? []), ...(r.phone?.tested ?? [])].some((p) => p.fields > 0))) has.fields = has.form = true;
    has.dialogs = complete ? tried.some((r) => [...(r.popups?.tested ?? []), ...(r.phone?.tested ?? [])].some((p) => p.kind === 'dialog')) : null;
    if (data?.signedIn) has.signin = true;
    // Mirroring the page is tried on every page, but says something only where somebody reads it that way.
    for (const [id, [features, why]] of Object.entries(NEEDS)) if ((!tests[id] || id === 'RSP-19') && features.every((f) => has[f] === false)) { tests[id] = { status: 'skipped', why }; delete facts[id]; }
  }
  // What may be claimed as run, according to the files.
  const captured = new Set((data?.pages ?? []).map((p) => p.browser)), used = (b) => captured.has(b) && (!pressed.length || pressed.some((r) => r.browser === b && !r.error)) && (!tried.length || tried.some((r) => r.browser === b && !r.error && !r.lost?.length));
  const ran = !rules.v ? {} : { chromium: captured.has('chromium'), firefox: captured.has('firefox'), webkit: captured.has('webkit'), buttons: pressed.length > 0 && !pressed.some((r) => r.error || r.capped), 'web-quality': !!quality?.lighthouse.rows?.length, speed: !!quality?.lighthouse.rows?.length && !quality.lighthouse.rows.some((r) => r.dev), 'code-scan': !!quality?.detector.source };
  const sheets = existsSync(join(dir, 'sheets')) ? readdirSync(join(dir, 'sheets')).filter((f) => f.endsWith('.png')).map((f) => f.slice(0, -4)).sort() : [];
  return { ...rules, probe: tests, facts, urls: alive, live: !!data && !tried.length && !pressed.length, capturedAt: data?.capturedAt, signedIn: !!data?.signedIn, frames: (data?.pages ?? []).some((p) => p.frames?.length), left: [...new Set([...pressed.flatMap((r) => (r.skipped ?? []).filter((s) => s.why === 'unsafe label').map((s) => s.label)), ...tried.flatMap((r) => r.popups?.left ?? [])])], shared: sharedParts(pages), carried: unchanged?.results ?? {}, has: known ? has : null, ran, used, pressed, tried, quality, stale, sheets, lost: pages.flatMap((p) => p.lost ?? []).concat(tried.flatMap((r) => (r.lost ?? []).map((l) => `${r.browser}: ${l}`))) };
}
