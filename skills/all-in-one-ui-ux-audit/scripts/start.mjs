// Writes the first report.json from what the scripts measured, so the agent only confirms, judges and fills gaps.
import { existsSync } from 'node:fs';
import { basename, join } from 'node:path';
import { draftLines, groupOf, titleOf } from './answers.mjs';
import { measurements, read } from './measured.mjs';
import { oldFindings } from './previous.mjs';
import { toLines } from './quality.mjs';
import { GROUPS, RULES, TESTS, canon, ruleId } from './tests.mjs';

const cut = (s, n) => { const text = String(s).replace(/\s+/g, ' ').trim(); return text.length > n ? `${text.slice(0, n - 1)}…` : text; };
const isLocal = (url) => /^(localhost|127\.|\[::1\]|10\.|192\.168\.)|\.(test|localhost|local)$/.test(new URL(url).hostname);

export function starter(dir) {
  const data = read(dir, 'styles.json'), measured = measurements(dir), { pressed, quality } = measured ?? {}, earlier = read(dir, 'unchanged.json');
  if (!data || !measured) throw new Error('Run capture.mjs and analyze.mjs on this folder first.');
  const answered = data.pages.filter((p) => !(p.status >= 400)), paths = [...new Set(data.pages.map((p) => new URL(p.url).pathname))];
  const urls = [...new Set(data.pages.map((p) => p.url))], local = isLocal(urls[0]);
  const widths = (name) => [...new Set(data.pages.filter((p) => p.browser === name).map((p) => p.width))];
  const todo = (detail) => ({ status: detail ? 'partial' : 'not run', ...(detail ? { detail } : {}), blocker: 'unfinished', why: 'Not done yet.', how: 'Run it now.' });
  const seen = (name) => (widths(name).length ? `${urls.length} page(s) at ${widths(name).join(', ')}px` : '');
  const notRun = (blocker, why, how) => ({ status: 'not run', blocker, why, how });
  // An engine counts as tested when its pages were captured and its buttons, dialogs and forms were tried.
  const engine = (name) => {
    if (!widths(name).length) return todo();
    const n = (pressed ?? []).filter((r) => r.browser === name).reduce((sum, r) => sum + r.pressed.length, 0);
    if (n && measured.used(name)) return { status: 'run', detail: cut(`${seen(name)}, ${n} buttons, dialogs and forms`, 80) };
    return local ? todo(seen(name)) : { status: 'partial', detail: seen(name), blocker: 'test-site', why: 'Buttons and forms are not tried on a live site.', how: 'Run the audit on a test site.' };
  };

  // One draft per rule, also for each axe rule. Rows of the same rule usually share a cause.
  const drafts = new Map();
  for (const f of measured.findings.filter((f) => f.status !== 'solved')) {
    const rule = f.rule, draft = drafts.get(rule);
    const page = f.page === 'site' ? 'all pages' : new URL(f.page).pathname;
    if (draft) {
      if (!draft.page.includes(page)) draft.page.push(page);
      if (draft.also.length < 20) draft.also.push(cut(`${page}: ${f.evidence}`, 200)); else draft.more = (draft.more ?? 0) + 1;
      continue;
    }
    drafts.set(rule, {
      id: String(drafts.size + 1), draft: true, severity: f.severity, title: cut(titleOf(rule, RULES[rule]?.[1] ?? rule), 60), evidence: cut(f.evidence, 160), fix: cut(f.fix, 120),
      page: [page], width: f.widths, browsers: f.browsers ?? [], tests: [rule],
      link: [{ label: 'Page', url: f.link ?? urls[0] }], ...(f.screenshot ? { screenshot: f.screenshot } : {}), status: 'open', also: [],
    });
  }

  for (const d of drafts.values()) if (d.more) { d.also.push(`and ${d.more} more, see findings.md`); delete d.more; }
  for (const [id, p] of Object.entries(measured.probe)) if (p.status === 'fail') {
    const t = TESTS.find((x) => x.id === id) ?? { name: id === 'buttons' ? 'Every button works' : id };
    // The capture may have reported the same rule already. Then this is one more place, not another finding.
    const same = drafts.get(id);
    if (same) {
      const order = ['Critical', 'High', 'Medium', 'Low'];
      same.also.push(cut(p.evidence, 600));
      if (order.indexOf(p.severity) >= 0 && order.indexOf(p.severity) < order.indexOf(same.severity)) same.severity = p.severity;
      same.page = [...new Set([...same.page, ...(p.pages ?? [])])];
      continue;
    }
    drafts.set(id, {
      id: String(drafts.size + 1), draft: true, severity: p.severity ?? 'Medium', title: cut(titleOf(id, t.name), 60), evidence: cut(p.evidence, 160), fix: cut(p.fix ?? '', 120), page: p.pages ?? paths, ...(p.browsers ? { browsers: p.browsers } : {}), tests: [id],
      link: [{ label: 'Page', url: urls.find((u) => new URL(u).pathname === p.pages?.[0]) ?? urls[0] }], ...(p.screenshot ? { screenshot: p.screenshot } : {}), status: 'open', also: p.evidence.length > 160 ? [cut(p.evidence, 600)] : [],
    });
  }
  // What the earlier audit already confirmed takes the place of the draft about the same thing.
  let carried = [], dropped = [], solvedBefore = 0;
  if (earlier) {
    const firing = { ids: new Set([...drafts.values()].flatMap((d) => d.tests)) }, old = oldFindings(earlier.folder, dir, earlier, firing);
    // Only an old finding that is still exactly the same replaces a new draft. Otherwise the new problem would hide behind the old one.
    for (const { covers } of old.keep) for (const [key, d] of drafts) if (covers.includes(d.tests[0])) drafts.delete(key);
    for (const d of old.dropped) for (const [key, x] of drafts) if (x.tests[0] === d.test) drafts.delete(key);
    carried = [...old.keep, ...old.again].map((x) => x.finding).concat(old.solved);
    dropped = old.dropped; solvedBefore = old.solved.length;
    let next = Math.max(0, ...carried.map((f) => Number(f.id) || 0));
    for (const d of drafts.values()) d.id = String(++next);
  }

  for (const d of drafts.values()) if (d.page.length === paths.length && paths.length > 1) d.page = ['all pages'];

  // Only what is certain is filled in: a test that has nothing to look at on these pages is skipped, with the reason.
  const results = {}, fields = answered.flatMap((p) => p.fields ?? []);
  const skip = (why, ...ids) => { for (const id of ids) results[id] = { status: 'skipped', why }; };
  if (urls.length === 1) skip('Only one page was audited.', 'LAY-05', 'LNK-08');
  // A form can wait behind a button or sit in a frame. Then it is there, only not in the first picture.
  const forms = fields.length || measured.has?.fields || measured.has?.form || measured.frames;
  if (!forms) skip('These pages have no form fields.', ...TESTS.filter((t) => t.id.startsWith('FRM-')).map((t) => t.id));
  else if (fields.length && !fields.some((f) => f.type === 'file') && !measured.has?.upload) skip('There is no file upload.', 'FRM-12');
  const signin = fields.some((f) => f.type === 'password') || measured.signedIn;
  if (!signin) skip('These pages have no sign-in.', 'FLW-08', 'SCN-06', 'SCN-07', 'SCN-09');
  if (!signin && measured.has && !measured.has.data) skip('Nothing here is created, changed or stored for the visitor.', 'FLW-09', 'FLW-11', 'SCN-08');
  if (/^No dark theme/.test(measured.notRun?.['dark-contrast'] ?? '')) skip('The page has no dark theme.', 'CLR-08');
  const reasons = {}, known = new Set(TESTS.map((t) => t.id));
  for (const [rule, why] of Object.entries(measured.notRun ?? {})) if (known.has(rule)) reasons[rule] = why;
  if (reasons['paste-blocked'] && !local) results['paste-blocked'] = notRun('test-site', 'Nothing is typed or pasted on a live site.', 'Run the audit on a test site.');
  if (local && reasons['security-header']) results['security-header'] = notRun('public-site', 'The scanner cannot reach a local site.', 'After launch, run the capture with `--headers`.');

  const report = {
    title: `UI/UX audit: ${local && urls.length === 1 ? basename(new URL(urls[0]).pathname) || new URL(urls[0]).host : new URL(urls[0]).host}`, site: urls[0], date: data.capturedAt.slice(0, 10), build: '',
    ...(paths.length > 1 ? { pages: paths.map((path) => ({ path, type: '', judged: false })) } : {}),
    summary: [], top: [], findings: [...carried, ...drafts.values()],
    checks: {
      chromium: widths('chromium').length ? { status: 'run', detail: seen('chromium') } : todo(), firefox: engine('firefox'), webkit: engine('webkit'),
      impeccable: earlier?.critique ? { ...earlier.critique, detail: cut(`Unchanged since ${earlier.from}`, 80) } : todo(), ...qualityChecks(quality, todo, notRun),
      buttons: measured.ran.buttons ? { status: 'run', detail: cut(pressed.map((r) => `${r.pressed.length} in ${r.browser}`).join(', '), 80) } : todo(),
      'signed-in': measured.signedIn ? { status: 'run', detail: 'Captured with a saved sign-in' } : signin ? todo() : { status: 'not run', blocker: 'not-applicable', why: 'These pages have no sign-in.' },
      phones: notRun('device', 'No phone is connected here.', 'Open the page on an iPhone and an Android phone and tap through it.'),
      safari: notRun('device', 'Safari runs only on Apple devices. WebKit was tested instead.', 'Open the page in Safari on a Mac and repeat the main actions.'),
      'screen-reader': notRun('person', 'Someone has to listen to what it reads out.', 'Read the page from top to bottom with VoiceOver or NVDA.'),
    },
    looked: [], captured: data.capturedAt, results, dropped,
  };
  for (const d of drafts.values()) if (typeof d.screenshot === 'string' && !existsSync(join(dir, d.screenshot))) { const other = data.pages.find((p) => d.page.includes(new URL(p.url).pathname) && existsSync(join(dir, p.screenshot))); if (other) d.screenshot = other.screenshot; else delete d.screenshot; }
  const settled = (id) => results[id] || measured.probe[id] || measured.carried[id] || [...carried, ...drafts.values()].some((f) => [f.tests].flat().map((t) => canon(ruleId(t))).includes(id));
  const facts = { ...measured.facts, ...interactionFacts(measured.tried) };
  const names = (list) => (list.length > 2 ? `${list.slice(0, 2).join(', ')} and ${list.length - 2} more` : list.join(' and '));
  const notes = [
    ...(measured.sheets.length ? [`Open each of these sheets, and list the ones you opened in \`looked\`: ${measured.sheets.join(', ')}.`] : []),
    ...(measured.stale.length ? [`Not used, because they are older than the capture or about other pages: ${measured.stale.join(', ')}. Run those scripts again.`] : []),
    ...(measured.lost.length ? [`Not measured, so test it yourself or run the script again: ${measured.lost.slice(0, 6).join('; ')}.`] : []),
    ...(measured.limits ?? []).filter((l) => /loading sign|frame\(s\)|15,000|answered/.test(l)),
    ...(earlier ? [`Compared with the audit of ${earlier.from}: ${Object.keys(earlier.results).length} judged results still hold and are not listed. ${solvedBefore} old finding(s) are gone.`, ...earlier.changes.slice(0, 20).map((c) => `Changed: ${c}`)] : []),
    ...(measured.left.length ? [`Never pressed, because of their name: ${measured.left.slice(0, 8).join(', ')}. On a test site, press them by hand.`] : []),
    ...[...new Set((measured.tried ?? []).flatMap((r) => (r.forms ?? []).filter((f) => f.note).map((f) => `The form "${f.name || f.form}": ${f.note}`)))],
    ...measured.shared.map((x) => `The ${x.part} is the same on ${x.pages.length} pages (${x.pages.slice(0, 3).join(', ')}${x.pages.length > 3 ? ', …' : ''}). Judge it once, on ${x.pages[0]}, and give a finding about it the page "${x.pages.length === paths.length ? 'all pages' : 'list'}"${x.pages.length === paths.length ? '' : ' of those pages'}.`),
  ];
  const open = TESTS.filter((t) => !settled(t.id) && (!t.scripted || reasons[t.id]));
  report.todo = open.map((t) => t.id);
  return { report, checklist: checklist(open, draftLines(report.findings), reasons, facts, notes, quality ? toLines(quality) : [], existsSync(join(dir, 'look.md'))) };
}

