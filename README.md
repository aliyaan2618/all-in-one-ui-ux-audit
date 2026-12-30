# All-in-one UI/UX Audit

An agent skill that audits a website's UI and UX: responsiveness, color and font consistency, spacing, components, states, user flows, forms, links, content and accessibility. It builds on [web-quality-skills](https://github.com/addyosmani/web-quality-skills) for performance, accessibility, SEO and best practices.

A Playwright script measures what can be measured, and the agent judges the rest from screenshots.

## Install

### Claude Code

```
/plugin marketplace add aliyaan2618/all-in-one-ui-ux-audit
/plugin install all-in-one-ui-ux-audit@all-in-one-ui-ux-audit
```

This installs web-quality-skills too. If you already installed it from its own marketplace, you will have a second copy; disable one.

### Codex and Gemini CLI

No automatic dependency install. See [Codex setup](docs/codex-setup.md) and [Gemini setup](docs/gemini-setup.md).

## Use

> Audit http://localhost:3000 with all-in-one-ui-ux-audit

> Check only fonts and colors on https://example.com. Primary color is #0645ad, font is Inter.

The first run installs Playwright and Chromium (about 130 MB). Reports go to `audit-report/`.

## Script alone

```bash
cd skills/all-in-one-ui-ux-audit/scripts
npm install && npx playwright install chromium
node capture.mjs https://example.com --out /tmp/report
node analyze.mjs /tmp/report
```

## What it will not do

- No form submits, logins or deletes on live sites. Those checks need localhost or a test site you name.
- No attack testing (XSS, SQL injection, CSRF).
- No real-device, analytics or user testing. An audit does not replace them.

## Coverage

[docs/COVERAGE.md](docs/COVERAGE.md) lists where each source test lives, and what was left out and why. Sources are credited in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## License

MIT
