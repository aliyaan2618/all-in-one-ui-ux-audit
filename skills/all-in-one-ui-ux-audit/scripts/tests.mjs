// The full list of tests: the script rules below, and every "- **ABC-01** ..." line in the reference files.
import { readFileSync, readdirSync } from 'node:fs';

// rule: [area, what it tests]
export const RULES = {
  'overflow-x': ['Responsive', 'No sideways scroll at any width'],
  'clipped-text': ['Responsive', 'No text cut off by its box'],
  'vertical-text': ['Responsive', 'No text squeezed to one letter per line'],
  'target-size': ['Responsive', 'Touch targets are at least 24px, ideally 44px'],
  'target-comfort': ['Responsive', 'Touch targets are at least 44px'],
  'no-viewport-meta': ['Responsive', 'Viewport meta tag is set'],
  'distorted-image': ['Responsive', 'Images are not stretched'],
  'dark-contrast': ['Color', 'Contrast holds in dark mode'],
  'near-duplicate-colors': ['Color', 'No near-identical shades'],
  'palette-size': ['Color', 'No more than 15 colors, no near-identical shades'],
  'off-primary-button': ['Color', 'Primary buttons use the brand color'],
  'tiny-text': ['Typography', 'Text is at least 12px, body text 16px on phones'],
  'small-body-text': ['Typography', 'Body text is 16px on phones'],
  'too-many-fonts': ['Typography', 'No more than 3 font families, plus one for code'],
  'off-brand-font': ['Typography', 'Only brand fonts are used'],
  'type-scale': ['Typography', 'Font sizes follow one scale, 10 at most'],
  'h1-count': ['Typography', 'Exactly one h1'],
  'off-scale-spacing': ['Layout and spacing', 'Spacing follows the 4px scale'],
  'radius-variety': ['Layout and spacing', 'No more than 5 corner radii'],
  'shadow-variety': ['Layout and spacing', 'No more than 4 shadow styles, one light direction'],
  'button-variants': ['Components', 'A few button styles, the same everywhere'],
  'broken-image': ['States and feedback', 'All images load'],
  'no-hover-style': ['States and feedback', 'Buttons react to hover, clearly enough to notice'],
  'no-focus-style': ['States and feedback', 'Focus is visible on every control'],
  'console-error': ['States and feedback', 'No console errors'],
  'console-warning': ['States and feedback', 'No console warnings'],
  'failed-request': ['States and feedback', 'No failed requests'],
  'soft-404': ['States and feedback', 'Missing pages return status 404'],
  'bare-404': ['States and feedback', 'The 404 page has links'],
  'paste-blocked': ['Forms', 'Paste and password managers work'],
  'field-without-label': ['Forms', 'Every field has a visible label, not only a hint inside'],
  'wrong-input-type': ['Forms', 'Email fields use type=email'],
  'no-autocomplete': ['Forms', 'Personal fields set autocomplete'],
  'placeholder-text': ['Content', 'No placeholder text left in'],
  'no-title': ['Content', 'Every page has its own title'],
  'broken-link': ['Links', 'Internal links work'],
  'broken-external-link': ['Links', 'External links work'],
  'broken-anchor': ['Links', 'Anchor links have a target'],
  'blank-without-rel': ['Links', 'New-tab links set rel=noopener'],
  'vague-link-text': ['Links', 'Link text makes sense on its own'],
  'axe': ['Accessibility', 'axe: WCAG 2.2 A and AA rules, names, labels and alt text'],
  'zoom-blocked': ['Accessibility', 'Zoom is allowed'],
  'no-lang': ['Accessibility', 'Page language is set'],
  'duplicate-id': ['Accessibility', 'Ids are unique'],
  'heading-skip': ['Accessibility', 'One h1, and heading levels in order'],
  'keyboard-trap': ['Accessibility', 'Tab never gets stuck'],
  'motion-not-reduced': ['Accessibility', 'Reduced motion stops animation that is not essential'],
  'text-zoom-overflow': ['Accessibility', '200% text adds no sideways scroll'],
  'noindex': ['SEO and markup', 'Page can be indexed'],
  'no-meta-description': ['SEO and markup', 'Every page has its own description'],
  'duplicate-title': ['SEO and markup', 'Titles are unique'],
  'duplicate-description': ['SEO and markup', 'Descriptions are unique'],
  'no-canonical': ['SEO and markup', 'One canonical link, to this page'],
  'canonical-conflict': ['SEO and markup', 'Only one canonical link'],
  'canonical-mismatch': ['SEO and markup', 'Canonical points to this page'],
  'no-social-tags': ['SEO and markup', 'Social preview tags are set'],
  'invalid-json-ld': ['SEO and markup', 'Structured data is valid JSON'],
  'no-favicon': ['SEO and markup', 'Favicon is set'],
  'no-robots-txt': ['SEO and markup', 'robots.txt exists'],
  'robots-blocks-all': ['SEO and markup', 'robots.txt exists and allows crawling'],
  'no-sitemap': ['SEO and markup', 'Sitemap exists'],
  'html-invalid': ['SEO and markup', 'HTML is valid'],
  'lcp-slow': ['Speed, privacy and security', 'Largest content loads within 2.5s'],
  'cls-high': ['Speed, privacy and security', 'Nothing jumps while loading'],
  'cookies-before-consent': ['Speed, privacy and security', 'No cookies before a choice'],
  'third-party-before-consent': ['Speed, privacy and security', 'No third parties before a choice'],
  'security-header': ['Speed, privacy and security', 'Security headers are set'],
};

