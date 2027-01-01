#!/usr/bin/env node
// Compare a new run with an earlier, finished audit, and keep the judged results of what did not change.
// The scripts measure everything again. Only answers that needed judging are kept, and only when all they depend on is the same.
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { measurements, read } from './measured.mjs';
import { changedParts, decode } from './pixels.mjs';
import { results } from './report.mjs';
import { TESTS, canon, ruleId } from './tests.mjs';

const print = (s) => createHash('sha1').update(s).digest('hex').slice(0, 10);
// The wording of every test, so an answer to an older version of a test is not reused.
export const wording = () => Object.fromEntries(TESTS.filter((t) => !t.scripted).map((t) => [t.id, print(t.text)]));

// What each judged test depends on. Behavior depends on all of it.
export function dependsOn(id) {
  const area = id.slice(0, 3), n = Number(id.slice(4));
  // These lead off the page: to other pages, other sites or the server. Nothing here shows whether those changed.
  if (['SCN', 'STR'].includes(area) || ['FLW-01', 'FLW-02', 'FLW-04', 'FLW-06', 'FLW-07', 'FLW-12', 'LNK-01', 'LNK-08', 'STA-02', 'STA-05', 'STA-06', 'STA-07', 'STA-08', 'LAY-05', 'CNT-06'].includes(id)) return ['outside'];
  if (['CLR-06', 'CLR-07'].includes(id)) return ['look', 'css'];
  // The normal picture does not show a menu that opens, a print, a dark theme or movement.
  if (['RSP-03', 'RSP-07', 'RSP-13', 'RSP-14', 'RSP-16', 'RSP-17', 'RSP-19', 'CLR-08', 'POL-09'].includes(id)) return ['look', 'css', 'code'];
  if (area === 'CMP' && n === 9) return ['source'];
  if (['RSP', 'CLR', 'TYP', 'LAY', 'CMP', 'POL'].includes(area) || (area === 'AIT' && n < 10)) return ['look'];
  if (area === 'CNT' || area === 'AIT') return ['text', 'look'];
  if (id === 'impeccable') return ['text', 'look'];
  return ['text', 'look', 'code', 'css'];
}

export function compareRuns(before, after) {
  const a = read(before, 'styles.json'), b = read(after, 'styles.json'), oldProbe = read(before, 'probe.json') ?? [], newProbe = read(after, 'probe.json') ?? [];
  const changes = [], kinds = { look: true, text: true, code: true, css: true, source: false, outside: false };
  const key = (p) => `${p.url}|${p.browser}|${p.width}`, old = new Map(a.pages.map((p) => [key(p), p])), probeOf = (list, p) => list.find((o) => o.url === p.url);
  let moves = false;
  for (const p of b.pages) {
    const was = old.get(key(p)), label = `${new URL(p.url).pathname} ${p.browser} ${p.width}px`;
    if (!was || !existsSync(join(before, was.screenshot)) || !existsSync(join(after, p.screenshot))) { kinds.look = false; changes.push(`${label}: not in the earlier audit`); continue; }
    // Parts that move by themselves differ every time. Other engines set text a little higher or lower, so they get more room.
    const room = p.browser === b.pages[0].browser ? 24 : 80, skip = [probeOf(oldProbe, p), probeOf(newProbe, p)].flatMap((o) => o?.moving?.[p.width] ?? []).map(([x, y, w, h]) => [x - room, y - room, w + 2 * room, h + 2 * room]);
    if (skip.length) moves = true;
    const rows = changedParts(decode(readFileSync(join(before, was.screenshot))), decode(readFileSync(join(after, p.screenshot))), skip);
    if (!rows.length) continue;
    kinds.look = false;
    changes.push(`${label}: ${rows.slice(0, 3).map((r) => `${r.top} to ${r.bottom}px`).join(', ')}${rows.length > 3 ? ` and ${rows.length - 3} more places` : ''}`);
  }
  // A width or browser that is missing now was not looked at again.
  const again = new Set(b.pages.map(key)), gone = a.pages.filter((p) => !again.has(key(p)));
  if (gone.length) { kinds.look = false; changes.push(`Not captured this time: ${gone.slice(0, 3).map((p) => `${new URL(p.url).pathname} ${p.browser} ${p.width}px`).join(', ')}${gone.length > 3 ? ` and ${gone.length - 3} more` : ''}`); }
  for (const p of newProbe) {
    const was = oldProbe.find((o) => o.url === p.url);
    for (const k of ['text', 'code', 'css']) if (p.error || !was?.prints || was.prints[k] !== p.prints[k]) { if (kinds[k] !== false && was?.prints) changes.push(`${new URL(p.url).pathname}: the ${{ text: 'text', code: 'scripts or markup', css: 'style sheets' }[k]} changed`); kinds[k] = false; }
  }
  if (!newProbe.length) kinds.text = kinds.code = kinds.css = false;
  // What moves by itself was not compared, so its look is only the same if nothing that draws it changed.
  if (moves && !(kinds.code && kinds.css)) kinds.look = false;
  // A page that was audited then and is missing now takes its problems with it.
  const urls = new Set(b.pages.map((p) => p.url));
  if (a.pages.some((p) => !urls.has(p.url))) { for (const k of Object.keys(kinds)) kinds[k] = false; changes.push('Not the same pages as in the earlier audit.'); }
  return { kinds, changes };
}

