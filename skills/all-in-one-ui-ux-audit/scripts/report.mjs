#!/usr/bin/env node
// Turn report.json (written by the agent) into report.md and report.html, so both always say the same.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, isAbsolute } from 'node:path';
import { pathToFileURL } from 'node:url';
import { cropAround, render } from './html.mjs';
import { apply } from './answers.mjs';
import { measurements } from './measured.mjs';
import { early, starter } from './start.mjs';
import { wording } from './previous.mjs';
import { KINDS, NEEDS, REMOVED, TESTS, canon, idsOf, kindsOf, mayBeSkipped, ruleId } from './tests.mjs';

export { cropAround };

const SEVERITY = ['Critical', 'High', 'Medium', 'Low'];
const LIMIT = { title: 60, evidence: 160, fix: 120, detail: 80, why: 120, how: 120, note: 90, group: 160, summary: 140, lowered: 120 };
// These words say that somebody was there, not what they saw.
const EMPTY = /^\W*(ok(ay)?|fine|good|pass(ed|es)?|done|checked|verified|confirmed|correct|works?( well)?|yes|n\/?a|none|nothing|no (issues?|problems?|findings?)( (found|seen))?|(it )?looks? (good|fine|ok|right|correct)|all (good|fine|ok|correct)|(seen|checked|looked at|judged|reviewed|verified)( it)?( (on|in|at|from) .*)?)\W*$/i;

