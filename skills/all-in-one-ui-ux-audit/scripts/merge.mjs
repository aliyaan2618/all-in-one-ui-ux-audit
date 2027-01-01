#!/usr/bin/env node
// Two computers can each measure a part of a large site. --pack makes the folder of one part small enough to send,
// and merge puts it into the folder of the other part. Then run audit.mjs with --part finish.
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const FILES = ['modes.json', 'probe.json', 'press.json', 'interact.json'];
const read = (dir, name) => (existsSync(join(dir, name)) ? JSON.parse(readFileSync(join(dir, name), 'utf8')) : null);

// Keep the measurements, one wide and one phone picture of each page, and every picture a finding shows.
export function pack(dir, out) {
  const data = read(dir, 'styles.json'), found = read(dir, 'findings.json');
  if (!data || !found) throw new Error(`${dir} holds no measured pages`);
  if (existsSync(out)) throw new Error(`${out} exists already`);
  const main = data.pages[0]?.browser, keep = new Set(found.findings.map((f) => f.screenshot).filter(Boolean));
  for (const p of data.pages) if (p.browser === main && [375, 1440].includes(p.width)) keep.add(p.screenshot);
  for (const name of FILES) for (const m of JSON.stringify(read(dir, name) ?? '').matchAll(/screenshots\/(?:mode|probe|open|form)-[\w-]+\.png/g)) keep.add(m[0]);
  mkdirSync(join(out, 'screenshots'), { recursive: true });
  for (const name of ['styles.json', 'findings.json', 'quality.json', ...FILES]) if (existsSync(join(dir, name))) copyFileSync(join(dir, name), join(out, name));
  let n = 0;
  for (const file of keep) if (existsSync(join(dir, file))) { copyFileSync(join(dir, file), join(out, 'screenshots', basename(file))); n++; }
  return n;
}

export function merge(main, other) {
  const a = read(main, 'styles.json'), b = read(other, 'styles.json');
  if (!a || !b) throw new Error('Both folders need a finished capture');
  const shared = b.urls.filter((u) => a.urls.includes(u));
  if (shared.length) throw new Error(`Both parts hold ${shared.length} of the same pages, e.g. ${shared[0]}`);
  // Each part counts its pages from 1, so the pictures of the second part get new numbers.
  const shift = a.urls.length, PAGE = /((?:chromium|firefox|webkit|mode|probe|open|form)-p)(\d+)(?=[-.])/g, move = (text) => text.replace(PAGE, (_, name, n) => `${name}${Number(n) + shift}`), moved = (name) => { const v = read(other, name); return v && JSON.parse(move(JSON.stringify(v))); };
  const two = moved('styles.json'), by = (list, key) => [...new Map(list.map((x) => [x[key], x])).values()];
  const links = (x, y) => (x && y ? { ...x, checked: x.checked + y.checked, skipped: (x.skipped ?? 0) + (y.skipped ?? 0), broken: by([...x.broken, ...y.broken], 'url'), unverified: by([...x.unverified, ...y.unverified], 'url'), leftOut: [...new Set([...(x.leftOut ?? []), ...(y.leftOut ?? [])])] } : null);
  const order = [...new Set([...a.pages, ...two.pages].map((p) => p.browser))].sort((x, y) => ['chromium', 'firefox', 'webkit'].indexOf(x) - ['chromium', 'firefox', 'webkit'].indexOf(y));
  const data = {
    ...a, capturedAt: [a.capturedAt, b.capturedAt].sort()[0], urls: [...a.urls, ...b.urls], widths: [...new Set([...a.widths, ...b.widths])].sort((x, y) => x - y), pages: [...a.pages, ...two.pages].sort((x, y) => order.indexOf(x.browser) - order.indexOf(y.browser)),
    // A list that only one part has checked would look complete.
    links: links(a.links, b.links), externalLinks: links(a.externalLinks, b.externalLinks), sites: by([...(a.sites ?? []), ...(b.sites ?? [])], 'origin'), headers: a.headers ?? b.headers, failures: [...a.failures, ...two.failures],
  };
  for (const f of readdirSync(join(other, 'screenshots'))) cpSync(join(other, 'screenshots', f), join(main, 'screenshots', move(f)));
  for (const name of FILES) { const x = read(main, name), y = moved(name); if (x || y) writeFileSync(join(main, name), JSON.stringify([...(x ?? []), ...(y ?? [])], null, 1)); }
  const q = read(main, 'quality.json'), r = read(other, 'quality.json');
  if (q && r) {
    const error = [q.lighthouse.error, r.lighthouse.error].filter(Boolean).join('; ');
    writeFileSync(join(main, 'quality.json'), JSON.stringify({ ...q, at: [q.at, r.at].sort()[0], lighthouse: { rows: [...(q.lighthouse.rows ?? []), ...(r.lighthouse.rows ?? [])], ...(error ? { error } : {}) }, detector: q.detector.error ? r.detector : q.detector }, null, 1));
  }
  writeFileSync(join(main, 'styles.json'), JSON.stringify(data));
  rmSync(join(main, 'findings.json'), { force: true });
  return data.urls.length;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [x, y, z] = process.argv.slice(2);
  try {
    if (x === '--pack' && y && z) console.log(`${z}: ${pack(y, z)} pictures and the measurements`);
    else if (x && y && !x.startsWith('--')) console.log(`${x} now holds ${merge(x, y)} pages. Next: audit.mjs <all urls> --out ${x} --part finish --approved`);
    else { console.error('usage: merge.mjs --pack <report-dir> <small-folder>\n       merge.mjs <report-dir> <small-folder-of-the-other-part>'); process.exit(2); }
  } catch (e) { console.error(e.message); process.exit(1); }
}