function qualityChecks(q, todo, notRun) {
  if (!q) return { 'code-scan': todo(), 'web-quality': todo(), speed: todo() };
  const rows = q.lighthouse.rows ?? [], low = (k) => Math.min(...rows.map((r) => r.scores[k])), mobile = rows.filter((r) => r.form === 'mobile'), failed = notRun('tool-failed', cut(q.lighthouse.error ?? '', 120), 'Run `quality.mjs` again.');
  return {
    'web-quality': rows.length ? { status: 'run', detail: `Lighthouse: best practices ${low('best-practices')}, SEO ${low('seo')}. axe for accessibility` } : failed,
    speed: !rows.length ? failed : rows.some((r) => r.dev) ? notRun('tool-failed', 'Only a development server was available, which is slower than the real site.', 'Build the project, serve it, and run the audit on that address.')
      : { status: 'run', detail: `Lighthouse speed ${low('performance')} or more, LCP up to ${(Math.max(...mobile.map((r) => r.lcp)) / 1000).toFixed(1)}s on phones` },
    'code-scan': q.detector.source ? { status: 'run', detail: `${q.detector.files} source files read by the design detector` } : q.detector.error ? notRun('tool-failed', cut(q.detector.error, 120), 'Install it: `npx skills add pbakaus/impeccable`.') : { status: 'not run', blocker: 'not-applicable', why: 'The source of these pages was not given. The detector read the page itself.' },
  };
}

