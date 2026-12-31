#!/usr/bin/env node
// Turn report.json (written by the agent) into report.md and report.html, so both always say the same.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, isAbsolute } from 'node:path';
import { pathToFileURL } from 'node:url';
import { cropAround, render } from './html.mjs';
import { starter } from './start.mjs';
import { TESTS, ruleId } from './tests.mjs';

export { cropAround };

const SEVERITY = ['Critical', 'High', 'Medium', 'Low'];
const LIMIT = { title: 60, evidence: 160, fix: 120, detail: 80, why: 120, how: 120, note: 90, summary: 140 };

// Every full audit accounts for all of these: run, or listed with the reason and how to run it.
export const CHECKS = {
  chromium: 'Chromium, all widths',
  firefox: 'Firefox: layout and main interactions',
  webkit: 'WebKit (Safari engine): layout and main interactions',
  judged: 'Judged checks from the reference files',
  'ai-tells': 'AI tells',
  impeccable: 'Impeccable critique',
  'code-scan': 'Source code scan',
  'web-quality': 'Web quality: accessibility, SEO, best practices',
  speed: 'Load speed on a production build or live site',
  buttons: 'Every button on every page in scope',
  forms: 'Every form',
  stress: 'Stress tests',
  keyboard: 'Keyboard pass',
  modes: 'Print, forced colors, 200% text, right-to-left',
  'links-internal': 'Internal links',
  'links-external': 'External links',
  headers: 'Security headers',
  'signed-in': 'Signed-in pages',
  phones: 'Real phones',
  safari: 'Real Safari',
  'screen-reader': 'Screen reader',
};
// The only reasons a check may be left out. Time is not one of them.
const BLOCKERS = {
  'public-site': 'Needs a public site',
  'test-site': 'Needs a test site',
  'sign-in': 'Needs your sign-in',
  permission: 'Needs your OK',
  device: 'Needs a real device',
  person: 'Needs a person',
  'tool-failed': 'Tool did not start',
  'not-applicable': 'Nothing to test',
  'user-scope': 'You asked to leave it out',
  unfinished: 'Not done yet',
};