// Tests that checked the same thing were merged: the first is now part of the second. Old reports may still use the first.
export const MERGED = {
  'RSP-01': 'overflow-x', 'RSP-12': 'RSP-11', 'RSP-20': 'webkit', 'text-zoom-overflow': 'RSP-15',
  'off-primary-button': 'CLR-01', 'CLR-04': 'palette-size', 'near-duplicate-colors': 'palette-size', 'dark-contrast': 'CLR-08',
  'STA-15': 'CLR-08', 'LNK-06': 'CLR-06', 'TYP-01': 'too-many-fonts', 'off-brand-font': 'too-many-fonts',
  'TYP-03': 'TYP-02', 'TYP-04': 'type-scale', 'TYP-08': 'RSP-02', 'small-body-text': 'tiny-text',
  'target-comfort': 'target-size', 'LAY-01': 'off-scale-spacing', 'LAY-08': 'shadow-variety', 'CLR-09': 'LAY-05',
  'TYP-05': 'LAY-05', 'CMP-04': 'LAY-05', 'CMP-01': 'button-variants', 'CLR-03': 'CMP-09',
  'POL-10': 'CMP-09', 'CMP-08': 'STA-01', 'POL-08': 'no-hover-style', 'CMP-10': 'CNT-06',
  'AIT-06': 'CMP-06', 'AIT-09': 'POL-09', 'CNV-03': 'POL-02', 'STA-03': 'cls-high',
  'FRM-10': 'STA-04', 'STR-02': 'STA-04', 'CNT-05': 'STA-05', 'soft-404': 'STA-07',
  'bare-404': 'STA-07', 'FRM-06': 'STA-08', 'CNT-03': 'STA-08', 'A11-04': 'STA-10',
  'STA-11': 'STR-06', 'STA-12': 'motion-not-reduced', 'console-warning': 'STA-13', 'broken-anchor': 'FLW-05',
  'CNT-04': 'FLW-10', 'CNV-06': 'FLW-12', 'CNV-01': 'FLW-01', 'SCN-02': 'FLW-17',
  'FLW-13': 'impeccable', 'SCN-04': 'A11-01', 'STR-01': 'buttons', 'STR-10': 'FRM-09',
  'STR-11': 'FRM-12', 'FRM-01': 'field-without-label', 'FRM-04': 'paste-blocked', 'wrong-input-type': 'FRM-03',
  'no-autocomplete': 'FRM-03', 'placeholder-text': 'CNT-10', 'LNK-02': 'broken-external-link', 'LNK-05': 'vague-link-text',
  'A11-11': 'screen-reader', 'SRC-01': 'axe', 'SRC-02': 'axe', 'SRC-04': 'no-focus-style',
  'SRC-05': 'axe', 'h1-count': 'heading-skip', 'duplicate-title': 'no-title', 'duplicate-description': 'no-meta-description',
  'canonical-conflict': 'no-canonical', 'canonical-mismatch': 'no-canonical', 'no-robots-txt': 'robots-blocks-all',
};
// Taken out: matters of taste, or things that hardly ever fail. Reports made before still name them.
export const REMOVED = new Set(['AIT-02', 'AIT-03', 'AIT-05', 'AIT-07', 'AIT-10', 'AIT-12', 'AIT-14', 'POL-03', 'POL-07', 'POL-11', 'LAY-03', 'LAY-07', 'LAY-09', 'CLR-02', 'CLR-05', 'CMP-07', 'CNT-07', 'CNT-12', 'CNV-04', 'CNV-05', 'RSP-21', 'STA-06', 'STR-03', 'FRM-13', 'LNK-09', 'SCN-01']);
export const canon = (id) => MERGED[id] ?? id;

