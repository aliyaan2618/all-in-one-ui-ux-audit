# Test coverage

Every test found in the source repositories, and where it lives here.

Status: **scripted** (measured by `capture.mjs` and `analyze.mjs`), **agent** (checked by the agent from a reference file), **covered** (by web-quality-skills, or impeccable where named), **left out** (with the reason).

## Grouped sources

| Source | Tests | Where | Status |
|---|---|---|---|
| jezweb responsiveness-check | widths, sweep and targeted modes, transition ranges | RSP-11, RSP-11 | agent |
| jezweb responsiveness-check | eight layout checks | overflow-x to RSP-10 | agent |
| jezweb ux-audit | hard gates and verdict, console, network, axe, web vitals | SKILL.md Report, thresholds | agent |
| jezweb ux-audit | interaction manifest and live smoke test | buttons | agent |
| jezweb ux-audit | multi-pane matrix and collapse detectors | RSP-13, vertical-text | agent |
| jezweb ux-audit | eleven scenarios, persona lock, data seasoning, auth expiry | SCN-03 to SCN-09 | agent |
| jezweb ux-audit | stress recipes and real-data battery | STA-04 to FRM-12 | agent |
| jezweb ux-audit | round trips and workflow comprehension | FLW-01, FLW-11, FLW-12 | agent |
| jezweb ux-audit, design-review | visual polish categories, perfection checklist | POL-01 to POL-12, STA-01 | agent |
| jezweb ux-audit | framework-specific SDK contract checks | tied to particular libraries | left out |
| jezweb ux-audit | supervisor check-in loop, audit self-timing rules, killer-flow test authoring | process for the agent, not website tests | left out |
| secondsky design-review | interaction, responsive, visual, robustness, content and console phases | STA-01, overflow-x, POL-02, FRM-07, CNT-01 | agent |
| secondsky design-review | design principles: tables, settings pages, moderation screens | TYP-10, CMP-05 | agent |
| secondsky design-review | code health: tokens, magic numbers, duplication | CMP-09 | agent |
| secondsky design-review | code style, naming case, state management | code review, not UI | left out |
| anthropics design-critique, design-system | first impression, hierarchy, consistency, token coverage, component states | POL-01, STA-01, CMP-09 | agent |
| anthropics ux-copy | CTAs, errors, empty states, confirmations, tone, localization | CNT-01 to CNT-13 | agent |
| anthropics accessibility-review | WCAG contrast, keyboard, labels, zoom | accessibility, A11-01 | covered |
| Suhas2703 audit | static rules A11Y001 to A11Y020 | axe to axe | agent |
| Suhas2703 audit | manual WCAG checklist | A11-01 to A11-12 | agent |
| Suhas2703 audit | contrast with passing color suggestion | axe-color-contrast | scripted |
| 84emllc wcag | four passes, WCAG tags, incomplete review, no claim without keyboard pass | axe-*, A11-01, SKILL.md Report | agent |
| Deque axe-accessibility | analyze, fix, re-scan loop with round cap; grouped instances | SKILL.md Fixing | agent |
| Deque axe-accessibility | guided tests and AI rules | need a paid service | left out |
| lackeyjb playwright-skill | dev-server ports, check the page before claiming success | SKILL.md Workflow | agent |
| impeccable | template looks and generic copy | AIT-01 to AIT-13 | agent |
| impeccable | full design critique and detector | installed as a dependency, SKILL.md Workflow | covered |
| web-quality-skills | performance, Core Web Vitals, accessibility, SEO, best practices | installed as a dependency | covered |

## az9713/playwright-ui-testing, by test id

Ids are theirs, so coverage can be checked one by one. No text is copied from that repository.

