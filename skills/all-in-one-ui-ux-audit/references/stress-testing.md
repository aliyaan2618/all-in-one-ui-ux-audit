# Stress tests

**Every check here is [test-site]: localhost or a test site the user named, with test accounts.** Ask before anything that deletes data.

- **STR-04** Slow network: skeletons appear, spinners end, timeouts offer retry.
- **STR-05** Offline: a clear message and no silent data loss.
- **STR-06** Forced 500 and 429 responses show an error and undo optimistic changes. **[test-site]**
- **STR-07** Back during a request, tab restore and two tabs do not duplicate, lose or contradict data.
- **STR-08** Old values in local storage, or storage blocked by the browser, do not crash the app.
- **STR-09** Extremes: 0 and 1000+ items, 100+ character fields, a 5000 character paste.

Severity: silent loss or corruption is Critical; rejection without a message is High.