const AREAS = {
  RSP: 'Responsive', CLR: 'Color', TYP: 'Typography', LAY: 'Layout and spacing', CMP: 'Components', POL: 'Visual polish', AIT: 'AI tells',
  STA: 'States and feedback', FLW: 'User flows', SCN: 'Scenarios', STR: 'Stress', FRM: 'Forms', CNT: 'Content', LNK: 'Links', CNV: 'Conversion',
  A11: 'Accessibility', SRC: 'Accessibility', REG: 'Visual regression',
};
const ORDER = [...new Set([...Object.values(AREAS).slice(0, -1), ...Object.values(RULES).map(([area]) => area), 'Visual regression'])];

// A guideline for writing the report, not something a page can pass or fail.
const NOT_A_TEST = new Set(['POL-12']);
// Visual regression compares two versions (compare.mjs). A single audit has nothing to compare.
const isTest = (id) => !NOT_A_TEST.has(id) && !id.startsWith('REG') && !MERGED[id];

const folder = new URL('../references/', import.meta.url);
const judged = readdirSync(folder).filter((f) => f.endsWith('.md')).flatMap((f) => [...readFileSync(new URL(f, folder), 'utf8').replace(/\r/g, '').matchAll(/^- \*\*([A-Z0-9]{3}-\d\d)\*\* (.+)$/gm)])
  .filter(([, id]) => isTest(id))
  .map(([, id, text]) => ({ id, text, area: AREAS[id.slice(0, 3)], name: text.replace(/\s*\*\*\[test-site\]\*\*/, '').match(/^.+?[.;](?=\s|$)|^.+$/)[0].replace(/[.;]$/, '') }));

export const TESTS = [...Object.entries(RULES).filter(([id]) => isTest(id)).map(([id, [area, name]]) => ({ id, area, name, scripted: true })), ...judged]
  .sort((a, b) => ORDER.indexOf(a.area) - ORDER.indexOf(b.area) || !!b.scripted - !!a.scripted || a.id.localeCompare(b.id));

export const ruleId = (rule) => (rule.startsWith('axe-') ? 'axe' : rule);
// Every id a test answers to: its own and the ones merged into it.
export const idsOf = (id) => [id, ...Object.keys(MERGED).filter((k) => MERGED[k] === id)];

