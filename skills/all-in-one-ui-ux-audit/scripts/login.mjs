#!/usr/bin/env node
// Open a visible browser, let the user sign in by hand, and save the session for capture.mjs --storage-state.
// The password is typed by the user and never passes through the agent.
import { chromium } from 'playwright';

const [url, file = 'auth-state.json'] = process.argv.slice(2);
if (!url) {
  console.error('usage: login.mjs <login-url> [auth-state.json]');
  process.exit(2);
}
const browser = await chromium.launch({ headless: false });
const context = await browser.newContext();
const page = await context.newPage();
await page.goto(url);
console.log('Sign in, then close the tab.');
const save = setInterval(() => context.storageState({ path: file }).catch(() => {}), 1000);
await page.waitForEvent('close', { timeout: 0 });
clearInterval(save);
await context.storageState({ path: file });
await browser.close();
console.log(`Saved ${file}. It holds your session: keep it out of git and delete it after the audit.`);
