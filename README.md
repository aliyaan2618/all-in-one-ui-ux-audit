# All-in-one Website UI/UX Audit

**Stop searching for the best UI/UX audit. Use one that brings them together.**

New audit skills keep appearing, and comparing them to find the best one is tedious. So I merged the useful checks from the ones I found into a single skill. When a better check comes along, I add it here, so you update one plugin instead of evaluating the next tool.

An agent skill that audits a website's UI and UX: responsiveness, color and font consistency, spacing, components, states, user flows, forms, links, content, accessibility and basic SEO metadata. It builds on [web-quality-skills](https://github.com/addyosmani/web-quality-skills) for performance, accessibility, SEO and best practices, and on [impeccable](https://github.com/pbakaus/impeccable) for a design critique.

A Playwright script measures what can be measured, and the agent judges the rest from screenshots.

![The audit dashboard: verdict, test results, solved findings, a map of every test by area, and what to fix first](docs/images/dashboard.png)

*The report for a made-up shop, with sample data.*

## Why this

A full website review usually means several separate tools: one for responsiveness, one for accessibility, one for speed and SEO, one for links, and a person to judge the design. Each gives its own report, and you merge them by hand.

This skill does it in one go. You give it a URL, and one request:

- finds the pages, tests all of them, and judges at least one of each type in full
- takes screenshots at eight widths, from 320 to 2560px
- measures colors, fonts, spacing, contrast, tap targets, links and metadata
- scans the source code, when you have it, for problems that never show on the page
- checks states, user flows, content, conversion and signs of generic AI design
- runs web-quality-skills for performance, accessibility, SEO and best practices
- removes duplicates and false positives, then writes one report, as Markdown and HTML, with a verdict, evidence, links and fixes in order of severity

