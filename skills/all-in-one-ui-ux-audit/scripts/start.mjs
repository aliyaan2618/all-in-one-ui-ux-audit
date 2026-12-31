// Writes the first report.json from what the scripts measured, so the agent only confirms, judges and fills gaps.
import { existsSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { RULES, TESTS, ruleId } from './tests.mjs';

const read = (dir, name) => (existsSync(join(dir, name)) ? JSON.parse(readFileSync(join(dir, name), 'utf8')) : null);
const cut = (s, n) => { const text = String(s).replace(/\s+/g, ' ').trim(); return text.length > n ? `${text.slice(0, n - 1)}…` : text; };
const isLocal = (url) => /^(localhost|127\.|\[::1\]|10\.|192\.168\.)|\.(test|localhost|local)$/.test(new URL(url).hostname);

export function starter(dir) {
  const data = read(dir, 'styles.json'), measured = read(dir, 'findings.json'), pressed = read(dir, 'press.json');
  if (!data || !measured) throw new Error('Run capture.mjs and analyze.mjs on this folder first.');
  const paths = [...new Set(data.pages.map((p) => new URL(p.url).pathname))];
  const urls = [...new Set(data.pages.map((p) => p.url))], local = isLocal(urls[0]);
  const widths = (name) => [...new Set(data.pages.filter((p) => p.browser === name).map((p) => p.width))];
  const todo = (detail) => ({ status: detail ? 'partial' : 'not run', ...(detail ? { detail } : {}), blocker: 'unfinished', why: 'Not done yet.', how: 'Run it now.' });
  const seen = (name) => (widths(name).length ? `${urls.length} page(s) at ${widths(name).join(', ')}px` : '');
  const notRun = (blocker, why, how) => ({ status: 'not run', blocker, why, how });

  // One draft per rule. Rows of the same rule usually share a cause.
  const drafts = new Map();
  for (const f of measured.findings.filter((f) => f.status !== 'solved')) {
    const rule = ruleId(f.rule), draft = drafts.get(rule);
    const page = f.page === 'site' ? 'all pages' : new URL(f.page).pathname;
    if (draft) {
      if (!draft.page.includes(page)) draft.page.push(page);
      if (draft.also.length < 20) draft.also.push(cut(`${page}: ${f.evidence}`, 200));
      continue;
    }
    drafts.set(rule, {
      id: String(drafts.size + 1), draft: true, severity: f.severity, title: cut(`Fails: ${RULES[rule]?.[1] ?? rule}`, 60), evidence: cut(f.evidence, 160), fix: cut(f.fix, 120),
      page: [page], width: f.widths, browsers: f.browsers ?? [], tests: [rule],
      link: [{ label: 'Page', url: f.link ?? urls[0] }], ...(f.screenshot ? { screenshot: f.screenshot } : {}), status: 'open', also: [],
    });
  }

  for (const d of drafts.values()) if (d.page.length === paths.length && paths.length > 1) d.page = ['all pages'];

  const results = {};
  for (const t of TESTS) if (!t.scripted && !t.id.startsWith('REG')) results[t.id] = { status: 'todo', test: t.name };
  const skip = (why, ...ids) => { for (const id of ids) results[id] = { status: 'skipped', why }; };
  skip('Only run when asked. The widths above were tested.', 'RSP-12');
  if (urls.length === 1) skip('Only one page was audited.', 'CLR-09', 'TYP-05', 'LAY-05', 'CMP-04', 'LNK-08');
  if (!data.pages.some((p) => p.fields?.some((f) => f.type === 'file'))) skip('There is no file upload.', 'FRM-12', 'STR-11');
  results['A11-11'] = notRun('person', 'Someone has to listen to what it reads out.', 'Read the page from top to bottom with VoiceOver or NVDA.');
  results.REG = { status: 'skipped', why: 'Only used to compare two versions of a page.' };
  for (const [rule, why] of Object.entries(measured.notRun ?? {})) results[rule] = { status: 'todo', test: `${RULES[rule]?.[1] ?? rule} (${why})` };
  if (measured.notRun?.['dark-contrast']) skip('The page has no dark theme.', 'dark-contrast', 'CLR-08', 'STA-15');

  const header = notRun('public-site', 'The scanner cannot reach a local site.', 'After launch, run the capture with `--headers`.');
  if (local && results['security-header']) results['security-header'] = header;
  const ext = data.externalLinks;
  return {
    title: `UI/UX audit: ${local && urls.length === 1 ? basename(new URL(urls[0]).pathname) || new URL(urls[0]).host : new URL(urls[0]).host}`, site: urls[0], date: data.capturedAt.slice(0, 10), build: '',
    ...(paths.length > 1 ? { pages: paths.map((path) => ({ path, type: '', judged: false })) } : {}),
    summary: [], top: [], findings: [...drafts.values()],
    checks: {
      chromium: widths('chromium').length ? { status: 'run', detail: seen('chromium') } : todo(), firefox: todo(seen('firefox')), webkit: todo(seen('webkit')),
      judged: todo(), 'ai-tells': todo(), impeccable: todo(), 'code-scan': todo(), 'web-quality': todo(), speed: todo(),
      buttons: pressed && !pressed.some((r) => r.error || r.capped) ? { status: 'run', detail: cut(pressed.map((r) => `${r.pressed.length} in ${r.browser}`).join(', '), 80) } : todo(),
      forms: todo(), stress: todo(), keyboard: todo(), modes: todo(),
      'links-internal': data.links.skipped || data.links.unverified?.length ? todo(`${data.links.checked - (data.links.unverified?.length ?? 0)} of ${data.links.checked + data.links.skipped} links`) : { status: 'run', detail: `${data.links.checked} links` },
      'links-external': ext ? { status: 'run', detail: `${ext.checked} links` } : todo(),
      headers: data.headers?.some((h) => h.failed) ? { status: 'run', detail: data.headers.map((h) => `${h.host}: ${h.grade}`).join(', ') } : local ? header : todo(),
      'signed-in': todo(),
      phones: notRun('device', 'No phone is connected here.', 'Open the page on an iPhone and an Android phone and tap through it.'),
      safari: notRun('device', 'Safari runs only on Apple devices. WebKit was tested instead.', 'Open the page in Safari on a Mac and repeat the main actions.'),
      'screen-reader': notRun('person', 'Someone has to listen to what it reads out.', 'Read the page from top to bottom with VoiceOver or NVDA.'),
    },
    results, dropped: [],
  };
}
