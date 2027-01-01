# Working on this repo

- One skill: `skills/all-in-one-ui-ux-audit/`. `SKILL.md` stays under 500 lines; detail goes in `references/`.
- Numbers live only in `references/thresholds.md` and `scripts/analyze.mjs`. Change both together.
- A new check gets an id in a reference file and a row in `docs/COVERAGE.md`.
- A new script rule gets a name in `scripts/tests.mjs`. Tests in reference files are read from there by id. Before adding a test, check that no other test covers it. When two are merged, add the old id to `MERGED`.
- A new script rule gets a planted defect in `tests/fixtures/broken-site/`. The clean site must report nothing.
- `capture.mjs` stays read-only on the audited site. `modes.mjs`, `probe.mjs` and `quality.mjs` are read-only too: they follow links, and never press a button or type. `press.mjs` and `interact.mjs` run on test sites only and never let a request that changes data through.
- No data, no pass. A new rule says in `analyze.mjs` when it was not measured (`notRun`) or had nothing to look at (`nothing`), and gets a case in `tests/loopholes.test.mjs`. A new judged test gets an entry in `NEEDS` when a page can lack its subject.
- A new judged test goes into exactly one of the `GROUPS` in `tests.mjs`, twelve at most. A new rule or measured failure gets a plain title in `answers.mjs`.
- `probe.mjs` may settle a test only when the measurement covers all of it. Otherwise it is a fact next to the test. New measurements get a planted defect in `tests/fixtures/probe-site/`.
- `previous.mjs` keeps an old answer only when everything it depends on is the same. When in doubt, add a dependency in `dependsOn`.
- The list of compulsory checks lives in `scripts/report.mjs` (`CHECKS`) and in `SKILL.md`. Change both together.
- Test with `node --test tests/*.test.mjs` after `npm install` in the scripts folder.
