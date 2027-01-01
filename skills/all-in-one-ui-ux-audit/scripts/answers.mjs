// The agent writes one short answers.json. This puts it together with the drafts of the scripts into the full report.json.
import { GROUPS, TESTS, canon, ruleId } from './tests.mjs';

// Plain titles for what a script found, so that a confirmed draft needs no rewriting.
const TITLES = {
  'overflow-x': 'Page scrolls or is cut off sideways', 'clipped-text': 'Text is cut off by its box', 'vertical-text': 'Text is squeezed to one letter a line', 'target-size': 'Touch targets are too small', 'target-comfort': 'Touch targets are under 44px', 'no-viewport-meta': 'Phones get the desktop page', 'distorted-image': 'Images are stretched',
  'dark-contrast': 'Text is too pale in dark mode', 'near-duplicate-colors': 'Many shades are almost the same', 'palette-size': 'Too many different colors', 'off-primary-button': 'Buttons use other colors than the brand', 'tiny-text': 'Text is smaller than 12px', 'small-body-text': 'Reading text is small on phones', 'too-many-fonts': 'Too many font families', 'off-brand-font': 'Text uses a font outside the brand',
  'type-scale': 'Too many text sizes', 'h1-count': 'Page does not have exactly one main heading', 'off-scale-spacing': 'Spacing follows no scale', 'radius-variety': 'Too many corner radii', 'shadow-variety': 'Too many shadow styles', 'button-variants': 'Too many button styles', 'broken-image': 'Images do not load', 'no-hover-style': 'Buttons do not react to the mouse', 'no-focus-style': 'Keyboard focus cannot be seen',
  'console-error': 'Scripts report errors', 'console-warning': 'Scripts report warnings', 'failed-request': 'Files or data do not load', 'soft-404': 'Missing pages do not say so', 'bare-404': 'The 404 page leads nowhere', 'paste-blocked': 'Fields block pasting', 'field-without-label': 'Fields have no visible label', 'wrong-input-type': 'Email fields have the wrong type', 'no-autocomplete': 'Browsers cannot fill in the fields',
  'placeholder-text': 'Filler text is still on the page', 'no-title': 'Page has no title', 'broken-link': 'Links lead to missing pages', 'broken-external-link': 'Links to other sites are broken', 'broken-anchor': 'Links lead nowhere', 'blank-without-rel': 'New-tab links lack rel="noopener"', 'vague-link-text': 'Link text does not say where it goes', axe: 'Opened windows fail accessibility rules',
  'zoom-blocked': 'Zooming is blocked', 'no-lang': 'Page language is not set', 'duplicate-id': 'The same id is used twice', 'heading-skip': 'Heading levels are skipped', 'keyboard-trap': 'Keyboard gets stuck', 'motion-not-reduced': 'Motion goes on when people ask for less', 'text-zoom-overflow': 'Large text makes the page scroll sideways',
  noindex: 'Search engines are told to ignore the page', 'no-meta-description': 'Page has no description', 'duplicate-title': 'Pages share a title', 'duplicate-description': 'Pages share a description', 'no-canonical': 'Page names no main address', 'canonical-conflict': 'Page names several main addresses', 'canonical-mismatch': 'Main address points to another page', 'no-social-tags': 'Shared links have no preview',
  'invalid-json-ld': 'Structured data is broken', 'no-favicon': 'Page has no tab icon', 'no-robots-txt': 'robots.txt is missing', 'robots-blocks-all': 'robots.txt shuts search engines out', 'no-sitemap': 'Sitemap is missing', 'html-invalid': 'HTML has small faults', 'lcp-slow': 'Main content appears late', 'cls-high': 'Page jumps while loading', 'cookies-before-consent': 'Cookies are set before the choice', 'third-party-before-consent': 'Other sites are contacted before the choice', 'security-header': 'Security headers are missing',
  'axe-color-contrast': 'Text is too pale', 'axe-button-name': 'Buttons have no name for screen readers', 'axe-link-name': 'Links have no name for screen readers', 'axe-image-alt': 'Images have no description', 'axe-label': 'Fields have no label', 'axe-link-in-text-block': 'Links in text look like text',
  buttons: 'Buttons do nothing when pressed', 'RSP-02': 'Texts or bars lie on each other', 'RSP-05': 'Images stick out of their boxes', 'RSP-06': 'Table is cut off on phones', 'RSP-08': 'Bars cover too much of the screen', 'RSP-11': 'Layout breaks at some widths', 'RSP-14': 'Page scrolls sideways in landscape', 'RSP-15': 'Larger text runs into itself', 'RSP-16': 'Printed page repeats bars or loses text', 'RSP-18': 'Long words break the layout', 'RSP-19': 'Right-to-left layout breaks', 'RSP-22': 'Long lists or images without a size',
  'CLR-07': 'Hints inside fields are too pale', 'TYP-06': 'Font weights are mixed', 'TYP-07': 'Lines are too long or too tight', 'TYP-09': 'Capitals are hard to read', 'TYP-10': 'Numbers in tables do not line up', 'LAY-06': 'One item is left alone on its row', 'CMP-02': 'Fields have different styles', 'POL-06': 'Images are blurry on sharp screens', 'AIT-11': 'Text uses empty sales words',
  'CNT-01': 'Buttons do not name their action', 'CNT-10': 'Links show a bare address', 'CNT-11': 'Legal text is too small', 'CNT-13': 'Quotes, dots or units are typed wrong', 'CNT-02': 'Error messages do not help', 'LNK-03': 'Links use http instead of https', 'LNK-04': 'Email addresses are not links', 'LNK-07': 'Links to other sites open in two ways', 'FRM-03': 'Fields are set up wrong for phones', 'FRM-07': 'Empty or wrong input is not explained', 'FRM-08': 'Errors stay while the user types',
  'STA-04': 'Sending twice or without a sign is possible', 'STA-08': 'Sending ends without a clear answer', 'STA-09': 'Dialogs do not behave like dialogs', 'STA-10': 'Menus do not close or say they are open', 'STA-13': 'Server names its software', 'STA-14': 'Animations are built the slow way', 'STR-05': 'A lost connection is not explained', 'STR-06': 'Server errors are not shown', 'STR-08': 'Page fails without its stored data', 'STR-09': 'Very long input breaks the layout',
  'FLW-03': 'Back forgets the choices made', 'FLW-05': 'Links within the page miss their target', 'FLW-16': 'Reload forgets the choices made', 'A11-01': 'Keyboard users get lost', 'A11-02': 'Focused controls are hidden', 'A11-03': 'Wider text spacing breaks the layout', 'A11-05': 'Movement cannot be paused', 'A11-07': 'Spoken names differ from the labels', 'A11-10': 'Messages are not read out', 'SRC-03': 'Tab order or controls are built wrong',
};
export const titleOf = (rule, name) => TITLES[rule] ?? (rule.startsWith('axe-') ? `Accessibility rule fails: ${rule.slice(4).replace(/-/g, ' ')}` : name);

