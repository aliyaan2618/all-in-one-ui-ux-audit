# Working on this repo

- One skill: `skills/all-in-one-ui-ux-audit/`. `SKILL.md` stays under 500 lines; detail goes in `references/`.
- Numbers live only in `references/thresholds.md` and `scripts/analyze.mjs`. Change both together.
- A new check gets an id in a reference file and a row in `docs/COVERAGE.md`.
- A new script rule gets a name in `scripts/tests.mjs`. Tests in reference files are read from there by id.
- A new script rule gets a planted defect in `tests/fixtures/broken-site/`. The clean site must report nothing.
- `capture.mjs` stays read-only on the audited site. `modes.mjs` is read-only too. `press.mjs` runs on test sites only and never lets a request that changes data through.
- The list of compulsory checks lives in `scripts/report.mjs` (`CHECKS`) and in `SKILL.md`. Change both together.
- Test with `node --test tests/*.test.mjs` after `npm install` in the scripts folder.
