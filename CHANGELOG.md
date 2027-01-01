# Changelog

## Unreleased

- The report filters findings by kind of issue: design, usability, accessibility, responsive, content, bugs, speed, SEO and code, privacy and security. Each finding shows its kinds.

## 0.1.8

- Every audit asks for your approval first. It shows the time, the tokens, how many browsers run at once and whether the Claude cloud can help. The script refuses to start without it.
- Less waiting: the agent judges the screenshots while buttons, forms and speed are still being tested.
- The report filters findings by phone, tablet and desktop, and each finding shows its devices.
- The Page button of a finding opens the page at the exact spot and highlights the text.
- Strong computers run up to 4 browsers at once, chosen from the processor and free memory. Most stay at 2, weak ones at 1.
- Public sites with 30 pages or more can be measured in two parts, one on your computer and one in a Claude cloud session, and merged (`merge.mjs`).

## 0.1.7

- The plan before each audit also gives a rough token count.
- Sites with many pages: a page filter and a Pages card in the dashboard, one finding for a problem on many pages, and `--resume` after a stopped run. The report says which pages were judged and which were only measured.
- 182 tests instead of 295. Tests that checked the same thing were merged. 26 were taken out because they are matters of taste or hardly ever fail, such as the eye path, capitalization style and most AI look tests. Six more run only where they matter, such as right-to-left layout and long flows. Reports made with 0.1.6 still rebuild.
- Tests that have nothing to look at, such as sign-in on a page without one, are skipped by the script.
- Combined, labeled screenshots (`sheets.mjs`), one checklist with only the tests that need judging, and one note for several tests checked the same way.
- Fewer and bigger steps for the agent: it reads everything in one go and writes one short `answers.json`. Drafts come with plain titles and only need a yes or a no, and one answer covers a group of related tests. Every test still shows in the report, and a group answer never covers a test that failed.
- Less to judge: each draft problem is marked on a sheet (`marks.mjs`), and the scripts now check by themselves whether choices survive reload and Back, what still runs after refusing cookies, whether focus is lost after a press, hints that are too pale, what paper repeats or loses, and cards that come up only on phones. The design review is ten questions instead of a second skill to read.
- Browser work takes 9 minutes for one page: two pages or browsers at once, `interact.mjs` for dialogs, menus and forms, and `audit.mjs` to run every script with one command.
- More measured, less judged: `probe.mjs` settles about 25 tests that needed judging, such as layout breaks at 21 widths, 200% text and long words, and shows a measurement next to about 35 others.
- Lighthouse and the impeccable detector run as part of the audit (`quality.mjs`), merged into the checklist.
- `--previous` after a fix: judged results stay when nothing they depend on has changed, and solved findings are marked.
- A header, footer or menu that is the same on several pages is judged once.
- No data, no pass: a failed capture, an error page, an old file or an empty page can no longer count as passed. Each case has a test in `tests/loopholes.test.mjs`.
- The report checks what it is told: a test whose subject is on the page cannot be skipped, notes must say what was seen, every sheet must be opened, each problem a script found must be confirmed or dropped by name, and a serious one cannot be lowered without a reason. It also says how many passes were measured and how many judged.
- Finds more by itself: content in web components, content cut off by a hidden scroll bar, text that is too pale on pictures, windows that are not marked as dialogs, controls that take focus but cannot be seen, forms that send to another host, movement without a pause button, and what covers the main button on real phone sizes.
- Dialogs, menus and the phone menu are opened, photographed and shown on their own sheet.
- Scripts stop on an error page instead of testing it.
- Smaller capture files, so large sites fit.
- Tested on Windows and macOS too.

## 0.1.6

- Impeccable now installs with the plugin in Claude Code: only its skill, without its hooks.
- When the source code is available, the audit scans it too.

## 0.1.5

- Every audit starts by telling the user, in bullets, how many pages it tests and how long it takes.
- `report.mjs --start` pre-fills the report with every test, the measured results and draft findings.
- `modes.mjs` checks print, forced colors, 200% text, right-to-left, landscape, blocked storage and hidden focus.
- Fewer false alarms: slow links are "unverified", selected buttons and highlighted rows count as reacting to hover, a site's own hosts are not third parties, and buttons are pressed again on a fresh page before they are reported.
- Clearer steps from a first-time run: build first, character limits, severity, and what to do when nobody can answer.
- Slim scrollbars in the dashboard.
- A dashboard address such as `#findings` opens at the top of the page.

## 0.1.4

- `report.html`, a dashboard with an overview, findings and all tests, next to `report.md`, both written by `report.mjs` from `report.json`.
- Every possible check is compulsory. The report lists each check that did not run, why, and how to run it.
- One full list of all tests closes the report: pass, fail with a link, skipped, or couldn't run with the reason and how to run it.
- `press.mjs` presses every button in Chromium, Firefox and WebKit on a test site, and blocks requests that change data.
- Each finding names the tests that caught it.
- Short text limits, and zoomed screenshots with the problem marked.
- Every finding links to where it was found.
- Solved findings get a green mark after a repeat run (`analyze.mjs --previous`).
- Full audits also run in Firefox and WebKit (`--cross-browser`).

## 0.1.3

- AI tells: 14 checks for template looks and generic copy, and an optional impeccable critique.

## 0.1.2

- Time estimate before a run and time left during it.

## 0.1.1

- ZIP download for the Claude app.
- Measured SEO and metadata checks.
- Pixel diff, saved sign-in, HTML validation, dark mode, reduced motion, text zoom, lab LCP and CLS, cookies and third parties before consent, form attribute checks.
- Optional security header grade and external link check.
- Repeated findings are grouped; phones are emulated below 768px. Needs Node 22.22+.
- Audit pipeline and check list.
- Fallback when the measuring script cannot run.

## 0.1.0

- First release.