const list = (v) => (v === undefined || v === null || v === '' ? [] : Array.isArray(v) ? v : [v]);
// "1-4, 7" becomes 1, 2, 3, 4, 7. There is no "all": each number is a yes to one problem that was looked at.
export const numbers = (v) => list(v).flatMap((x) => String(x).split(',')).map((x) => x.trim()).filter(Boolean).flatMap((x) => { const m = x.match(/^(\d+)\s*-\s*(\d+)$/); return m ? Array.from({ length: Math.max(0, m[2] - m[1] + 1) }, (_, i) => String(Number(m[1]) + i)) : [x]; });

// The place on the page under a box that was marked on a screenshot: the smallest one that holds its middle, or the next one above.
export function placeOf(finding, places) {
  const shot = list(finding.screenshot)[0], file = shot?.file ?? shot, box = Array.isArray(shot?.box?.[0]) ? shot.box[0] : shot?.box, page = places.find((p) => p.screenshot === file);
  if (!page || !box) return null;
  const x = box[0] + box[2] / 2, y = box[1] + box[3] / 2, holds = page.list.filter(([l, t, w, h]) => x >= l && x <= l + w && y >= t && y <= t + h).sort((a, b) => a[2] * a[3] - b[2] * b[3])[0];
  const above = page.list.filter((p) => p[1] <= y).sort((a, b) => b[1] - a[1] || Math.abs(a[0] - x) - Math.abs(b[0] - x))[0], hit = holds ?? above;
  return hit ? page.url.split('#')[0] + hit[4] : null;
}