You can also ask for one area only, such as fonts or links. See [what it will not do](#what-it-will-not-do) for the limits.

## Install

### Claude Code

Send these one at a time; the app accepts one `/plugin` command per message.

```text
/plugin marketplace add aliyaan2618/all-in-one-ui-ux-audit
```

```text
/plugin install all-in-one-ui-ux-audit@all-in-one-ui-ux-audit
```

This installs web-quality-skills and impeccable too, so there is nothing else to add. From impeccable you get only the skill, not the hooks that its own plugin runs on every edit. If you already have either one, you will have a second copy; disable one.

### Codex and Gemini CLI

No automatic dependency install. See [Codex setup](docs/codex-setup.md) and [Gemini setup](docs/gemini-setup.md).

## Use

> Audit http://localhost:3000 with all-in-one-ui-ux-audit

> Check only fonts and colors on https://example.com. Primary color is #0645ad, font is Inter.

> I fixed some of these. Check again and mark what is solved.

Needs Node 22.22 or later. The first run installs Playwright with Chromium, Firefox and WebKit, a few hundred MB in total. Reports go to `audit-report/`.

## The report

- `report.html`: a dashboard. The overview shows the verdict, a map of every test by area and what to fix first. You can filter and search everything. Each finding shows a zoomed screenshot with the problem marked, one line on what is wrong and one on the fix. Open it in any browser.
- `report.md`: the same report as text, for pull requests and tickets.

![The findings page: each problem has a marked screenshot, its fix, the test that caught it and a link. Solved ones show before and after](docs/images/findings.png)

*Findings, with sample data.*

Nothing starts without your yes. First the skill shows how many pages it will test, about how long it takes, about how many tokens it uses, how many browsers run at once, and whether it can use the Claude cloud. One page measured 36 minutes and about 460,000 tokens, plus the time to build a local project.

On a site with many pages, the scripts test every page and the agent judges at least one of each type. You can filter the findings by page, and a stopped audit can go on where it left off.

Every check that can run must run: the report is refused until each one is done or has a real reason, such as needing a phone or your sign-in. The report ends with one list of all 182 tests: pass, fail with a link to the finding, skipped, or couldn't run with the reason and how to run it.

Every finding links to the place it was found. After you fix things, run the audit again: findings that were rechecked and are gone get a green ✅ Solved mark.

Full audits run in Chromium, Firefox and WebKit, the engine Safari uses. WebKit is close to Safari, but not the same as testing on a Mac or iPhone.

## All tests

67 script rules and 157 agent checks. Click an area to open it. Not every check applies to every site.

<details>
<summary>Measured by script (67 rules)</summary>

`axe-<rule> (all axe-core WCAG 2.2 A and AA rules)`, `bare-404`, `blank-without-rel`, `broken-anchor`, `broken-external-link`, `broken-image`, `broken-link`, `button-variants`, `canonical-conflict`, `canonical-mismatch`, `clipped-text`, `cls-high`, `console-error`, `console-warning`, `cookies-before-consent`, `dark-contrast`, `distorted-image`, `duplicate-description`, `duplicate-id`, `duplicate-title`, `failed-request`, `field-without-label`, `h1-count`, `heading-skip`, `html-invalid`, `invalid-json-ld`, `keyboard-trap`, `lcp-slow`, `motion-not-reduced`, `near-duplicate-colors`, `no-autocomplete`, `no-canonical`, `no-favicon`, `no-focus-style`, `no-hover-style`, `no-lang`, `no-meta-description`, `no-robots-txt`, `no-sitemap`, `no-social-tags`, `no-title`, `no-viewport-meta`, `noindex`, `off-brand-font`, `off-primary-button`, `off-scale-spacing`, `overflow-x`, `palette-size`, `paste-blocked`, `placeholder-text`, `radius-variety`, `robots-blocks-all`, `security-header`, `shadow-variety`, `small-body-text`, `soft-404`, `target-comfort`, `target-size`, `text-zoom-overflow`, `third-party-before-consent`, `tiny-text`, `too-many-fonts`, `type-scale`, `vague-link-text`, `vertical-text`, `wrong-input-type`, `zoom-blocked`

</details>

<details>
<summary>Responsive (18)</summary>

- **RSP-02** No overlap, mid-word truncation, or headings, prices and buttons hidden by ellipsis. Text cut on purpose offers the full value.
- **RSP-03** Navigation switches to a menu at a sensible width, opens, closes, scrolls, and marks the current page.
- **RSP-04** Columns stack in reading order.
- **RSP-05** Images, video and iframes fit and keep their aspect ratio.
- **RSP-06** Tables scroll or stack.
- **RSP-07** Modals, sheets and drawers fit the viewport and can be dismissed.
- **RSP-08** Sticky and fixed elements cover at most 20% of the viewport and never hide the main action.
- **RSP-09** The main action is visible without scrolling at each width.
- **RSP-10** Wide screens keep a content max-width; no stretched text or large empty areas.
- **RSP-11** Layout transitions: between two widths that differ, capture every 80px and report the exact range where the layout changes or breaks. When asked for a sweep, every 160px from 320 to 2560.
- **RSP-13** Apps with panels: try all open, two, one and default at 1920, 1440, 1280, 1024, 768 and 375. Main content stays at least 200px wide.
- **RSP-14** Landscape phone (667x375): no overlap, actions reachable.
- **RSP-15** 200% text size (text only, not browser zoom) and 400% page zoom (320 CSS px): content reflows without two-direction scrolling or overlap.
- **RSP-16** Print preview: content visible, navigation hidden, no cut-off.
- **RSP-17** Forced colors: controls and focus rings stay visible.
- **RSP-18** Long strings: 50+ character words and German-length labels do not break layout.
- **RSP-19** `dir="rtl"`: layout and directional icons mirror. CJK text has enough line height and a fallback font.
- **RSP-22** Lists over about 50 items are virtualized or paged; images have width and height.

</details>

<details>
<summary>Color (4)</summary>

- **CLR-01** One primary color drives primary actions, active states and links. Get the brand value from the user or config.
- **CLR-06** Color is never the only signal for links, errors, selected or required states, or chart series. Links in text have hover, focus and visited styles.
- **CLR-07** Contrast also holds for placeholder, hover, visited, disabled, focus rings, borders, icons and text over images.
- **CLR-08** Dark mode: capture with `--color-scheme dark`. Check parity, contrast, invisible icons and images, `color-scheme: dark` for scrollbars and controls, and that a theme choice survives reload.

</details>

<details>
<summary>Typography (5)</summary>

- **TYP-02** The intended web font loads without a large jump (`font-display: swap` or `optional`). Check the rendered glyphs: the script reads the declared family, so a silent fallback is only visible on screen.
- **TYP-06** Three or four weights at most, used for the same purpose everywhere.
- **TYP-07** Line height and line length are within thresholds.
- **TYP-09** No long ALL CAPS passages. Uppercase labels have added letter spacing.
- **TYP-10** Numbers in tables line up (tabular figures, right aligned).

</details>

<details>
<summary>Layout and spacing (5)</summary>

- **LAY-02** Left edges and columns align to one grid, within 4px.
- **LAY-04** Vertical rhythm between sections is consistent.
- **LAY-05** Pages match each other: container width, header, sidebar, padding, background, heading styles, navigation and footer.
- **LAY-06** Grid gaps are even; no orphaned card on its own row by accident.
- **LAY-10** Key content is above the fold; on very long pages it is in the top half.

</details>

<details>
<summary>Components (5)</summary>

- **CMP-02** Inputs share height, padding, border and focus ring.
- **CMP-03** Cards share padding, radius and shadow.
- **CMP-05** Links, badges, alerts, tables, avatars and loaders are styled one way each.
- **CMP-06** One drawn icon family, a few sizes, standard meanings (search, menu, close, cart). No emoji or text symbols as icons.
- **CMP-09** Source: every color, size and font comes from a token. Count hardcoded values, mixed border weights and near-duplicate components; naming is consistent.

</details>

<details>
<summary>Visual polish (7)</summary>

- **POL-01** The page's purpose is clear at first glance.
- **POL-02** Squint test: the most important item stands out, then the next. One main action per section, with a clear next step.
- **POL-04** The main action is larger or higher contrast than utility actions and not covered by imagery.
- **POL-05** Primary, secondary and tertiary actions are visibly different.
- **POL-06** Images are sharp at 2x and cropped on purpose.
- **POL-09** Animations have a purpose, do not imitate ads, and are selective: not every section fades up the same way.
- **POL-12** Give the critique as problem and effect first, then a fix. Note what works.

</details>

<details>
<summary>AI tells (5)</summary>

- **AIT-01** Color: no default purple-to-blue gradients, gradient headings, or glowing accents on dark that the brand does not use.
- **AIT-04** No small label above every heading, and no 01 / 02 / 03 numbering where order means nothing.
- **AIT-08** Images, charts and product shots show the real product, not abstract blobs, fake dashboards or decorative sparklines.
- **AIT-11** No stock hype ("seamless", "unlock", "elevate", "supercharge", "in today's fast-paced world").
- **AIT-13** Numbers, quotes, customer names and logos have a source. List unsourced ones for the owner to confirm; do not call them false.

</details>

<details>
<summary>States and feedback (10)</summary>

- **STA-01** Every main component has visible default, hover, focus, active and disabled states and, where relevant, loading and error states.
- **STA-02** Actions respond within 100ms; long work shows a spinner or skeleton shaped like the result.
- **STA-04** Submit buttons show progress. A double click or fast repeat, on any action, creates one result. **[test-site]**
- **STA-05** Empty lists and searches say what belongs here, why it is empty, and offer a next step.
- **STA-07** 404 is custom and has navigation. 403, 500, offline, timeout and expired session have readable messages with a way out, and no stack traces.
- **STA-08** Valid input succeeds. Success and loading messages name the thing, do not overlap and stay long enough to read.
- **STA-09** Modals open, close by button and Escape, trap focus, return it to the trigger, lock background scroll and stack correctly. Backdrop click closes only harmless ones.
- **STA-10** Dropdowns, menus, tooltips and hover popups close on Escape and outside click, stay open while hovered, stay on screen, and show on focus too.
- **STA-13** Console warnings are reviewed and server version or stack details are not shown to users.
- **STA-14** Animate only `transform` and `opacity`, never `transition: all`; an animation can be interrupted.

</details>

<details>
<summary>User flows (16)</summary>

- **FLW-01** The main task takes few clicks and pages, with no dead ends or repeated data entry. Count them.
- **FLW-02** Navigation shows where you are; labels use the user's words; breadcrumbs work.
- **FLW-03** Back and forward work, including in single-page apps, and restore scroll and filters.
- **FLW-04** Deep links and reload land on the same view; unknown URLs show the 404.
- **FLW-05** Anchor links scroll to the target and update the URL.
- **FLW-06** Search returns results, handles typos and shows an empty state; input is debounced; filters and sort change results.
- **FLW-07** Pagination and infinite scroll show no gaps or duplicates.
- **FLW-08** Sign-up, verification prompt, login, logout, password reset, remember-me, social login and 2FA complete. Protected pages redirect to login. **[test-site]**
- **FLW-09** Create, read, update and delete persist after reload. **[test-site]**
- **FLW-10** Destructive actions name what will happen, look different from safe ones, and offer undo or a confirmation whose buttons repeat the action. **[test-site]**
- **FLW-11** Round trip: change something on a detail page, go back with an on-screen control, and the list and badges are current. **[test-site]**
- **FLW-12** A wrong turn or an error can be recovered in a step or two without losing work. Long flows can be resumed; guest checkout exists where it applies.
- **FLW-14** Consent: cookie banner allows refusal as easily as acceptance; no preselected extras, hidden costs or guilt wording.
- **FLW-15** Help and contact are reachable within two clicks.
- **FLW-16** Filters, tabs, pagination and open panels are kept in the URL, so they can be shared and survive reload.
- **FLW-17** Unsaved work survives a refresh, closing or leaving, or a warning appears first.

</details>

<details>
<summary>Scenarios (6)</summary>

- **SCN-03** Returning user: the second visit is faster and shows what changed.
- **SCN-05** Heavy data: 500 and 1000+ records stay usable; lists load in under 2s; long lists are virtualized or paged.
- **SCN-06** Second user: each role sees correct empty states; denied actions are hidden or explained; no other user's data appears.
- **SCN-07** Lifecycle: founder, first invitee and late joiner each get onboarding that fits.
- **SCN-08** Data age: day 0 (empty, no phantom data), day 1 (about 10 items, plurals), day 7 (about 75, pagination appears), day 30 (about 250, badges like 99+, search and charts still useful).
- **SCN-09** Session expiry: warning before expiry, clear redirect, return to the same page, drafts kept. Stop the audit on an unexpected 401 or 403 and report it.

</details>

<details>
<summary>Stress (6)</summary>

- **STR-04** Slow network: skeletons appear, spinners end, timeouts offer retry.
- **STR-05** Offline: a clear message and no silent data loss.
- **STR-06** Forced 500 and 429 responses show an error and undo optimistic changes. **[test-site]**
- **STR-07** Back during a request, tab restore and two tabs do not duplicate, lose or contradict data.
- **STR-08** Old values in local storage, or storage blocked by the browser, do not crash the app.
- **STR-09** Extremes: 0 and 1000+ items, 100+ character fields, a 5000 character paste.

</details>

<details>
<summary>Forms (9)</summary>

- **FRM-02** Required fields and formats are explained before typing.
- **FRM-03** Correct `type`, `inputmode` and `autocomplete`; 16px text so phones do not zoom.
- **FRM-05** Tab order follows the form; Enter submits.
- **FRM-07** Each empty or invalid field shows its own message next to it, saying how to fix it, linked with `aria-describedby`; focus moves to the first. **[test-site]**
- **FRM-08** Validation runs after leaving a field, not while typing, and clears when fixed. Server messages are shown. **[test-site]**
- **FRM-09** Length limits, whitespace-only input and real-world input are handled: apostrophes, accents, CJK, right-to-left, emoji, plus-addressed email, international phones and addresses, 29 February. Markup-like text such as `<b>x</b>` shows as text. **[test-site]**
- **FRM-11** Multi-step forms keep data when going back and show progress. **[test-site]**
- **FRM-12** Uploads accept valid files and reject wrong ones with a reason: huge image, large PDF, accented filename, HEIC, empty file, wrong type. Drag and drop works where offered. **[test-site]**
- **FRM-14** Public forms have spam protection that is usable without solving puzzles.

</details>

<details>
<summary>Content (8)</summary>

- **CNT-01** Buttons start with a verb and name the action; no bare "Submit" or "OK". Primary labels are about four words or fewer.
- **CNT-02** Errors say what happened, why and what to do, with no codes or jargon.
- **CNT-06** One term and one icon per concept (sign in or log in, not both).
- **CNT-08** Dates, numbers, currency and plurals are unambiguous and consistent.
- **CNT-09** Help text is short and next to its field. Tone suits success, error and warning.
- **CNT-10** No double negatives, bare URLs as link text, typos, or placeholder images.
- **CNT-11** Legal text is at least 12px and reachable.
- **CNT-13** Use `…` and curly quotes; put a non-breaking space between a number and its unit.

</details>

<details>
<summary>Links (5)</summary>

- **LNK-01** Navigation, footer, sidebar, logo, in-content and button-like links go where they say.
- **LNK-03** No `http://` links on an HTTPS site.
- **LNK-04** `mailto:` and `tel:` are used for email and phone. Downloads say what will download.
- **LNK-07** External link behavior (same or new tab) is consistent.
- **LNK-08** No orphan pages: every sitemap URL is reachable from the navigation.

</details>

<details>
<summary>Conversion (4)</summary>

- **CNV-02** Forms ask only what is needed; more than seven fields needs a reason.
- **CNV-07** Prices and totals are clear, with no unexplained asterisks.
- **CNV-08** Trust signals are near the decision: security, privacy link, proof, refund or trial terms, contact.
- **CNV-09** No false urgency, fake scarcity or manipulative exit prompts.

</details>

<details>
<summary>Visual regression (7)</summary>

- **REG-01** Screenshots: compare at the same page and width; describe each visible difference.
- **REG-02** Accessibility tree and headings: nothing added, removed or renamed by accident.
- **REG-03** Counts of links, forms, buttons and headings did not drop.
- **REG-04** Baseline URLs still return 200.
- **REG-05** No new console errors, failed requests or findings.
- **REG-06** Key element sizes stay within 10%.
- **REG-07** Load time is not more than 20% slower across three runs.

</details>

<details>
<summary>Extra accessibility and source scan (11)</summary>

- **A11-01** Keyboard pass, completing a real task with no mouse: skip link, full Tab and Shift+Tab, every control, menus with arrows and Escape, dialogs, focus order matching the screen, no hidden element focused.
- **A11-02** Focus is not hidden by sticky headers, banners or chat widgets.
- **A11-03** Text spacing overrides (line 1.5, letter 0.12em, word 0.16em, paragraph 2em) lose nothing.
- **A11-05** Motion over 5s can be paused; nothing flashes more than 3 times a second.
- **A11-06** Single-key shortcuts can be turned off; gestures, drag and shake have a simple alternative; actions fire on release.
- **A11-07** Visible label text is part of the accessible name. Instructions do not rely on shape, position or sound.
- **A11-08** Both orientations work. No change of context on focus or input.
- **A11-09** Time limits can be extended. Legal, money and deletion submissions can be reviewed or undone.
- **A11-10** Status messages are announced without moving focus. Custom widgets expose role, name and state.
- **A11-12** Media has captions, transcripts or audio description. Images of text are avoided.
- **SRC-03** Click handlers on non-interactive elements; `javascript:` hrefs; positive `tabindex`; stray `autofocus`.

</details>

<details>
<summary>Performance, accessibility, SEO and best practices (web-quality-skills)</summary>

- Performance and Core Web Vitals (LCP, INP, CLS, page weight, fonts, images, caching)
- Accessibility (WCAG 2.2)
- SEO (meta, headings, robots, sitemap, structured data)
- Best practices (HTTPS, security headers, console errors, compatibility)

</details>

## What it will not do

- No redesign. It reports problems and fixes them only when you ask; it does not create a new look or layout.
- No form submits, logins or deletes on live sites. Those checks need localhost or a test site you name.
- No attack testing (XSS, SQL injection, CSRF).

## Coverage

[docs/PIPELINE.md](docs/PIPELINE.md) shows the audit steps and lists every check.

[docs/COVERAGE.md](docs/COVERAGE.md) lists where each source test lives, and what was left out and why. Sources are credited in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## License

MIT
