# Stress tests

**Every check here is [test-site]: localhost or a test site the user named, with test accounts.** Ask before anything that deletes data.

- **STR-01** Smoke every control with `scripts/press.mjs`: press it and confirm a request or a visible change. Nothing happening is a bug.
- **STR-02** Double click and rapid repeat create one result.
- **STR-03** Fast typing, blur and quick navigation show no stale data.
- **STR-04** Slow network: skeletons appear, spinners end, timeouts offer retry.
- **STR-05** Offline: a clear message and no silent data loss.
- **STR-06** Forced 500 and 429 responses show an error and undo optimistic changes.
- **STR-07** Back during a request, tab restore and two tabs do not duplicate, lose or contradict data.
- **STR-08** Old values in local storage, or storage blocked by the browser, do not crash the app.
- **STR-09** Extremes: 0 and 1000+ items, 100+ character fields, a 5000 character paste.
- **STR-10** Real-world input: apostrophes, accents, CJK, right-to-left, emoji, plus-addressed email, international phones and addresses, locale number formats, 29 February, 31 April. Markup-like text such as `<b>x</b>` must show as text.
- **STR-11** Files: huge image, large PDF, accented filename, HEIC, empty file, wrong type.

Severity: silent loss or corruption is Critical; rejection without a message is High.