export function apply(drafts, answers, places = []) {
  const report = structuredClone(drafts), errors = [], RANK = ['Critical', 'High', 'Medium', 'Low'], by = new Map(report.findings.map((f) => [String(f.id), f])), gone = new Set();
  const get = (id, what) => { const f = by.get(String(id)); if (!f) errors.push(`${what}: there is no draft ${id}`); return f; };
  for (const key of Object.keys(answers)) if (!['confirm', 'merge', 'change', 'drop', 'findings', 'answers', 'top', 'summary', 'looked', 'checks', 'pages', 'build', 'site', 'title'].includes(key)) errors.push(`answers.json: unknown key "${key}"`);
  for (const d of list(answers.drop)) for (const id of numbers(d.id)) {
    const f = get(id, 'drop');
    if (!f) continue;
    for (const test of list(f.tests)) report.dropped.push({ test, why: d.why });
    gone.add(f);
  }
  for (const group of list(answers.merge)) {
    const all = numbers(group).map((id) => get(id, 'merge')).filter(Boolean), [first, ...rest] = all;
    if (!first) continue;
    for (const f of rest) {
      first.tests = [...new Set([...list(first.tests), ...list(f.tests)])];
      first.page = [...new Set([...list(first.page), ...list(f.page)])];
      if (RANK.indexOf(f.severity) < RANK.indexOf(first.severity)) first.severity = f.severity;
      if (!first.screenshot && f.screenshot) first.screenshot = f.screenshot;
      gone.add(f);
    }
    for (const k of ['draft', 'also']) delete first[k];
  }
  for (const id of numbers(answers.confirm)) { const f = get(id, 'confirm'); if (f) for (const k of ['draft', 'also']) delete f[k]; }
  for (const [id, more] of Object.entries(answers.change ?? {})) { const f = get(id, 'change'); if (f) { Object.assign(f, more); for (const k of ['draft', 'also']) delete f[k]; } }
  report.findings = report.findings.filter((f) => !gone.has(f));
  let next = Math.max(0, ...drafts.findings.map((f) => Number(f.id) || 0));
  const paths = list(report.pages).length > 1 ? null : [new URL(report.site).pathname];
  for (const f of list(answers.findings)) report.findings.push({ status: 'open', link: [{ label: 'Page', url: (f.at ? `${report.site.split('#')[0]}#:~:text=${encodeURIComponent(f.at).replace(/-/g, '%2D')}` : null) ?? placeOf(f, places) ?? report.site }], ...(paths ? { page: paths } : {}), ...f, id: String(f.id ?? ++next) });
  // One answer for a group counts for each of its tests that is still open, and never for one that failed or has its own answer.
  const own = new Set(Object.keys(answers.answers ?? {}).flatMap((k) => k.split(',').map((x) => x.trim()))), failed = new Set(report.findings.flatMap((f) => list(f.tests).map((t) => canon(ruleId(t)))));
  for (const [key, answer] of Object.entries(answers.answers ?? {})) {
    if (!GROUPS[key]) { report.results[key] = answer; continue; }
    if (typeof answer !== 'string') { errors.push(`answers ${key}: a group takes one sentence. Name the tests to skip one by one`); continue; }
    const open = GROUPS[key][1].filter((id) => list(report.todo).includes(id) && !own.has(id) && !failed.has(id));
    if (open.length) report.results[open.join(', ')] = { group: key, note: answer };
  }
  for (const k of ['top', 'summary', 'looked', 'pages', 'build', 'site', 'title']) if (answers[k] !== undefined) report[k] = answers[k];
  Object.assign(report.checks, answers.checks ?? {});
  delete report.todo;
  return { report, errors };
}

// The drafts as one line each, next to the questions, so that nobody has to open the long file.
export const draftLines = (findings) => findings.filter((f) => f.draft).map((f) => `${f.id}. ${f.severity} | ${f.title} | ${list(f.tests).join(', ')} | ${f.evidence}${f.also?.length ? ` (and: ${f.also.map((a) => a.replace(/^\/\S*: /, '')).join(' / ').slice(0, 160)})` : ''}`);
export const groupOf = (id) => Object.keys(GROUPS).find((k) => GROUPS[k][1].includes(id));
export const ungrouped = () => TESTS.filter((t) => !t.scripted && !groupOf(t.id)).map((t) => t.id);