export function carry(before, after) {
  const report = read(before, 'report.json');
  if (!report || !existsSync(join(before, 'report.html'))) throw new Error(`${before} holds no finished audit`);
  const { kinds, changes } = compareRuns(before, after), was = read(before, 'unchanged.json'), asked = read(before, 'wording.json') ?? {}, now = wording(), kept = {};
  const round = (was?.round ?? 0) + 1, same = (id) => dependsOn(id).every((k) => kinds[k]);
  let nth = 0;
  for (const t of results(report, measurements(before))) {
    if (t.scripted || !now[t.id] || asked[t.id] !== now[t.id] || !same(t.id)) continue;
    // A fifth comes back each time. A wrong answer must not live forever just because the page stays the same.
    if ((nth++ + round) % 5 === 0) continue;
    const since = was?.results?.[t.id]?.since ?? report.date;
    if (t.status === 'pass' && !t.found) kept[t.id] = { status: 'pass', since };
    if (t.status === 'skipped') kept[t.id] = { status: 'skipped', since, why: t.why };
  }
  const result = { round, from: report.date, folder: before, kinds, changes, results: kept, critique: same('impeccable') && report.checks?.impeccable?.status === 'run' ? report.checks.impeccable : null };
  writeFileSync(join(after, 'unchanged.json'), JSON.stringify(result, null, 1));
  return result;
}

// Findings of the earlier audit: kept, solved or to be checked again. Nothing is dropped in silence.
export function oldFindings(before, after, info, firing) {
  const report = read(before, 'report.json'), old = measurements(before), now = measurements(after), out = { keep: [], solved: [], again: [], dropped: [] };
  const evidence = (m, id) => [m.probe[id]?.status === 'fail' ? m.probe[id].evidence : '', ...m.findings.filter((f) => f.status !== 'solved' && f.rule === id).map((f) => f.evidence)].join('\n');
  const measuredTest = (id) => TESTS.find((t) => t.id === canon(ruleId(id)))?.scripted || old.probe[id]?.status === 'fail';
  const bring = (f) => {
    const move = (s) => { if (!s) return s; const file = typeof s === 'string' ? s : s.file; if (!existsSync(join(before, file))) return null; mkdirSync(join(after, 'earlier'), { recursive: true }); copyFileSync(join(before, file), join(after, 'earlier', basename(file))); const to = `earlier/${basename(file)}`; return typeof s === 'string' ? to : { ...s, file: to }; };
    const shots = (Array.isArray(f.screenshot) ? f.screenshot : [f.screenshot]).map(move).filter(Boolean);
    const { screenshot, ...rest } = f;
    return { ...rest, ...(shots.length ? { screenshot: shots.length > 1 ? shots : shots[0] } : {}) };
  };
  // Gone from the list is not solved. The same check has to have run again, on the same pages.
  const repeated = (id, f) => {
    const on = [f.page ?? []].flat().filter((p) => p !== 'all pages');
    if (on.some((p) => !(now.urls ?? []).some((u) => new URL(u).pathname === p))) return false;
    if (old.probe[id]?.status === 'fail') return ['pass', 'skipped'].includes(now.probe[id]?.status) || (now.probe[id]?.status !== 'fail' && !!now.facts[id]);
    return !now.notRun?.[id] && !now.notRun?.[canon(ruleId(id))];
  };
  for (const f of report.findings.filter((x) => x.status !== 'solved')) {
    const ids = [f.tests ?? []].flat(), scripted = ids.filter(measuredTest), judged = ids.filter((id) => !scripted.includes(id));
    const still = scripted.filter((id) => firing.ids.has(id)), equal = scripted.every((id) => evidence(old, id) === evidence(now, id)), settled = judged.every((id) => dependsOn(id).every((k) => info.kinds[k]));
    if (ids.length && equal && settled) out.keep.push({ finding: bring(f), covers: still });
    else if (scripted.length && !judged.length && !still.length && scripted.every((id) => repeated(id, f))) out.solved.push({ ...bring(f), status: 'solved', solvedBy: `The scripts no longer find it, ${now.pages ? read(after, 'styles.json').capturedAt.slice(0, 10) : 'now'}` });
    else out.again.push({ finding: { ...bring(f), draft: true, also: ['Found in the earlier audit, and something it depends on changed. Check it again.'] }, covers: still });
  }
  for (const d of report.dropped ?? []) { const id = d.test; if (firing.ids.has(id) && evidence(old, id) === evidence(now, id)) out.dropped.push(d); }
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [before, after] = process.argv.slice(2);
  if (!before || !after) { console.error('usage: previous.mjs <earlier-report-dir> <new-report-dir>'); process.exit(2); }
  try {
    const r = carry(before, after);
    console.log(`Compared with the audit of ${r.from}. ${Object.keys(r.results).length} judged results still hold, and a fifth of them comes back as a spot check.${r.changes.length ? `\n${r.changes.join('\n')}` : ' Nothing changed.'}`);
  } catch (e) { console.error(e.message); process.exit(1); }
}