// What interact.mjs saw, next to the tests it helps to answer.
function interactionFacts(rows) {
  const facts = {}, pages = (rows ?? []).filter((r) => r.forms || r.popups);
  if (!pages.length) return facts;
  const uniq = (l) => [...new Set(l)], say = (l, none) => (l.length ? cut(uniq(l).slice(0, 6).join('; '), 400) : none);
  const opened = (r) => [...(r.popups?.tested ?? []), ...(r.phone?.tested ?? [])], dialogs = pages.flatMap((r) => opened(r).filter((p) => p.kind === 'dialog')), other = pages.flatMap((r) => [...opened(r).filter((p) => p.kind === 'popup'), ...(r.hover ?? []).map((h) => ({ ...h, kind: 'hover menu' }))]), forms = pages.flatMap((r) => r.forms ?? []), sent = forms.filter((f) => f.seen.sent);
  const told = (list) => list.flatMap((x) => x.problems.map((p) => `"${x.label}": ${p}`));
  facts['STA-09'] = dialogs.length ? `Dialogs opened: ${uniq(dialogs.map((d) => d.label)).join(', ')}. ${say(told(dialogs), 'Focus, Tab, Escape and scroll lock work in each')}.` : 'No button on these pages opens a dialog.';
  facts['STA-10'] = other.length ? `Popups and hover menus: ${uniq(other.map((d) => d.label)).slice(0, 12).join(', ')}. ${say(told(other), 'Each closes with Escape and gives focus back')}.` : 'No popup or hover menu was found.';
  const refused = pages.map((r) => r.refused).find(Boolean);
  if (refused) facts['FLW-14'] = `Cookies that are there after refusing: ${refused.cookies.join(', ') || 'none'}. Other hosts still contacted on the next visit: ${refused.hosts?.join(', ') || 'none'}.`;
  if (!forms.length) return facts;
  const seen = (key) => say(forms.filter((f) => f.seen[key]).map((f) => `"${f.name || f.form}": ${f.seen[key]}`), 'not reached'), problems = (re, none) => say(forms.flatMap((f) => f.problems.filter((p) => re.test(p)).map((p) => `"${f.name || f.form}": ${p}`)), none);
  facts['FRM-07'] = `Submitted empty: ${seen('empty')}. With a wrong address: ${seen('invalid')}.`;
  const phone = pages.flatMap((r) => r.phone?.tested ?? []);
  if (phone.length) facts['RSP-03'] = `Opened on a phone: ${uniq(phone.map((p) => p.label)).join(', ')}. ${say(told(phone), 'No problem found')}.`;
  if (forms.some((f) => f.seen['server error'])) facts['CNT-02'] = `Messages: ${uniq(forms.flatMap((f) => ['empty', 'invalid', 'server error', 'too many requests', 'no connection'].filter((k) => f.seen[k]).map((k) => `${k}: ${f.seen[k]}`))).slice(0, 5).join('; ')}.`;
  if (sent.length) Object.assign(facts, {
    'STA-04': `${problems(/double click|being sent/, 'A double click sends once, and the form shows it is sending')}.`,
    'STA-08': `After sending: ${seen('success')}.`, 'STR-06': `Server error: ${seen('server error')}. Too many requests: ${seen('too many requests')}.`, 'STR-05': `No connection: ${seen('no connection')}.`,
    'STR-09': `${problems(/5,000/, 'A 5,000 character paste keeps the layout')}.`, 'FRM-08': `${problems(/types again/, 'The error goes away when the user types again')}.`, 'A11-10': `${problems(/announced/, 'Form messages are announced')}.`,
  });
  return facts;
}

