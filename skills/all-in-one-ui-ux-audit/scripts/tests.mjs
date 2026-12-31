// The full list of tests: the script rules below, and every "- **ABC-01** ..." line in the reference files.
import { readFileSync, readdirSync } from 'node:fs';

// rule: [area, what it tests]
export const RULES = {
  'overflow-x': ['Responsive', 'No sideways scroll'],
  'clipped-text': ['Responsive', 'No text cut off by its box'],
  'vertical-text': ['Responsive', 'No text squeezed to one letter per line'],
  'target-size': ['Responsive', 'Touch targets are at least 24px'],
  'target-comfort': ['Responsive', 'Touch targets are at least 44px'],
  'no-viewport-meta': ['Responsive', 'Viewport meta tag is set'],
  'distorted-image': ['Responsive', 'Images are not stretched'],
  'dark-contrast': ['Color', 'Contrast holds in dark mode'],
  'near-duplicate-colors': ['Color', 'No near-identical shades'],
  'palette-size': ['Color', 'No more than 15 colors'],
  'off-primary-button': ['Color', 'Primary buttons use the brand color'],
  'tiny-text': ['Typography', 'No text under 12px'],
  'small-body-text': ['Typography', 'Body text is 16px on phones'],
  'too-many-fonts': ['Typography', 'No more than 3 font families'],
  'off-brand-font': ['Typography', 'Only brand fonts are used'],
  'type-scale': ['Typography', 'No more than 10 font sizes'],
  'h1-count': ['Typography', 'Exactly one h1'],
  'off-scale-spacing': ['Layout and spacing', 'Spacing follows the 4px scale'],
  'radius-variety': ['Layout and spacing', 'No more than 5 corner radii'],
  'shadow-variety': ['Layout and spacing', 'No more than 4 shadow styles'],
  'button-variants': ['Components', 'No more than 4 button shapes'],
  'broken-image': ['States and feedback', 'All images load'],
  'no-hover-style': ['States and feedback', 'Buttons react to hover'],
  'no-focus-style': ['States and feedback', 'Focus is visible on every control'],
  'console-error': ['States and feedback', 'No console errors'],
  'console-warning': ['States and feedback', 'No console warnings'],
  'failed-request': ['States and feedback', 'No failed requests'],
  'soft-404': ['States and feedback', 'Missing pages return status 404'],
  'bare-404': ['States and feedback', 'The 404 page has links'],
  'paste-blocked': ['Forms', 'Paste works in every field'],
  'field-without-label': ['Forms', 'Every field has a label'],
  'wrong-input-type': ['Forms', 'Email fields use type=email'],
  'no-autocomplete': ['Forms', 'Personal fields set autocomplete'],
  'placeholder-text': ['Content', 'No placeholder text left in'],
  'no-title': ['Content', 'The page has a title'],
  'broken-link': ['Links', 'Internal links work'],
  'broken-external-link': ['Links', 'External links work'],
  'broken-anchor': ['Links', 'Anchor links have a target'],
  'blank-without-rel': ['Links', 'New-tab links set rel=noopener'],
  'vague-link-text': ['Links', 'No "click here" links'],
  'axe': ['Accessibility', 'axe: WCAG 2.2 A and AA rules'],
  'zoom-blocked': ['Accessibility', 'Zoom is allowed'],
  'no-lang': ['Accessibility', 'Page language is set'],
  'duplicate-id': ['Accessibility', 'Ids are unique'],
  'heading-skip': ['Accessibility', 'Heading levels are in order'],
  'keyboard-trap': ['Accessibility', 'Tab never gets stuck'],
  'motion-not-reduced': ['Accessibility', 'Reduced motion stops looping animation'],
  'text-zoom-overflow': ['Accessibility', '200% text adds no sideways scroll'],
  'noindex': ['SEO and markup', 'Page can be indexed'],
  'no-meta-description': ['SEO and markup', 'Meta description is set'],
  'duplicate-title': ['SEO and markup', 'Titles are unique'],
  'duplicate-description': ['SEO and markup', 'Descriptions are unique'],
  'no-canonical': ['SEO and markup', 'Canonical link is set'],
  'canonical-conflict': ['SEO and markup', 'Only one canonical link'],
  'canonical-mismatch': ['SEO and markup', 'Canonical points to this page'],
  'no-social-tags': ['SEO and markup', 'Social preview tags are set'],
  'invalid-json-ld': ['SEO and markup', 'Structured data is valid JSON'],
  'no-favicon': ['SEO and markup', 'Favicon is set'],
  'no-robots-txt': ['SEO and markup', 'robots.txt exists'],
  'robots-blocks-all': ['SEO and markup', 'robots.txt allows crawling'],
  'no-sitemap': ['SEO and markup', 'Sitemap exists'],
  'html-invalid': ['SEO and markup', 'HTML is valid'],
  'lcp-slow': ['Speed, privacy and security', 'Largest content loads within 2.5s'],
  'cls-high': ['Speed, privacy and security', 'Layout does not shift while loading'],
  'cookies-before-consent': ['Speed, privacy and security', 'No cookies before a choice'],
  'third-party-before-consent': ['Speed, privacy and security', 'No third parties before a choice'],
  'security-header': ['Speed, privacy and security', 'Security headers are set'],
};

const AREAS = {
  RSP: 'Responsive', CLR: 'Color', TYP: 'Typography', LAY: 'Layout and spacing', CMP: 'Components', POL: 'Visual polish', AIT: 'AI tells',
  STA: 'States and feedback', FLW: 'User flows', SCN: 'Scenarios', STR: 'Stress', FRM: 'Forms', CNT: 'Content', LNK: 'Links', CNV: 'Conversion',
  A11: 'Accessibility', SRC: 'Accessibility', REG: 'Visual regression',
};
const ORDER = [...new Set([...Object.values(AREAS).slice(0, -1), ...Object.values(RULES).map(([area]) => area), 'Visual regression'])];

// A guideline for writing the report, not something a page can pass or fail.
const NOT_A_TEST = new Set(['POL-12']);

const folder = new URL('../references/', import.meta.url);
const judged = readdirSync(folder).filter((f) => f.endsWith('.md')).flatMap((f) => [...readFileSync(new URL(f, folder), 'utf8').replace(/\r/g, '').matchAll(/^- \*\*([A-Z0-9]{3}-\d\d)\*\* (.+)$/gm)])
  .filter(([, id]) => !NOT_A_TEST.has(id))
  .map(([, id, text]) => ({ id, area: AREAS[id.slice(0, 3)], name: text.replace(/\s*\*\*\[test-site\]\*\*/, '').match(/^.+?[.;](?=\s|$)|^.+$/)[0].replace(/[.;]$/, '') }));

export const TESTS = [...Object.entries(RULES).map(([id, [area, name]]) => ({ id, area, name, scripted: true })), ...judged]
  .sort((a, b) => ORDER.indexOf(a.area) - ORDER.indexOf(b.area) || !!b.scripted - !!a.scripted || a.id.localeCompare(b.id));

export const ruleId = (rule) => (rule.startsWith('axe-') ? 'axe' : rule);
