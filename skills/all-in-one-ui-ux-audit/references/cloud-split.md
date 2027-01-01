# Share a large site with the Claude cloud

Only for a public site with 30 pages or more, when the user said yes to it and their Claude plan has cloud sessions. Never for localhost, a private network or pages behind a sign-in: the cloud cannot open them, and a sign-in must not leave the computer. It saves time, not tokens. If anything below fails, measure all pages on this computer.

1. **Divide.** This computer takes the pages you will judge, at least one of each type, and about half of the others. The cloud takes the rest. No page goes to both.
2. **Ask.** Besides the usual plan, tell the user which pages go to the cloud, and that the results come back through a branch `audit-part-2` in a GitHub repository of theirs. Ask which one. That push needs their yes, and audit pictures in a public repository can be seen by everyone.
3. **Start the cloud session**, with your tool for cloud sessions or by giving the user this text for claude.ai/code:
   > Install the skill from github.com/aliyaan2618/all-in-one-ui-ux-audit. In its `scripts` folder run `npm install && npx playwright install --with-deps chromium firefox webkit`. Then run `node audit.mjs <cloud pages> --out part-2 --approved --external-links --part measure` and `node merge.mjs --pack part-2 part-2-small`. Commit only the folder `part-2-small` to a new branch `audit-part-2` and push it. Judge nothing and change nothing else. If a download or the site is blocked, say so and stop.
4. **Measure here** at the same time: `node scripts/audit.mjs <own pages> --out <report-dir> --approved --external-links --part measure`.
5. **Put both together** when the cloud is done: fetch the branch, then
   ```bash
   node scripts/merge.mjs <report-dir> <folder part-2-small>
   node scripts/audit.mjs <all pages> --out <report-dir> --approved --part finish
   ```
   The report then covers all pages. Pages from the cloud have `"judged": false`. Their load speed was measured on another computer, so do not compare it with the pages measured here.
6. Ask whether to delete the branch.