// What a page must have before a test makes sense. probe.mjs looks for it, so nobody has to take the agent's word for it.
export const NEEDS = {
  'RSP-07': [['dialogs'], 'No button opens a dialog, sheet or drawer.'],
  'RSP-13': [['panels'], 'There are no side panels.'],
  'STA-05': [['search', 'filter'], 'There is no search or filter that could come up empty.'],
  'STA-09': [['dialogs'], 'No button opens a dialog.'],
  'FLW-06': [['search', 'filter'], 'There is no search, filter or sorting.'],
  'FLW-07': [['pages'], 'There are no further pages to load.'],
  'FLW-10': [['destroy'], 'Nothing can be deleted or cleared.'],
  'FLW-16': [['search', 'filter', 'pages'], 'There is no filter, tab or page to keep in the address.'],
  'FLW-17': [['fields'], 'There is nothing to type in that could get lost.'],
  'SCN-05': [['search', 'data', 'list', 'pages'], 'The page shows no list of data.'],
  'STR-05': [['data', 'form'], 'The page loads no data and sends none.'],
  'STR-06': [['data', 'form'], 'The page loads no data and sends none.'],
  // Worth asking only on some sites.
  'RSP-19': [['rtl'], 'The site has no right-to-left language.'],
  'A11-09': [['signin', 'price', 'erase'], 'There is no payment, sign-in or deletion here.'],
  'SCN-03': [['signin', 'data'], 'There is no account and no saved data.'],
  'STR-07': [['signin', 'data'], 'There is no account and no saved data.'],
  'FLW-12': [['steps'], 'Nothing here takes several steps.'],
  'FRM-14': [['longForm'], 'No form has more than one field.'],
  'STR-09': [['fields', 'list', 'data'], 'There is no field or list to overfill.'],
  'CNT-02': [['data', 'form', 'search'], 'Nothing here can answer with an error.'],
  'CNT-09': [['fields'], 'There are no fields.'],
  'CNV-07': [['price'], 'There are no prices.'],
  'LNK-04': [['contact', 'download'], 'There is no email address, phone number or download.'],
  'A11-12': [['media', 'pictures'], 'There is no video, audio or photo.'],
  'FRM-11': [['steps'], 'No form has several steps.'],
};
// Everything else on a page can be looked at. Only these areas can have nothing to test for a reason a script cannot see.
export const mayBeSkipped = (id) => !!NEEDS[id] || /^(FRM|SCN|STR|FLW|STA|CNV|LNK|REG)-/.test(id) || ['LAY-05', 'CLR-08', 'TYP-10', 'CMP-02', 'CMP-03', 'CMP-05', 'CMP-09', 'SRC-03', 'RSP-06', 'A11-09'].includes(id);

// What kind of issue a failed test is, for the filter of the report. A problem can be of more than one kind.
export const KINDS = { design: 'Design (UI)', usability: 'Usability (UX)', accessibility: 'Accessibility', responsive: 'Responsive', content: 'Content', bug: 'Bugs', speed: 'Speed', seo: 'SEO and code', privacy: 'Privacy and security' };
const KIND_OF_AREA = {
  Responsive: 'responsive', Color: 'design', Typography: 'design', 'Layout and spacing': 'design', Components: 'design', 'Visual polish': 'design', 'AI tells': 'design', 'States and feedback': 'usability', 'User flows': 'usability', Scenarios: 'usability', Stress: 'bug',
  Forms: 'usability', Content: 'content', Links: 'usability', Conversion: 'usability', Accessibility: 'accessibility', 'SEO and markup': 'seo', 'Speed, privacy and security': 'privacy', 'Visual regression': 'design',
};
const KIND_OF = {
  'broken-image': 'bug', 'console-error': 'bug', 'console-warning': 'bug', 'failed-request': 'bug', 'broken-link': 'bug', 'broken-external-link': 'bug', buttons: 'bug', 'broken-anchor': 'bug', 'FLW-05': 'bug', 'soft-404': 'bug', 'bare-404': 'usability', 'lcp-slow': 'speed', 'cls-high': 'speed', speed: 'speed', 'STR-04': 'speed', 'STA-14': 'speed', 'RSP-22': 'speed',
  'no-focus-style': 'accessibility', 'STA-09': 'accessibility', 'STA-10': 'accessibility usability', 'CLR-06': 'accessibility', 'CLR-07': 'accessibility', 'dark-contrast': 'accessibility', 'field-without-label': 'accessibility', 'RSP-15': 'accessibility responsive', 'text-zoom-overflow': 'accessibility', 'RSP-17': 'accessibility', 'target-size': 'accessibility responsive', 'zoom-blocked': 'accessibility responsive', 'motion-not-reduced': 'accessibility',
  'web-quality': 'seo', 'STA-13': 'privacy', 'LNK-03': 'privacy', 'blank-without-rel': 'seo', 'FLW-14': 'privacy usability', 'no-title': 'seo', 'CMP-09': 'seo', 'code-scan': 'seo', impeccable: 'design', firefox: 'bug', webkit: 'bug', chromium: 'bug',
};
export function kindsOf(tests) {
  const one = (t) => KIND_OF[t] ?? (ruleId(t) === 'axe' ? 'accessibility' : KIND_OF[canon(t)] ?? KIND_OF_AREA[RULES[t]?.[0] ?? TESTS.find((x) => x.id === canon(t))?.area]), found = new Set(tests.flatMap((t) => one(t)?.split(' ') ?? []));
  return Object.keys(KINDS).filter((k) => found.has(k));
}