// These questions are answered from the pictures of the capture, so they can be asked while buttons and forms are still being tested.
export const EARLY = ['first-screen', 'same-look', 'made-for-this', 'reading', 'words', 'trust'];
export function early(dir) {
  const data = read(dir, 'styles.json'), one = new Set(data.pages.map((p) => p.url)).size === 1;
  return [
    '# Look first', '', 'The scripts are still testing buttons, dialogs, forms and speed. Judge these groups now from the sheets, and keep your notes. `checklist.md` comes later. It adds what was measured for these tests and everything else. Write nothing yet, and start no browser of your own.', '',
    ...EARLY.flatMap((k) => [`## ${GROUPS[k][0]} (\`${k}\`)`, '', ...GROUPS[k][1].filter((id) => !(one && ['LAY-05', 'LNK-08'].includes(id))).map((id) => `- **${id}** ${TESTS.find((t) => t.id === id).text}`), '']),
  ].join('\n');
}

// The only list the agent has to read: the tests that still need a result, in full, grouped by area, with what was measured.
function checklist(tests, drafts, reasons, facts, notes, quality, known) {
  // What look.md already asked is only named here, with its measurement.
  const line = (t) => `- **${t.id}** ${known && EARLY.includes(groupOf(t.id)) ? '(see look.md)' : t.text ?? `${t.name}. ${reasons[t.id]}.`}${facts[t.id] ? `\n  Measured: ${facts[t.id]}` : ''}`, alone = tests.filter((t) => !groupOf(t.id));
  return [
    `# ${tests.length} tests to do, and ${drafts.length} drafts to confirm`, '',
    'Everything you need is in this file and on the sheets. Write all answers once, in `answers.json`.', '',
    '"Measured" is what the scripts saw. Often it answers the test, or most of it: use it, and look further only for the rest. **[test-site]** means localhost or a test site only.', '',
    ...(notes.length ? [...notes.map((n) => `- ${n}`), ''] : []),
    ...(drafts.length ? ['## Drafts', '', 'Found by the scripts, and marked with their number on the `drafts-*` sheets. Confirm, merge, change or drop each one.', '', ...drafts, ''] : []),
    ...Object.entries(GROUPS).flatMap(([key, [title, ids]]) => { const own = tests.filter((t) => ids.includes(t.id)); return own.length ? [`## ${title} (\`${key}\`)`, '', ...own.map(line), ''] : []; }),
    ...(alone.length ? ['## Open script checks', '', 'The scripts could not settle these. Answer each under its own name.', '', ...alone.map(line), ''] : []),
    '## Design review', '', 'Ten questions from the critique of the impeccable skill. Each "no" is a finding with `impeccable` in `tests`, unless one above covers it.', '',
    ...['Could only this product use the layout and pictures?', 'Is the most important thing clear within two seconds?', 'Does every press, wait and error get an answer?', 'Is there a way back, an undo or a close everywhere?', 'Do the same things look, behave and read the same?', 'Are mistakes prevented, or explained before they happen?',
      'Is everything needed for a choice in view, with nothing to remember from an earlier step?', 'Are there four options or fewer at each choice, or are they grouped?', 'Does each element earn its place?', 'Is there proof or reassurance where the visitor decides?'].map((q, i) => `${i + 1}. ${q}`), '',
    ...(quality.length ? ['## Lighthouse and design detector', '', 'Turn what matters to a visitor into a finding, with `web-quality`, `speed`, `impeccable` or `code-scan` in `tests`. A look the brand chose is not a finding.', '', ...quality.map((l) => `* ${l}`), ''] : []),
  ].join('\n');
}
