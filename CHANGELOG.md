# Changelog

## Unreleased

- The plan before each audit also gives a rough token count.
- Sites with many pages: a page filter and a Pages card in the dashboard, one finding for a problem on many pages, and `--resume` after a stopped run. The report says which pages were judged and which were only measured.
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