// Every full audit accounts for all of these: run, or listed with the reason and how to run it.
export const CHECKS = {
  chromium: 'Chromium, all widths',
  firefox: 'Firefox: layout and main interactions',
  webkit: 'WebKit (Safari engine): layout and main interactions',
  impeccable: 'Design review',
  'code-scan': 'Source code scan',
  'web-quality': 'Web quality: accessibility, SEO, best practices',
  speed: 'Load speed on a production build or live site',
  buttons: 'Every button on every page in scope',
  'signed-in': 'Signed-in pages',
  phones: 'Real phones',
  safari: 'Real Safari',
  'screen-reader': 'Screen reader',
};
// Earlier versions listed these runs too. Each is now covered by its own tests in the full list.
const RETIRED = new Set(['judged', 'ai-tells', 'forms', 'stress', 'keyboard', 'modes', 'links-internal', 'links-external', 'headers']);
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
  // Every rule that fired, under the test it belongs to. One false alarm does not excuse the others.
  const fired = new Map(), dropped = list(report.dropped), waved = (rule) => dropped.find((d) => d.test === rule || (!measured?.v && canon(ruleId(d.test)) === canon(ruleId(rule))));
  for (const rule of new Set(list(measured?.findings).filter((f) => f.status !== 'solved').map((f) => f.rule).concat(Object.entries(measured?.probe ?? {}).filter(([, p]) => p.status === 'fail').map(([id]) => id)))) { const id = canon(ruleId(rule)); fired.set(id, [...(fired.get(id) ?? []), rule]); }
  const names = (f) => list(f.tests).map((t) => canon(ruleId(t)));
  const rows = TESTS.map((t) => {
    const found = report.findings.filter((f) => names(f).includes(t.id));
    const open = found.filter((f) => f.status !== 'solved');
    if (open.length) return { ...t, status: 'fail', found: open };
    // An answer under a merged id counts, but cannot excuse a script rule from being measured.
    const answers = (t.scripted ? [t.id] : idsOf(t.id)).map(given).filter(Boolean);
    const g = answers.find((a) => a.status !== 'todo') ?? answers[0];
    const alarms = fired.get(t.id);
    // Solved only holds while nothing fires any more. A new problem of the same kind is not the old one.
    if (found.length && !alarms) return { ...t, by: 'judge', status: 'pass', note: 'Solved', found };
    if (g?.group && !alarms) return { ...t, by: 'judge', status: 'pass', note: g.note };
    if (g && typeof g === 'object' && !g.group && !alarms) return { ...t, ...g, by: 'judge', status: g.status === 'todo' ? 'missing' : g.status };
    if (alarms) return alarms.every(waved) ? { ...t, by: 'judge', status: 'pass', note: `False alarm: ${[...new Set(alarms.map((a) => waved(a).why))].join(' ')}` } : { ...t, status: 'unexplained', rules: alarms.filter((a) => !waved(a)) };
    if (typeof g === 'string') return { ...t, by: 'judge', status: 'pass', note: g };
    const p = measured?.probe?.[t.id], c = measured?.carried?.[t.id];
    if (p) return { ...t, by: 'script', status: p.status, ...(p.status === 'pass' ? { note: `Measured: ${p.note}` } : { why: p.why }) };
    if (c) return { ...t, by: 'earlier', status: c.status, ...(c.status === 'pass' ? { note: `Unchanged since ${c.since}` } : { why: `Unchanged since ${c.since}: ${c.why}` }) };
    if (!t.scripted || !measured) return { ...t, status: 'missing' };
    if (measured.notRun?.[t.id]) return { ...t, status: 'missing', note: measured.notRun[t.id] };
    if (measured.nothing?.[t.id]) return { ...t, by: 'script', status: 'skipped', why: measured.nothing[t.id] };
    return { ...t, by: 'script', status: 'pass', note: 'Measured by script' };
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
    short(name, 'lowered', f.lowered);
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
  for (const key of Object.keys(report.checks ?? {})) if (!CHECKS[key] && !RETIRED.has(key)) errors.push(`checks: there is no check "${key}"`);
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
  const extra = (id) => /^axe-[a-z0-9-]+$/.test(id);
  const known = new Set(TESTS.flatMap((t) => idsOf(t.id)).concat(Object.keys(CHECKS).flatMap(idsOf), [...RETIRED, ...REMOVED], TESTS.length ? Array.from({ length: 7 }, (_, i) => `REG-0${i + 1}`) : [])), areas = new Set(TESTS.map((t) => t.id.split('-')[0]).concat('REG'));
  for (const f of report.findings) {
    if (!list(f.tests).length) errors.push(`finding ${f.id}: list in "tests" the tests it fails`);
    for (const id of list(f.tests)) if (!known.has(id) && !CHECKS[id] && !extra(id)) errors.push(`finding ${f.id}: there is no test "${id}"`);
  }
  for (const d of list(report.dropped)) { if (!known.has(d.test) && !extra(d.test)) errors.push(`dropped: there is no test "${d.test}"`); if (!d.why) errors.push(`dropped ${d.test}: needs "why"`); short(`dropped ${d.test}`, 'note', d.why); }
  for (const [id, entry] of Object.entries(report.results ?? {})) {
    const g = entry?.group ? entry.note : entry, whole = !!entry?.group;
    const group = id.includes(',') ? id.split(',').every((one) => known.has(one.trim())) : areas.has(id);
    if (!known.has(id) && !(group && (typeof g === 'object' || id.includes(',')))) { errors.push(`results: there is no test "${id}"`); continue; }
    // A shared pass must stay believable: one look cannot settle half the list.
    if (typeof g === 'string' && id.split(',').length > 12) errors.push(`result "${id.slice(0, 40)}…": at most 12 tests can share one note`);
    if (typeof g === 'string' && measured?.v && EMPTY.test(g)) { errors.push(`result "${id.slice(0, 40)}": "${g}" does not say what you saw. Name it, best the weakest point that still passes`); continue; }
    if (typeof g === 'string') { if (!g.trim()) errors.push(`result ${id}: say how it was checked`); short(whole ? `answer ${entry.group}` : `result ${id}`, whole ? 'group' : 'note', g); continue; }
    if (g.status === 'todo') continue;
    if (g.status === 'skipped' && measured?.has) {
      if (group && !id.includes(',')) { errors.push(`result ${id}: name the tests one by one. A whole area cannot be skipped`); continue; }
      for (const one of id.split(',').map((x) => x.trim())) {
        const there = NEEDS[one]?.[0].filter((f) => measured.has[f]);
        if (there?.length) errors.push(`result ${one}: cannot be skipped, because the page has: ${there.join(', ')}`);
        else if (!mayBeSkipped(one)) errors.push(`result ${one}: there is always something to look at. Judge it`);
      }
    }
    if (!['skipped', 'not run'].includes(g.status)) errors.push(`result ${id}: status must be skipped or not run. A pass is a short text, a failure is a finding`);
    if (!g.why) errors.push(`result ${id}: needs "why"`);
    if (g.status === 'not run' && (!BLOCKERS[g.blocker] || !g.how)) errors.push(`result ${id}: needs "blocker" and "how"`);
    for (const k of ['why', 'how']) short(`result ${id}`, k, g[k]);
  }
  if (measured?.v) {
    // One look cannot settle half the list, however the ids are spread over the notes.
    const same = new Map();
    for (const [id, e] of Object.entries(report.results ?? {})) { const g = e?.group ? e.note : e; if (typeof g === 'string') same.set(g.trim().toLowerCase(), (same.get(g.trim().toLowerCase()) ?? 0) + id.split(',').length); }
    for (const [text, n] of same) if (n > 12) errors.push(`results: "${text.slice(0, 50)}" stands under ${n} tests. Say for each group what you saw, at most 12 tests in one note`);
    for (const [id, e] of Object.entries(report.results ?? {})) {
      const g = e?.group ? e.note : e;
      if (g?.blocker === 'unfinished') errors.push(`result ${id}: do the test, or name what really stops it`);
      if (typeof g === 'string' && measured.live) for (const one of id.split(',').map((x) => x.trim())) if (/\[test-site\]/.test(TESTS.find((t) => t.id === one)?.text ?? '')) errors.push(`result ${one}: this test needs a test site, and nothing was pressed or sent here. Use "not run" with the blocker "test-site"`);
    }
    if (report.captured && measured.capturedAt && report.captured !== measured.capturedAt) errors.push('this report.json belongs to an earlier capture. Delete it and run `report.mjs <dir> --start` again');
    const RANK = [...SEVERITY], covers = (f, rule) => list(f.tests).includes(rule), open = report.findings, waved = new Set(list(report.dropped).map((d) => d.test));
    const seen = new Map(), note = (rule, severity, pages) => { const x = seen.get(rule) ?? { severity, pages: new Set() }; if (RANK.indexOf(severity) < RANK.indexOf(x.severity)) x.severity = severity; pages.forEach((p) => x.pages.add(p)); seen.set(rule, x); };
    for (const f of list(measured.findings).filter((f) => f.status !== 'solved')) note(f.rule, f.severity, f.page === 'site' ? [] : [new URL(f.page).pathname]);
    for (const [id, p] of Object.entries(measured.probe ?? {})) if (p.status === 'fail') note(id, p.severity ?? 'Medium', p.pages ?? []);
    for (const [rule, x] of seen) {
      const mine = open.filter((f) => !f.draft && f.status !== 'solved' && covers(f, rule)), own = CHECKS[rule] || known.has(rule) || extra(rule);
      if (!mine.length) { if (!waved.has(rule) && own && !open.some((f) => f.draft && covers(f, rule))) errors.push(`the scripts reported ${rule}, but no finding or "dropped" entry names it. Add it to the "tests" of the finding it belongs to, or drop it with the reason`); continue; }
      const best = Math.min(...mine.map((f) => RANK.indexOf(f.severity)));
      if (RANK.indexOf(x.severity) < 2 && best > RANK.indexOf(x.severity) && !mine.some((f) => f.lowered)) errors.push(`finding ${mine[0].id}: the script says ${x.severity} for ${rule}, you say ${mine[0].severity}. Keep it, or give the reason in "lowered"`);
      if (pages.length > 1 && x.pages.size && !mine.some((f) => pagesOf(f).includes('all pages'))) { const absent = [...x.pages].filter((p) => !mine.some((f) => pagesOf(f).includes(p))); if (absent.length) errors.push(`finding ${mine[0].id}: ${rule} was also seen on ${absent.slice(0, 5).join(', ')}. Name those pages, or use "all pages"`); }
    }
    for (const [key, ok] of Object.entries(measured.ran)) if (ok === false && report.checks?.[key]?.status === 'run') errors.push(`check ${key}: the files show no complete run. Run it, or say what is missing`);
    const unseen = measured.sheets.filter((x) => !list(report.looked).includes(x));
    if (unseen.length) errors.push(`looked: open these sheets and list them: ${unseen.join(', ')}`);
  }
  const rows = results(report, measured), missing = rows.filter((t) => t.status === 'missing').map((t) => t.id), odd = rows.filter((t) => t.status === 'unexplained').flatMap((t) => t.rules);
  if (missing.length) errors.push(`tests without a result (${missing.length}): ${missing.join(', ')}`);
  if (odd.length) errors.push(`the script reported these, but no finding or "dropped" entry explains them: ${odd.join(', ')}`);
  return errors;
}

const facts = (r) => [['Site', r.site], ['Date', r.date], ['Build', r.build]].filter(([, v]) => v);
const sorted = (r) => [...r.findings].sort((a, b) => SEVERITY.indexOf(a.severity) - SEVERITY.indexOf(b.severity));
const solvedCount = (r) => r.findings.filter((f) => f.status === 'solved').length;
// Where a problem shows: on phones (under 768px), tablets (768 to 1023px) or desktops. With nothing that limits it, on all three.
export const DEVICES = ['phone', 'tablet', 'desktop'];
const ONLY = { phone: ['target-size', 'target-comfort', 'small-body-text', 'no-viewport-meta', 'zoom-blocked', 'RSP-03', 'RSP-06', 'RSP-14', 'FRM-03'], desktop: ['no-hover-style', 'RSP-10'] };
const KNOWN = new Set([...Array.from({ length: 21 }, (_, i) => 320 + i * 80), 375, 667, 768, 1024, 1366, 2560]);
export function devicesOf(f) {
  const given = list(f.devices).filter((d) => DEVICES.includes(d)), kind = (w) => (w < 768 ? 'phone' : w < 1024 ? 'tablet' : 'desktop');
  if (given.length) return DEVICES.filter((d) => given.includes(d));
  const words = `${f.title} ${f.evidence}`;
  if (/only on phones|\bon (an? )?(android |small |sideways )?phones?\b|landscape/i.test(words)) return ['phone'];
  const widths = list(f.width).map(Number).filter(Boolean), said = [...words.matchAll(/\b(\d{3,4})(?:px|x\d{3,4}\b)/g)].map((m) => Number(m[1])).filter((w) => KNOWN.has(w)), range = [...words.matchAll(/\b(\d{3,4}) to (\d{3,4})px/g)].flatMap(([, a, b]) => [320, 768, 1024, 1440].filter((w) => w >= a && w <= b).concat(Number(a), Number(b)));
  // Most rules are checked once, at one wide size. That says nothing about the other devices.
  const at = widths.length > 1 || (widths.length && widths[0] < 1024) ? widths : [...said, ...range];
  if (at.length) return DEVICES.filter((d) => at.some((w) => kind(w) === d));
  const tests = list(f.tests), one = Object.keys(ONLY).find((d) => tests.length && tests.every((t) => ONLY[d].includes(t)));
  return one ? [one] : DEVICES;
}
// A finding names one page, a list of pages, or "all pages".
const pagesOf = (f) => list(f.page);
const where = (f) => [pagesOf(f).length > 3 ? `${pagesOf(f).length} pages` : pagesOf(f).join(', '), list(f.width).map((w) => (typeof w === 'number' ? `${w}px` : w)).join(', '), list(f.browsers).join(', '), devicesOf(f).length < 3 ? devicesOf(f).join(' and ') : ''].filter(Boolean).join(' · ');
const caught = (f) => [...new Set(list(f.tests).map(canon))].filter((id) => !RETIRED.has(id)).map((id) => TESTS.find((t) => t.id === id) ?? { id, name: CHECKS[id] ?? id });
const top = (r) => list(r.top).map((id) => r.findings.find((f) => String(f.id) === String(id)));

const LABEL = { pass: 'Pass', fail: 'Fail', skipped: 'Skipped', 'not run': "Couldn't run", done: 'Done' };
const MARK = { pass: '✅', fail: '❌', skipped: '⏭️', 'not run': '⚠️', done: '☑️' };
// A reader should know what a pass rests on: a measurement, a look, or an earlier audit.
export const basis = (rows) => [['measured by script', 'script'], ['judged by looking', 'judge'], ['kept from an earlier audit', 'earlier']].map(([text, by]) => [text, rows.filter((t) => t.by === by && t.status === 'pass').length]).filter(([, n]) => n);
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
    `## Verdict: ${verdict(r)}`, '', `✅ Solved ${solvedCount(r)} of ${r.findings.length} findings`, '', `${rows.length} tests: ${tally(rows).map(([k, n]) => `${MARK[k]} ${n} ${LABEL[k].toLowerCase()}`).join(' · ')}`, '', `Passes: ${basis(rows).map(([text, n]) => `${n} ${text}`).join(', ')}.`, '', ...list(r.summary).map((s) => `- ${s}`), ''];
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
  const view = (f) => ({ ...f, solved: f.status === 'solved', anchor: anchor(f), links: links(f), shots: shots(f.screenshot), after: shots(f.after), where: where(f), devices: devicesOf(f), kinds: kindsOf(list(f.tests)), pages: pagesOf(f), caught: caught(f) });
  const rows = results(r, measured).map((t) => (t.found ? { ...t, found: t.found.map(view) } : t));
  return render({
    title: r.title ?? 'UI/UX audit', date: r.date ?? '', build: r.build ?? '', site: r.site, summary: list(r.summary), pages: list(r.pages),
    verdict: verdict(r), findings: sorted(r).map(view), top: top(r).map(view), rows, kinds: KINDS, basis: basis(rows), markdown: toMarkdown(r, measured),
  }, dir);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [dir, flag] = process.argv.slice(2);
  if (!dir || (flag && !['--unfinished', '--start', '--look'].includes(flag))) {
    console.error('usage: report.mjs <report-dir> --start          (writes a first report.json from the measurements)\n       report.mjs <report-dir> [--unfinished]   (reads answers.json or report.json, writes report.md and report.html)');
    process.exit(2);
  }
  if (flag === '--look') { writeFileSync(join(dir, 'look.md'), early(dir)); console.log(join(dir, 'look.md')); process.exit(0); }
  if (flag === '--start') {
    const target = join(dir, 'report.json');
    if (existsSync(target)) { console.error(`${target} exists already. Edit it, or delete it to start over.`); process.exit(1); }
    const { report: first, checklist } = starter(dir);
    writeFileSync(target, JSON.stringify(first, null, 2));
    writeFileSync(join(dir, 'checklist.md'), checklist);
    console.log(`${target}: ${first.findings.length} draft findings and ${Object.values(first.checks).filter((c) => c.blocker === 'unfinished').length} test runs to fill in\n${join(dir, 'checklist.md')}: ${checklist.match(/^- \*\*/gm)?.length ?? 0} tests to do`);
    process.exit(0);
  }
  let report = JSON.parse(readFileSync(join(dir, 'report.json'), 'utf8')), wrong = [];
  const given = join(dir, 'answers.json'), kept = join(dir, 'drafts.json');
  if (existsSync(given)) {
    // The drafts stay as they were, so the answers can be corrected and applied again.
    if (!existsSync(kept)) writeFileSync(kept, JSON.stringify(report, null, 2));
    let answers;
    try { answers = JSON.parse(readFileSync(given, 'utf8')); } catch (e) { console.error(`answers.json is not valid JSON: ${e.message}`); process.exit(1); }
    const places = join(dir, 'places.json');
    ({ report, errors: wrong } = apply(JSON.parse(readFileSync(kept, 'utf8')), answers, existsSync(places) ? JSON.parse(readFileSync(places, 'utf8')) : []));
  }
  const measured = measurements(dir);
  const errors = [...wrong, ...check(report, dir, measured)], todo = unfinished(report);
  if (!errors.length && todo.length && !flag) errors.push(`These checks are possible here and have not been run: ${todo.join(', ')}. Run them first. Use --unfinished only if the user asked to stop here.`);
  if (errors.length) {
    console.error(errors.join('\n'));
    process.exit(1);
  }
  if (existsSync(given)) writeFileSync(join(dir, 'report.json'), JSON.stringify(report, null, 2));
  writeFileSync(join(dir, 'report.md'), toMarkdown(report, measured));
  writeFileSync(join(dir, 'report.html'), toHtml(report, dir, measured));
  // Which wording of each test was answered, for the next audit with --previous.
  writeFileSync(join(dir, 'wording.json'), JSON.stringify(wording()));
  console.log(`${join(dir, 'report.md')}\n${join(dir, 'report.html')}`);
}
