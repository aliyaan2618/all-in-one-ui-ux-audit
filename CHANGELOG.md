# Changelog

## Unreleased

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
