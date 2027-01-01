# Forms

Script rules: `paste-blocked`, `field-without-label`, `wrong-input-type`, `no-autocomplete`. Inspect markup on any site. Submitting is **[test-site]**.

When a form would reach a real service, do not skip it. Intercept its request in Playwright (`page.route`) and answer with a test success, a 500 and a slow reply. That covers the tests below, and `STA-04`, `STA-08` and `STR-06`, without sending anything. Only the real delivery then needs the user's OK.

```js
let reply = { status: 200, body: { success: true } }, sent = 0; // match the shape the page expects
await page.route('**/api/newsletter', async (route) => {
  sent++;
  await new Promise((ok) => setTimeout(ok, 1500)); // slow enough to see the loading state
  await route.fulfill({ status: reply.status, contentType: 'application/json', body: JSON.stringify(reply.body) });
});
// Then: submit empty, invalid, valid, twice quickly; set reply.status to 500 and 429 and submit again.
```

- **FRM-02** Required fields and formats are explained before typing.
- **FRM-03** Correct `type`, `inputmode` and `autocomplete`; 16px text so phones do not zoom.
- **FRM-05** Tab order follows the form; Enter submits.
- **FRM-07** Each empty or invalid field shows its own message next to it, saying how to fix it, linked with `aria-describedby`; focus moves to the first. **[test-site]**
- **FRM-08** Validation runs after leaving a field, not while typing, and clears when fixed. Server messages are shown. **[test-site]**
- **FRM-09** Length limits, whitespace-only input and real-world input are handled: apostrophes, accents, CJK, right-to-left, emoji, plus-addressed email, international phones and addresses, 29 February. Markup-like text such as `<b>x</b>` shows as text. **[test-site]**
- **FRM-11** Multi-step forms keep data when going back and show progress. **[test-site]**
- **FRM-12** Uploads accept valid files and reject wrong ones with a reason: huge image, large PDF, accented filename, HEIC, empty file, wrong type. Drag and drop works where offered. **[test-site]**
- **FRM-14** Public forms have spam protection that is usable without solving puzzles.
