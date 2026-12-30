# All-in-one UI/UX Audit

An agent skill that audits a website's UI and UX: responsiveness, color and font consistency, spacing, components, states, user flows, forms, links, content, accessibility and basic SEO metadata. It builds on [web-quality-skills](https://github.com/addyosmani/web-quality-skills) for performance, accessibility, SEO and best practices.

A Playwright script measures what can be measured, and the agent judges the rest from screenshots.

## Install

### Claude app (web and desktop)

**Easiest: upload one file.**

1. Download [all-in-one-ui-ux-audit.zip](https://github.com/aliyaan2618/all-in-one-ui-ux-audit/releases/latest/download/all-in-one-ui-ux-audit.zip).
2. Turn on **Settings > Capabilities > Code execution and file creation**.
3. Open **Customize > Skills**, choose **+**, then **Upload a skill**, and pick the ZIP.

This adds only this skill. For the web-quality skills too, use the plugin route.

**With web-quality skills: add the plugin marketplace.**

1. Open **Customize > Plugins**, then **Add > Add marketplace**.
2. Enter `aliyaan2618/all-in-one-ui-ux-audit`.
3. Install **all-in-one-ui-ux-audit** and **web-quality-skills**. The app may not add the second one by itself.

Menu names can differ between app versions. In chat, the measuring script may be unable to download a browser or reach your site. The skill then uses browser tools or your screenshots, and says what it did not measure. For full measurements, use Claude Code.

### Claude Code

Send these one at a time; the app accepts one `/plugin` command per message.

```
/plugin marketplace add aliyaan2618/all-in-one-ui-ux-audit
```

```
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

## Options

| Flag or script | Does |
|---|---|
| `--external-links` | checks links to other sites |
| `--headers` | grades security headers (public sites, Node 24) |
| `--storage-state` with `login.mjs` | audits signed-in pages; you type the password |
| `compare.mjs <before> <after>` | pixel diff and new or fixed findings |

Needs Node 22.22 or later.

## What it will not do

- No form submits, logins or deletes on live sites. Those checks need localhost or a test site you name.
- No attack testing (XSS, SQL injection, CSRF).
- No real-device, analytics or user testing. An audit does not replace them.

## Coverage

[docs/PIPELINE.md](docs/PIPELINE.md) shows the audit steps and lists every check.

[docs/COVERAGE.md](docs/COVERAGE.md) lists where each source test lives, and what was left out and why. Sources are credited in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## License

MIT