| Ids | Where | Status |
|---|---|---|
| A 1-2,4-10,21,25-26 | accessibility | covered |
| A 3 | heading-skip, h1-count | scripted |
| A 22 | axe-color-contrast | scripted |
| A 23 | AAA level is outside the WCAG 2.2 AA target | left out |
| A 11-12,14-16,18-20 | A11-01 | agent |
| A 13 | no-focus-style | scripted |
| A 17 | keyboard-trap | scripted |
| A 24 | CLR-06 | agent |
| A 27-28,33 | FRM-07 | agent |
| A 29 | vague-link-text | agent |
| A 30 | RSP-15 | agent |
| A 31-32,39-40 | A11-10 | agent |
| A 34-37 | STA-01, A11-10 | agent |
| A 38 | motion-not-reduced | agent |
| DC 1 | palette-size | scripted |
| DC 2 | CLR-01, off-primary-button | scripted |
| DC 3 | too-many-fonts | scripted |
| DC 4 | type-scale | scripted |
| DC 5 | TYP-06 | agent |
| DC 6 | TYP-07 | agent |
| DC 7 | off-scale-spacing | scripted |
| DC 8 | radius-variety | scripted |
| DC 9 | shadow-variety | scripted |
| DC 10,19 | CMP-06, CMP-05 | agent |
| DC 11 | button-variants | scripted |
| DC 12 | CMP-02 | agent |
| DC 13 | CMP-03 | agent |
| DC 14-15 | LAY-05 | agent |
| DC 16 | LAY-05 | agent |
| DC 17-18,20,26-28 | CMP-05 | agent |
| DC 21-24 | LAY-05 | agent |
| DC 25 | LAY-05 | agent |
| DC 29-30 | matter of taste, or hardly ever fails | left out |
| CV 1,8 | FLW-01 | agent |
| CV 2-4 | CNV-02, FRM-03 | agent |
| CV 5-7,9,10 | FLW-12, CNV-09 | agent |
| CV 11,19 | matter of taste, or hardly ever fails | left out |
| CV 12,16,18 | matter of taste, or hardly ever fails | left out |
| CV 13 | matter of taste, or hardly ever fails | left out |
| CV 14-15,17 | POL-02, POL-02 | agent |
| CV 20 | CMP-06 | agent |
| CV 21-27 | CNV-08 | agent |
| CV 28 | broken-image, placeholder-text | scripted |
| CV 29 | CNV-07 | agent |
| CV 30 | CNV-09 | agent |
| XB 1-3,5-10 | webkit | agent |
| XB 4 | feature detection belongs to web-quality best-practices | covered |
| FL 1-5,7-9,12,22 | FLW-08 | agent |
| FL 6 | lockout probing is attack testing | left out |
| FL 10-11,28,30 | FLW-09, FLW-10 | agent |
| FL 13-14,18,21 | FLW-03 | agent |
| FL 15-16 | FLW-04 | agent |
| FL 17 | FLW-02 | agent |
| FL 19-20 | FLW-05 | agent |
| FL 23-24 | FLW-07 | agent |
| FL 25-27 | FLW-06 | agent |
| FL 29 | STR-06 | agent |
| F 1,4 | STA-08 | agent |
| F 2 | matter of taste, or hardly ever fails | left out |
| F 3,25 | STA-04, STA-04 | agent |
| F 5-10 | FRM-07, FRM-08 | agent |
| F 11-13,16-18 | FRM-09, FRM-09 | agent |
| F 14-15 | injection payloads are attack testing | left out |
| F 19 | FRM-11 | agent |
| F 20-22 | FRM-12, FRM-12 | agent |
| F 23-24 | FRM-03 | agent |
| F 26 | FRM-05 | agent |
| F 27 | FRM-14 | agent |
| HM 1-2,7-8 | matter of taste, or hardly ever fails | left out |
| HM 3,24 | LAY-10 | agent |
| HM 4,17-18 | POL-02 | agent |
| HM 5,13 | matter of taste, or hardly ever fails | left out |
| HM 6 | LAY-02 | agent |
| HM 9-11,20-21 | POL-04 | agent |
| HM 12,15 | thresholds gap between targets | agent |
| HM 14,22 | POL-05 | agent |
| HM 16 | target-size | scripted |
| HM 19 | POL-09 | agent |
| HM 23 | matter of taste, or hardly ever fails | left out |
| L 1-7,11 | broken-link | scripted |
| L 8,12 | LNK-01 | agent |
| L 9 | LNK-07 | agent |
| L 10 | blank-without-rel | scripted |
| L 13 | LNK-03 | agent |
| L 14 | vague-link-text | agent |
| L 15-18 | CLR-06 | agent |
| L 19 | broken-anchor | scripted |
| L 20-22 | LNK-04 | agent |
| L 23 | LNK-08 | agent |
| P 1-6,8,14-21,23-25 | performance, core-web-vitals | covered |
| P 7,10-13,22 | runtime profiling is not part of a UI/UX audit | left out |
| P 9 | core-web-vitals INP | covered |
| RG 1,8 | REG-02 | agent |
| RG 2 | REG-04 | agent |
| RG 3 | REG-03 | agent |
| RG 4-5 | REG-05 | agent |
| RG 6 | REG-07 | agent |
| RG 7 | REG-06 | agent |
| R 1 | overflow-x | scripted |
| R 2 | RSP-03 | agent |
| R 3,10 | RSP-05 | agent |
| R 4 | target-size, target-comfort | scripted |
| R 5 | tiny-text, small-body-text | scripted |
| R 6 | clipped-text, RSP-02 | scripted |
| R 7 | RSP-07 | agent |
| R 8 | RSP-08 | agent |
| R 9 | RSP-06 | agent |
| R 11-13 | CLR-08 | agent |
| R 14-15 | RSP-16 | agent |
| R 16 | RSP-19 | agent |
| R 17 | RSP-14 | agent |
| R 18 | RSP-15 | agent |
| S 1-7,9-10,23-24,26-27,31,35,46,49 | active attack testing is excluded | left out |
| S 8 | FRM-09 | agent |
| S 11-16,18-22,25,28-29,33-34,36-40,44,47-48,50-53,55 | best-practices | covered |
| S 17 | X-XSS-Protection is obsolete | left out |
| S 30,32,41-43,45,54 | server security testing is outside a UI/UX audit | left out |
| SEO 1-27 | seo | covered |
| ST 1-2,5 | STA-02 | agent |
| ST 3-4 | cls-high | agent |
| ST 6 | STR-06 | agent |
| ST 7 | STA-04 | agent |
| ST 8-9 | STA-05 | agent |
| ST 10-14 | STA-07 | agent |
| ST 15 | matter of taste, or hardly ever fails | left out |
| ST 16-21 | STA-09 | agent |
| ST 22-23 | STA-08 | agent |
| ST 24-27 | STA-10 | agent |
| ST 28,30,33-35 | no-hover-style | agent |
| ST 29 | motion-not-reduced | agent |
| ST 31 | no-hover-style | scripted |
| ST 32 | STA-01 | agent |
| UW 1-4,7 | CNT-01, FLW-10 | agent |
| UW 5-6 | FLW-10, FLW-10 | agent |
| UW 8,25 | CNT-10 | agent |
| UW 9-11 | CNT-02 | agent |
| UW 12-13 | STA-08 | agent |
| UW 14 | STA-05 | agent |
| UW 15 | CNT-09 | agent |
| UW 16-19 | field-without-label, FRM-02, FRM-07 | agent |
| UW 20-21 | CNT-06 | agent |
| UW 22-23 | CNT-08 | agent |
| UW 24 |, TYP-09 | agent |
| UW 26 | CNT-11 | agent |
