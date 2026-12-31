# Visual regression

1. Baseline: run `capture.mjs` with `--out audit-baseline/` and keep it.
2. After the change, capture again with the same URLs, widths and browsers.
3. Run `analyze.mjs` on both, then `node scripts/compare.mjs audit-baseline <new-dir>`. It prints the changed pixels per screenshot, new and fixed findings, and writes diff images.

- **REG-01** Screenshots: compare at the same page and width; describe each visible difference.
- **REG-02** Accessibility tree and headings: nothing added, removed or renamed by accident.
- **REG-03** Counts of links, forms, buttons and headings did not drop.
- **REG-04** Baseline URLs still return 200.
- **REG-05** No new console errors, failed requests or findings.
- **REG-06** Key element sizes stay within 10%.
- **REG-07** Load time is not more than 20% slower across three runs.

To mark solved findings in the report, see "Marking what was solved" in `SKILL.md`.

Report new, fixed and unchanged findings separately.