const list = (v) => (v === undefined || v === null || v === '' ? [] : Array.isArray(v) ? v : [v]);
const links = (f) => list(f.link).map((l) => (typeof l === 'string' ? { url: l, label: l.replace(/^https?:\/\//, '') } : { url: l.url, label: l.label ?? l.url }));
const shots = (v) => list(v).map((s) => (typeof s === 'string' ? { file: s } : s)).map((s) => ({ file: s.file, boxes: Array.isArray(s.box?.[0]) ? s.box : s.box ? [s.box] : [] }));
const entry = (r, key) => ({ status: 'not run', blocker: 'unfinished', ...r.checks?.[key] });
const notRun = (r) => Object.keys(CHECKS).filter((k) => entry(r, k).status !== 'run');
export const unfinished = (r) => notRun(r).filter((k) => entry(r, k).blocker === 'unfinished');

export function verdict(report) {
  const open = report.findings.filter((f) => f.status !== 'solved');
  if (open.some((f) => ['Critical', 'High'].includes(f.severity))) return 'Fail';
  if (notRun(report).some((k) => ['unfinished', 'tool-failed'].includes(entry(report, k).blocker))) return 'Incomplete';
  return open.length ? 'Conditional' : 'Pass';
}

// One result for every test. A test run is "done", not "passed": what it found shows in the tests below it.
// Failures come from the findings, script rules from findings.json, and the rest from report.json.
export function results(report, measured) {
  // A key can name one test, several ("SCN-05, SCN-06") or an area ("REG"). A leftover "todo" gives way to the others.
  const groups = Object.entries(report.results ?? {}).filter(([k]) => k.includes(','));
  const given = (id) => {
    const own = report.results?.[id];
    return own && own.status !== 'todo' ? own : groups.find(([k]) => k.split(',').some((one) => one.trim() === id))?.[1] ?? report.results?.[id.split('-')[0]] ?? own;
  };
  const fired = new Set(list(measured?.findings).filter((f) => f.status !== 'solved').map((f) => ruleId(f.rule)));
  const rows = TESTS.map((t) => {
    const found = report.findings.filter((f) => list(f.tests).includes(t.id));
    const open = found.filter((f) => f.status !== 'solved');
    if (open.length) return { ...t, status: 'fail', found: open };
    if (found.length) return { ...t, status: 'pass', note: 'Solved', found };
    const g = given(t.id);
    if (g && typeof g === 'object') return { ...t, ...g, status: g.status === 'todo' ? 'missing' : g.status };
    const alarm = list(report.dropped).find((d) => d.test === t.id);
    if (alarm) return { ...t, status: 'pass', note: `False alarm: ${alarm.why}` };
    if (typeof g === 'string') return { ...t, status: 'pass', note: g };
    if (!t.scripted) return { ...t, status: 'missing' };
    if (!measured) return { ...t, status: 'missing' };
    if (measured.notRun?.[t.id]) return { ...t, status: 'missing', note: measured.notRun[t.id] };
    return fired.has(t.id) ? { ...t, status: 'unexplained' } : { ...t, status: 'pass', note: 'Measured by script' };
  });
  const runs = Object.entries(CHECKS).map(([id, name]) => {
    const c = entry(report, id);
    return { id, name, area: 'Test runs', status: c.status === 'run' ? 'done' : c.blocker === 'not-applicable' || c.blocker === 'user-scope' ? 'skipped' : 'not run', partial: c.status === 'partial', note: c.detail, blocker: c.blocker, why: c.why, how: c.how };
  });
  return [...runs, ...rows];
}

export function check(report, dir, measured) {
  if (!Array.isArray(report.findings)) return ['"findings" must be a list'];
  const errors = [], ids = new Set();
  const short = (name, key, value) => { if (String(value ?? '').length > LIMIT[key]) errors.push(`${name}: "${key}" is ${String(value).length} characters, keep it to ${LIMIT[key]}`); };
  for (const s of list(report.summary)) short('summary', 'summary', s);
  for (const [i, f] of report.findings.entries()) {
    const name = `finding ${f.id ?? i + 1}`;
    if (f.draft) { errors.push(`${name}: still a draft (${f.title}). Confirm it, write a plain title and remove "draft" and "also", or move it to "dropped"`); ids.add(String(f.id)); continue; }
    if (!f.id) errors.push(`${name}: needs an id`);
    else if (ids.has(String(f.id))) errors.push(`${name}: id is used twice`);
    ids.add(String(f.id));
    if (!SEVERITY.includes(f.severity)) errors.push(`${name}: severity must be ${SEVERITY.join(', ')}`);
    for (const key of ['title', 'evidence', 'fix']) { if (!f[key]) errors.push(`${name}: needs "${key}"`); short(name, key, f[key]); }
    if (!['open', 'solved'].includes(f.status ?? 'open')) errors.push(`${name}: status must be open or solved`);
    if (f.status === 'solved' && !f.solvedBy) errors.push(`${name}: say in "solvedBy" how the fix was checked`);
    if (!links(f).length) errors.push(`${name}: needs a link to the issue`);
    for (const l of links(f)) if (!/^https?:\/\/\S+$/.test(l.url ?? '')) errors.push(`${name}: link must start with http:// or https://`);
    for (const s of [...shots(f.screenshot), ...shots(f.after)]) {
      if (!s.file || isAbsolute(s.file) || s.file.split(/[\\/]/).includes('..')) errors.push(`${name}: screenshot must be inside the report folder`);
      else if (!s.file.endsWith('.png')) errors.push(`${name}: screenshot ${s.file} must be a PNG`);
      else if (dir && !existsSync(join(dir, s.file))) errors.push(`${name}: screenshot ${s.file} does not exist`);
      if (s.boxes.some((b) => b.length !== 4 || !b.every(Number.isFinite))) errors.push(`${name}: box must be [x, y, width, height] in image pixels`);
    }
  }
  for (const id of list(report.top)) if (!ids.has(String(id))) errors.push(`top: there is no finding ${id}`);
  for (const key of Object.keys(report.checks ?? {})) if (!CHECKS[key]) errors.push(`checks: there is no check "${key}"`);
  for (const key of Object.keys(CHECKS)) {
    const c = report.checks?.[key];
    if (!c) { errors.push(`check ${key}: missing. Run it, or give status, blocker, why and how`); continue; }
    if (!['run', 'partial', 'not run'].includes(c.status)) errors.push(`check ${key}: status must be run, partial or not run`);
    if (c.status !== 'not run' && !c.detail) errors.push(`check ${key}: say in "detail" what was covered`);
    if (c.status !== 'run') {
      if (!BLOCKERS[c.blocker]) errors.push(`check ${key}: blocker must be ${Object.keys(BLOCKERS).join(', ')}`);
      if (!c.why) errors.push(`check ${key}: needs "why"`);
      if (!c.how && !['not-applicable', 'user-scope'].includes(c.blocker)) errors.push(`check ${key}: needs "how" (how to run it)`);
    }
    for (const k of ['detail', 'why', 'how']) short(`check ${key}`, k, c[k]);
  }
  if (report.site && !/^https?:\/\/\S+$/.test(report.site)) errors.push('site: must start with http:// or https://');
  // With several pages, the report says which were judged in full and which were only measured.
  const captured = [...new Set(list(measured?.pages).map((u) => new URL(u).pathname))], pages = list(report.pages);
  if (captured.length > 1) {
    const listed = new Set(pages.map((p) => p.path)), absent = captured.filter((p) => !listed.has(p));
    if (absent.length) errors.push(`pages: ${absent.length} captured page(s) are not listed: ${absent.slice(0, 5).join(', ')}`);
  }
  for (const p of pages) if (!p.path || !p.type || typeof p.judged !== 'boolean') errors.push(`pages: ${p.path || 'a page'} needs "path", "type" and "judged" (true or false)`);
  for (const type of new Set(pages.map((p) => p.type).filter(Boolean))) if (!pages.some((p) => p.type === type && p.judged)) errors.push(`pages: no page of the type "${type}" was judged. Judge at least one of each type`);
  if (pages.length > 1) for (const f of report.findings) for (const path of pagesOf(f)) if (path !== 'all pages' && !pages.some((p) => p.path === path)) errors.push(`finding ${f.id}: page "${path}" is not in "pages". Use a listed path or "all pages"`);
  const known = new Set(TESTS.map((t) => t.id)), areas = new Set(TESTS.map((t) => t.id.split('-')[0]));
  for (const f of report.findings) {
    if (!list(f.tests).length) errors.push(`finding ${f.id}: list in "tests" the tests it fails`);
    for (const id of list(f.tests)) if (!known.has(id) && !CHECKS[id]) errors.push(`finding ${f.id}: there is no test "${id}"`);
  }
  for (const d of list(report.dropped)) { if (!known.has(d.test)) errors.push(`dropped: there is no test "${d.test}"`); if (!d.why) errors.push(`dropped ${d.test}: needs "why"`); short(`dropped ${d.test}`, 'note', d.why); }
  for (const [id, g] of Object.entries(report.results ?? {})) {
    const group = id.includes(',') ? id.split(',').every((one) => known.has(one.trim())) : areas.has(id);
    if (!known.has(id) && !(group && typeof g === 'object')) { errors.push(`results: there is no test "${id}"`); continue; }
    if (typeof g === 'string') { if (!g.trim()) errors.push(`result ${id}: say how it was checked`); short(`result ${id}`, 'note', g); continue; }
    if (g.status === 'todo') continue;
    if (!['skipped', 'not run'].includes(g.status)) errors.push(`result ${id}: status must be skipped or not run. A pass is a short text, a failure is a finding`);
    if (!g.why) errors.push(`result ${id}: needs "why"`);
    if (g.status === 'not run' && (!BLOCKERS[g.blocker] || !g.how)) errors.push(`result ${id}: needs "blocker" and "how"`);
    for (const k of ['why', 'how']) short(`result ${id}`, k, g[k]);
  }
  const rows = results(report, measured), missing = rows.filter((t) => t.status === 'missing').map((t) => t.id), odd = rows.filter((t) => t.status === 'unexplained').map((t) => t.id);
  if (missing.length) errors.push(`tests without a result (${missing.length}): ${missing.join(', ')}`);
  if (odd.length) errors.push(`the script reported these, but no finding or "dropped" entry explains them: ${odd.join(', ')}`);
  return errors;
}

const facts = (r) => [['Site', r.site], ['Date', r.date], ['Build', r.build]].filter(([, v]) => v);
const sorted = (r) => [...r.findings].sort((a, b) => SEVERITY.indexOf(a.severity) - SEVERITY.indexOf(b.severity));
const solvedCount = (r) => r.findings.filter((f) => f.status === 'solved').length;
// A finding names one page, a list of pages, or "all pages".
const pagesOf = (f) => list(f.page);
const where = (f) => [pagesOf(f).length > 3 ? `${pagesOf(f).length} pages` : pagesOf(f).join(', '), list(f.width).map((w) => (typeof w === 'number' ? `${w}px` : w)).join(', '), list(f.browsers).join(', ')].filter(Boolean).join(' · ');
const caught = (f) => list(f.tests).map((id) => TESTS.find((t) => t.id === id) ?? { id, name: CHECKS[id] ?? id });
const top = (r) => list(r.top).map((id) => r.findings.find((f) => String(f.id) === String(id)));

const LABEL = { pass: 'Pass', fail: 'Fail', skipped: 'Skipped', 'not run': "Couldn't run", done: 'Done' };
const MARK = { pass: '✅', fail: '❌', skipped: '⏭️', 'not run': '⚠️', done: '☑️' };
const tally = (rows) => Object.keys(LABEL).map((k) => [k, rows.filter((t) => t.status === k).length]).filter(([, n]) => n);

export function toMarkdown(r, measured) {
  const cell = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim() || '-';
  const rows = results(r, measured);
  const outcome = (t) => {
    if (t.status === 'fail') return `See ${t.found.map((f) => `[${cell(f.id)}. ${cell(f.title)}](#${anchor(f)})`).join(', ')}`;
    if (['pass', 'done'].includes(t.status)) return `${cell(t.note)}${t.found ? `: ${t.found.map((f) => `[${cell(f.title)}](#${anchor(f)})`).join(', ')}` : ''}`;
    return `${t.partial ? `Partly run: ${cell(t.note)}. ` : ''}${cell(t.why)}${t.how ? ` **To run it:** ${cell(t.how)}` : ''}`;
  };
  const out = [`# ${r.title ?? 'UI/UX audit'}`, '', facts(r).map(([k, v]) => `${k}: ${v}`).join(' · '), '',
    `## Verdict: ${verdict(r)}`, '', `✅ Solved ${solvedCount(r)} of ${r.findings.length} findings`, '', `${rows.length} tests: ${tally(rows).map(([k, n]) => `${MARK[k]} ${n} ${LABEL[k].toLowerCase()}`).join(' · ')}`, '', ...list(r.summary).map((s) => `- ${s}`), ''];
  const pages = list(r.pages);
  if (pages.length > 1) out.push(`${pages.length} pages: ${pages.filter((p) => p.judged).length} judged in full, at least one per page type. The others were measured by the scripts only.`, '');
  if (top(r).length) out.push('## Fix first', '', ...top(r).map((f, i) => `${i + 1}. ${f.status === 'solved' ? '✅ ' : ''}[${f.title}](#${anchor(f)})`), '');
  out.push('## Findings', '', '| Status | # | Severity | Problem | Fix | Caught by | Where | Link | Screenshot |', '|---|---|---|---|---|---|---|---|---|',
    ...sorted(r).map((f) => `| ${f.status === 'solved' ? '✅ Solved' : '⬜ Open'} | <a id="${anchor(f)}"></a>${cell(f.id)} | ${f.severity} | **${cell(f.title)}.** ${cell(f.evidence)}${f.solvedBy ? ` Rechecked: ${cell(f.solvedBy)}` : ''} | ${cell(f.fix)} | ${cell(caught(f).map((t) => t.name).join('; '))} | ${cell(where(f))} | ${links(f).map((l) => `[${cell(l.label)}](${l.url})`).join(', ')} | ${[...shots(f.screenshot), ...shots(f.after)].map((s) => `[${cell(s.file.split('/').pop())}](${encodeURI(s.file)})`).join(', ') || '-'} |`), '');
  if (pages.length > 1) out.push('## Pages', '', '| Page | Type | Tested | Open findings |', '|---|---|---|---|', ...pages.map((p) => `| ${cell(p.path)} | ${cell(p.type)} | ${p.judged ? 'Judged in full' : 'Measured by scripts'} | ${r.findings.filter((f) => f.status !== 'solved' && (pagesOf(f).includes(p.path) || pagesOf(f).includes('all pages'))).length} |`), '');
  out.push(`## All ${rows.length} tests`, '', '| Result | Area | Test | Why |', '|---|---|---|---|',
    ...rows.map((t) => `| ${MARK[t.status]} ${LABEL[t.status]} | ${t.area} | ${cell(t.name)} | ${outcome(t)} |`), '');
  return out.join('\n');
}

const anchor = (f) => `finding-${String(f.id).replace(/[^\w-]/g, '-')}`;

export function toHtml(r, dir = '.', measured) {
  const view = (f) => ({ ...f, solved: f.status === 'solved', anchor: anchor(f), links: links(f), shots: shots(f.screenshot), after: shots(f.after), where: where(f), pages: pagesOf(f), caught: caught(f) });
  const rows = results(r, measured).map((t) => (t.found ? { ...t, found: t.found.map(view) } : t));
  return render({
    title: r.title ?? 'UI/UX audit', date: r.date ?? '', build: r.build ?? '', site: r.site, summary: list(r.summary), pages: list(r.pages),
    verdict: verdict(r), findings: sorted(r).map(view), top: top(r).map(view), rows, markdown: toMarkdown(r, measured),
  }, dir);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [dir, flag] = process.argv.slice(2);
  if (!dir || (flag && !['--unfinished', '--start'].includes(flag))) {
    console.error('usage: report.mjs <report-dir> --start          (writes a first report.json from the measurements)\n       report.mjs <report-dir> [--unfinished]   (reads report.json, writes report.md and report.html)');
    process.exit(2);
  }
  if (flag === '--start') {
    const target = join(dir, 'report.json');
    if (existsSync(target)) { console.error(`${target} exists already. Edit it, or delete it to start over.`); process.exit(1); }
    const first = starter(dir);
    writeFileSync(target, JSON.stringify(first, null, 2));
    console.log(`${target}: ${first.findings.length} draft findings, ${Object.values(first.results).filter((r) => r.status === 'todo').length} tests and ${Object.values(first.checks).filter((c) => c.blocker === 'unfinished').length} test runs to fill in`);
    process.exit(0);
  }
  const report = JSON.parse(readFileSync(join(dir, 'report.json'), 'utf8'));
  const file = join(dir, 'findings.json'), measured = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
  const errors = check(report, dir, measured), todo = unfinished(report);
  if (!errors.length && todo.length && !flag) errors.push(`These checks are possible here and have not been run: ${todo.join(', ')}. Run them first. Use --unfinished only if the user asked to stop here.`);
  if (errors.length) {
    console.error(errors.join('\n'));
    process.exit(1);
  }
  writeFileSync(join(dir, 'report.md'), toMarkdown(report, measured));
  writeFileSync(join(dir, 'report.html'), toHtml(report, dir, measured));
  console.log(`${join(dir, 'report.md')}\n${join(dir, 'report.html')}`);
}
