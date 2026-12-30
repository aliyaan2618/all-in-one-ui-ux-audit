import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const skill = new URL('../skills/all-in-one-ui-ux-audit/', import.meta.url);
const read = (path) => readFileSync(new URL(path, skill), 'utf8');
const coverage = readFileSync(new URL('../docs/COVERAGE.md', import.meta.url), 'utf8');
const references = readdirSync(new URL('references/', skill)).map((f) => read(`references/${f}`)).join('\n');
const ids = /\b(?:RSP|CLR|TYP|LAY|CMP|POL|STA|FLW|SCN|STR|FRM|CNT|LNK|CNV|REG|AIT|A11|SRC)-\d\d\b/g;

test('every row has a status', () => {
  const rows = coverage.split('\n').filter((l) => l.startsWith('| ') && !/^\| (Source|Ids) \|/.test(l));
  assert.deepEqual(rows.filter((l) => !/\| (scripted|agent|covered|left out) \|$/.test(l)), []);
});

test('every check id in the coverage table exists in a reference file', () => {
  const defined = new Set(references.match(ids));
  assert.deepEqual([...new Set(coverage.match(ids))].filter((id) => !defined.has(id)), []);
});

test('SKILL.md links every reference file', () => {
  const body = read('SKILL.md');
  assert.deepEqual(readdirSync(new URL('references/', skill)).filter((f) => !body.includes(`references/${f}`)), []);
});
