#!/usr/bin/env node
// Compare two capture folders: changed pixels per screenshot, and new or fixed findings.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';

const pad = (image, width, height) => {
  const out = new PNG({ width, height });
  PNG.bitblt(image, out, 0, 0, image.width, image.height, 0, 0);
  return out;
};

export function compareImages(beforeFile, afterFile, diffFile) {
  const a = PNG.sync.read(readFileSync(beforeFile)), b = PNG.sync.read(readFileSync(afterFile));
  const width = Math.max(a.width, b.width), height = Math.max(a.height, b.height);
  const diff = new PNG({ width, height });
  const changed = pixelmatch(pad(a, width, height).data, pad(b, width, height).data, diff.data, width, height, { threshold: 0.1 });
  if (changed) writeFileSync(diffFile, PNG.sync.write(diff));
  return { percent: Math.round((changed / (width * height)) * 10000) / 100, changed, sizeChanged: a.width !== b.width || a.height !== b.height };
}

const findingKeys = (dir) => {
  const file = join(dir, 'findings.json');
  return existsSync(file) ? new Set(JSON.parse(readFileSync(file, 'utf8')).findings.map((f) => `${f.severity} ${f.rule} ${f.page}`)) : null;
};

export function compare(before, after, out) {
  mkdirSync(out, { recursive: true });
  const names = (dir) => new Set(readdirSync(join(dir, 'screenshots')).filter((f) => f.endsWith('.png')));
  const a = names(before), b = names(after);
  const shots = [...a].filter((n) => b.has(n)).map((n) => ({ name: n, ...compareImages(join(before, 'screenshots', n), join(after, 'screenshots', n), join(out, n)) }));
  const x = findingKeys(before), y = findingKeys(after);
  return {
    shots: shots.sort((p, q) => q.percent - p.percent),
    removed: [...a].filter((n) => !b.has(n)), added: [...b].filter((n) => !a.has(n)),
    newFindings: x && y ? [...y].filter((k) => !x.has(k)) : null,
    fixedFindings: x && y ? [...x].filter((k) => !y.has(k)) : null,
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [before, after, out = 'audit-report/diff'] = process.argv.slice(2);
  if (!before || !after) {
    console.error('usage: compare.mjs <baseline-dir> <new-dir> [out-dir]');
    process.exit(2);
  }
  const result = compare(before, after, out);
  writeFileSync(join(out, 'compare.json'), JSON.stringify(result, null, 2));
  for (const s of result.shots) console.log(`${s.percent}%\t${s.name}${s.sizeChanged ? '\t(size changed)' : ''}`);
  for (const f of result.newFindings ?? []) console.log(`new\t${f}`);
  for (const f of result.fixedFindings ?? []) console.log(`fixed\t${f}`);
}