// Tests that one look or one try answers together. Each judged test is in exactly one group, twelve at most.
export const GROUPS = {
  'first-screen': ['First screen and main button', 'POL-01 POL-02 POL-04 POL-05 LAY-10 RSP-09'.split(' ')],
  'same-look': ['The same parts look the same', 'CLR-01 CMP-02 CMP-03 CMP-05 CMP-06 CMP-09 LAY-02 LAY-04 LAY-05 LAY-06'.split(' ')],
  'made-for-this': ['Look and content fit this product', 'AIT-01 AIT-04 AIT-08 AIT-11 AIT-13 POL-06 POL-09 STA-14'.split(' ')],
  'reading': ['Colors and text', 'CLR-06 CLR-07 CLR-08 TYP-02 TYP-06 TYP-07 TYP-09 TYP-10 RSP-17'.split(' ')],
  'widths': ['Phone to wide screen', 'RSP-02 RSP-03 RSP-04 RSP-05 RSP-06 RSP-08 RSP-10 RSP-11 RSP-13 RSP-14 RSP-22'.split(' ')],
  'stretch': ['Large text, print and other languages', 'RSP-15 RSP-16 RSP-18 RSP-19 A11-03'.split(' ')],
  'windows': ['Dialogs, menus and states', 'RSP-07 STA-01 STA-09 STA-10 A11-02'.split(' ')],
  'keyboard': ['Keyboard, screen reader and movement', 'A11-01 A11-05 A11-06 A11-07 A11-08 A11-10 A11-12 SRC-03'.split(' ')],
  'form': ['Forms, before, during and after typing', 'FRM-02 FRM-03 FRM-05 FRM-07 FRM-08 FRM-09 FRM-11 FRM-12 FRM-14 CNV-02 CNT-09 STA-08'.split(' ')],
  'trouble': ['Waiting, errors and lost connection', 'CNT-02 STA-02 STA-04 STA-07 STA-13 STR-04 STR-05 STR-06 STR-08 STR-09'.split(' ')],
  'choices': ['Search, filters, Back and reload', 'FLW-03 FLW-04 FLW-05 FLW-06 FLW-07 FLW-16 FLW-17 STA-05'.split(' ')],
  'task': ['Getting the main task done', 'FLW-01 FLW-02 FLW-10 FLW-12 FLW-14 FLW-15 A11-09'.split(' ')],
  'words': ['Wording', 'CNT-01 CNT-06 CNT-08 CNT-10 CNT-11 CNT-13'.split(' ')],
  'links': ['Links', 'LNK-01 LNK-03 LNK-04 LNK-07 LNK-08'.split(' ')],
  'trust': ['Prices and trust', 'CNV-07 CNV-08 CNV-09'.split(' ')],
  'accounts': ['Accounts and data', 'FLW-08 FLW-09 FLW-11 SCN-03 SCN-05 SCN-06 SCN-07 SCN-08 SCN-09 STR-07'.split(' ')],
};
