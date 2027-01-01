// The visual report: one self-contained dashboard page. report.mjs prepares the data; this file only draws it.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ICONS } from './icons.mjs';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const rich = (s) => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>');
const icon = (name, size = 20) => `<svg class="icon" width="${size}" height="${size}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
// Each icon is drawn once and reused, which keeps the file small.
const sprite = () => `<svg hidden>${Object.entries(ICONS).map(([k, d]) => `<symbol id="i-${k}" viewBox="0 -960 960 960"><path d="${d}"/></symbol>`).join('')}</svg>`;
const font = (name) => readFileSync(new URL(`./assets/${name}.woff2`, import.meta.url)).toString('base64');
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

const SEVERITY = { Critical: '#7a1212', High: '#d92d20', Medium: '#a65f00', Low: '#667085' };
// key: [label, icon, color, lighter cell color]. Cells differ in lightness too, so failures stand out without color.
const STATUS = {
  pass: ['Pass', 'pass', '#1f9d63', '#b9e5cd'],
  fail: ['Fail', 'fail', '#d92d20', '#d92d20'],
  skipped: ['Skipped', 'skipped', '#a3a9b3', '#e4e6ea'],
  'not run': ["Couldn't run", 'blocked', '#c97b00', '#eba93b'],
  done: ['Done', 'done', '#2f6fde', '#9dbcf3'],
};
const DEVICE = { phone: 'Phone', tablet: 'Tablet', desktop: 'Desktop' };
const slug = (s) => s.toLowerCase().replace(/[^a-z]+/g, '-');

const CSS = `
:root { color-scheme: light; --ink: #171717; --soft: #5c5c5c; --line: #e6e6e6; --edge: #8c8c8c; --wash: #f7f7f7; --accent: #fa7319; --action: #c2410c; --green: #12734a; --green-bg: #dff5e9; --red: #b42318; --red-bg: #fde5e3; --amber: #8a4b00; --amber-bg: #fdf0d8; --blue: #1f56b8; }
* { box-sizing: border-box; }
html { scroll-padding-top: 24px; }
body { margin: 0; background: #ebebeb; color: var(--ink); font: 15px/1.5 "Inter Numbers", Geist, system-ui, sans-serif; }
h1, h2, h3, p, ul, ol { margin: 0; }
ul, ol { padding: 0; list-style: none; }
a { color: inherit; }
button, input, select { font: inherit; color: inherit; }
a:focus-visible, button:focus-visible, input:focus-visible, select:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
code { padding: 1px 4px; border-radius: 4px; background: #efefef; font: 13px ui-monospace, monospace; overflow-wrap: anywhere; }
.icon { flex: none; fill: currentColor; }
[hidden] { display: none !important; }
.app { display: grid; grid-template-columns: 248px minmax(0, 1fr); width: min(1600px, 100% - 40px); margin: 20px auto; border-radius: 20px; background: #fff; box-shadow: 0 1px 3px rgb(0 0 0 / 0.12); }
.side { position: sticky; top: 0; display: flex; flex-direction: column; gap: 4px; align-self: start; max-height: 100vh; min-height: calc(100vh - 40px); padding: 20px 16px; overflow: auto; }
.brand { display: flex; align-items: center; gap: 12px; margin-bottom: 12px; padding: 0 4px 20px; border-bottom: 1px solid var(--line); }
.brand > span { display: grid; place-items: center; width: 40px; height: 40px; border-radius: 50%; background: var(--action); color: #fff; }
.brand b { display: block; line-height: 1.3; }
.brand small { color: var(--soft); font-size: 13px; }
.side h2 { margin: 12px 8px 4px; color: var(--soft); font-size: 12px; font-weight: 500; letter-spacing: 0.04em; text-transform: uppercase; }
.side a { position: relative; display: flex; align-items: center; gap: 10px; min-height: 40px; padding: 8px 10px; border-radius: 8px; color: #404040; font-weight: 500; text-decoration: none; }
.side a:hover { background: var(--wash); color: var(--ink); }
.side a[aria-current] { background: #f3f3f3; color: var(--ink); }
.side a[aria-current] .icon { color: var(--action); }
.side a[aria-current]::before { content: ""; position: absolute; left: -16px; width: 4px; height: 20px; border-radius: 0 4px 4px 0; background: var(--accent); }
.side a > em { margin-left: auto; color: var(--soft); font-size: 13px; font-style: normal; }
.dot { flex: none; width: 10px; height: 10px; margin: 0 5px; border-radius: 50%; }
.side .foot { margin-top: auto; padding-top: 12px; border-top: 1px solid var(--line); }
main { min-width: 0; padding: 20px 24px 32px; border-left: 1px solid var(--line); }
.top { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; margin-bottom: 20px; }
.top > div { flex: 1 1 320px; min-width: 0; }
h1 { font-size: 20px; font-weight: 600; line-height: 1.3; overflow-wrap: anywhere; }
.top p { color: var(--soft); font-size: 14px; }
.btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 40px; padding: 8px 14px; border: 1px solid var(--edge); border-radius: 10px; background: #fff; font-weight: 500; text-decoration: none; white-space: nowrap; cursor: pointer; }
.btn:hover { border-color: var(--ink); background: #f1f1f1; }
.btn.main { border-color: var(--action); background: var(--action); color: #fff; }
.btn.main:hover { background: #9a3412; border-color: #9a3412; }
.btn[aria-pressed="true"] { border-color: var(--ink); background: var(--ink); color: #fff; }
.btn em { font-style: normal; opacity: 0.8; }
.find { position: relative; }
.find .icon { position: absolute; top: 10px; left: 12px; pointer-events: none; }
.find input { width: 220px; min-height: 40px; padding: 8px 12px 8px 38px; border: 1px solid var(--edge); border-radius: 10px; background: #fff; }
.grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 20px; }
.card { padding: 18px; border: 1px solid var(--line); border-radius: 16px; background: #fff; }
.wide { grid-column: span 2; }
.card > header { display: flex; align-items: start; justify-content: space-between; gap: 12px; margin-bottom: 16px; }
.card h2 { color: var(--soft); font-size: 15px; font-weight: 500; }
.big { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: 28px; font-weight: 600; line-height: 1.25; letter-spacing: -0.01em; }
.badge { padding: 1px 8px; border-radius: 999px; background: var(--green-bg); color: var(--green); font-size: 13px; font-weight: 600; line-height: 20px; letter-spacing: 0; }
.badge.bad { background: var(--red-bg); color: var(--red); } .badge.warn { background: var(--amber-bg); color: var(--amber); }
.points li { display: flex; gap: 8px; padding: 8px 0; border-top: 1px solid var(--line); }
.points .icon { margin-top: 1px; color: var(--soft); }
.bar { display: flex; gap: 2px; height: 10px; margin-bottom: 12px; }
.bar i { min-width: 3px; } .bar i:first-child { border-radius: 4px 0 0 4px; } .bar i:last-child { border-radius: 0 4px 4px 0; }
.lines a, .lines > li > span { display: flex; align-items: center; gap: 8px; min-height: 36px; padding: 4px 6px; border-radius: 8px; text-decoration: none; }
.lines a:hover { background: var(--wash); text-decoration: underline; }
.lines b { margin-left: auto; font-weight: 600; } .lines small { width: 44px; color: var(--soft); font-size: 14px; text-align: right; }
.sev { display: grid; grid-template-columns: 72px 1fr 32px; align-items: center; gap: 12px; min-height: 40px; padding: 4px 6px; border-radius: 8px; text-decoration: none; }
.sev:hover { background: var(--wash); }
.sev i { height: 10px; border-radius: 0 4px 4px 0; } .sev b { text-align: right; }
.note { margin-bottom: 12px; color: var(--soft); font-size: 14px; }
.pages { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 420px), 1fr)); gap: 0 28px; }
.page { display: grid; grid-template-columns: minmax(0, 1fr) 120px 28px; align-items: center; gap: 12px; padding: 8px 6px; border-top: 1px solid var(--line); border-radius: 4px; text-decoration: none; overflow-wrap: anywhere; }
.page:hover { background: var(--wash); } .page small { display: block; color: var(--soft); font-size: 13px; } .page i { height: 10px; border-radius: 0 4px 4px 0; } .page b { text-align: right; }
summary { min-height: 32px; padding: 6px 0; cursor: pointer; text-decoration: underline; } details.where ul { max-height: 160px; overflow: auto; }
.map { display: grid; grid-template-columns: max-content minmax(0, 1fr) max-content; gap: 6px 14px; align-items: center; }
.map > a { font-size: 14px; text-decoration: none; } .map > a:hover { text-decoration: underline; }
.map > span { color: var(--soft); font-size: 13px; text-align: right; }
.map > span.bad { color: var(--red); font-weight: 600; }
.cells { display: flex; flex-wrap: wrap; gap: 2px; }
.cells a { width: 14px; height: 14px; border-radius: 3px; } .cells a:hover { outline: 2px solid var(--ink); }
.key { display: flex; flex-wrap: wrap; gap: 4px 16px; margin-top: 16px; padding-top: 12px; border-top: 1px solid var(--line); color: var(--soft); font-size: 14px; }
.key span { display: flex; align-items: center; gap: 6px; } .key i { width: 12px; height: 12px; border-radius: 3px; }
.first li + li { border-top: 1px solid var(--line); }
.first a { display: flex; gap: 10px; padding: 12px 4px; text-decoration: none; } .first a:hover b { text-decoration: underline; }
.first b { display: block; font-weight: 600; line-height: 1.35; } .first small { color: var(--soft); font-size: 14px; }
.first .icon { margin: 2px 0 0 auto; color: var(--soft); }
.first i { flex: none; width: 4px; border-radius: 4px; }
.todo { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 280px), 1fr)); gap: 0 24px; }
.todo li { padding: 12px 0; border-top: 1px solid var(--line); font-size: 14px; }
.todo b { display: flex; gap: 6px; margin-bottom: 2px; font-size: 15px; font-weight: 600; } .todo b .icon { color: #c97b00; }
.todo p { color: var(--soft); } .todo p strong { color: var(--ink); font-weight: 600; }
.view > h2 { margin: 0 0 12px; font-size: 24px; font-weight: 600; line-height: 1.25; }
.view + .view { margin-top: 48px; } .js .view + .view { margin-top: 0; }
.tools { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; }
.tools select { min-height: 40px; padding: 8px 12px; border: 1px solid var(--edge); border-radius: 10px; background: #fff; }
.shown { margin-bottom: 12px; color: var(--soft); font-size: 14px; }
.cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 340px), 1fr)); gap: 20px; align-items: start; }
.finding { overflow: hidden; border: 1px solid var(--line); border-radius: 16px; background: #fff; }
.finding:target, .row:target { box-shadow: 0 0 0 3px var(--accent); }
.finding.solved { border-color: #1f9d63; }
.shot { display: block; border-bottom: 1px solid var(--line); background: #efefef; } .shot svg { display: block; width: 100%; height: auto; }
.pair { display: grid; grid-template-columns: 1fr 1fr; gap: 2px; } .pair span { display: block; padding: 4px 12px; font-size: 14px; font-weight: 600; }
.body { display: grid; gap: 12px; padding: 18px; }
.tags { display: flex; flex-wrap: wrap; gap: 8px; }
.tag { display: inline-flex; align-items: center; gap: 4px; padding: 2px 8px; border-radius: 999px; background: #efefef; font-size: 13px; font-weight: 600; } .tag.ok { background: var(--green-bg); color: var(--green); }
.finding h3 { font-size: 17px; font-weight: 600; line-height: 1.35; }
.fix { display: flex; gap: 8px; padding: 10px 12px; border-radius: 10px; background: var(--green-bg); } .fix .icon { margin-top: 1px; color: var(--green); }
.caught { font-size: 14px; } .caught b { font-weight: 600; } .caught a { color: var(--blue); }
.links { display: flex; flex-wrap: wrap; gap: 8px; }
.links .btn { min-height: 36px; padding: 6px 10px; font-size: 14px; white-space: normal; overflow-wrap: anywhere; }
.where { color: var(--soft); font-size: 13px; }
.area { margin-bottom: 16px; overflow: hidden; border: 1px solid var(--line); border-radius: 16px; }
.area h3 { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px 16px; padding: 14px 18px; font-size: 16px; font-weight: 600; } .area h3 span { color: var(--soft); font-size: 14px; font-weight: 400; }
.row { display: grid; grid-template-columns: 124px minmax(0, 1fr) minmax(0, 1fr); gap: 16px; padding: 10px 18px; border-top: 1px solid var(--line); }
.row:target { position: relative; }
.state { display: flex; gap: 6px; font-weight: 600; } .state .icon { margin-top: 1px; }
.pass .state { color: var(--green); } .fail .state { color: var(--red); } .not-run .state { color: var(--amber); } .skipped .state { color: var(--soft); } .done .state { color: var(--blue); }
.row.fail { background: #fff6f5; } .row.not-run { background: #fffaf0; }
.why { color: var(--soft); } .why b { color: var(--ink); font-weight: 600; } .why a { color: var(--blue); }
#markdown pre { margin: 0; padding: 18px; overflow: auto; max-height: calc(100vh - 220px); border: 1px solid var(--line); border-radius: 16px; background: var(--wash); font: 13px/1.6 ui-monospace, monospace; white-space: pre-wrap; overflow-wrap: anywhere; }
.side::-webkit-scrollbar, #markdown pre::-webkit-scrollbar { width: 4px; height: 4px; }
.side::-webkit-scrollbar-thumb, #markdown pre::-webkit-scrollbar-thumb { border-radius: 4px; background: #c9c9c9; }
.side:hover::-webkit-scrollbar-thumb, #markdown pre:hover::-webkit-scrollbar-thumb { background: #8c8c8c; }
@supports not selector(::-webkit-scrollbar) { .side, #markdown pre { scrollbar-width: thin; scrollbar-color: #b5b5b5 transparent; } }
#tip { position: fixed; z-index: 9; max-width: 280px; padding: 8px 12px; border-radius: 8px; background: var(--ink); color: #fff; font-size: 13px; pointer-events: none; }
@media (max-width: 1180px) { .grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 860px) {
  .app { grid-template-columns: minmax(0, 1fr); width: 100%; margin: 0; border-radius: 0; }
  .side { position: static; min-height: 0; } main { padding: 16px; border-left: 0; }
  .grid, .row, .map { grid-template-columns: minmax(0, 1fr); } .wide { grid-column: auto; } .row { gap: 4px; }
  .find, .find input { width: 100%; }
}
@media print { body { background: #fff; } .app { display: block; width: 100%; margin: 0; box-shadow: none; } .side, .tools, .find, .top .btn { display: none; } .view { display: block !important; } #markdown { display: none !important; } .finding, .row, .card { break-inside: avoid; } }
`;

const SCRIPT = `
document.documentElement.classList.add('js');
const all = (s, from = document) => [...from.querySelectorAll(s)];
const views = all('.view'), nav = all('.side a[data-go]'), search = document.querySelector('#search'), area = document.querySelector('#area'), page = document.querySelector('#page');
const state = { findings: 'all', tests: 'all', device: 'all', kind: 'all' };
const sets = { findings: all('.finding'), tests: all('.row') };
const apply = () => {
  const q = search.value.trim().toLowerCase();
  for (const kind of ['findings', 'tests']) {
    let n = 0;
    for (const el of sets[kind]) {
      const keep = (state[kind] === 'all' || el.dataset.keys.split(' ').includes(state[kind])) && (!q || el.textContent.toLowerCase().includes(q)) && (kind === 'tests' || state.kind === 'all' || el.dataset.kinds.split(' ').includes(state.kind)) && (kind === 'tests' || state.device === 'all' || el.dataset.devices.split(' ').includes(state.device)) && (kind === 'findings' ? !page || page.value === 'all' || el.dataset.pages.split('|').some((p) => p === page.value || p === 'all pages') : area.value === 'all' || el.dataset.area === area.value);
      el.hidden = !keep;
      if (keep) n++;
    }
    for (const b of all('#filter-' + kind + ' button')) b.setAttribute('aria-pressed', String(b.dataset.show === state[kind]));
    document.querySelector('#shown-' + kind).textContent = n + ' of ' + sets[kind].length + ' shown';
  }
  for (const [k, list] of extra) for (const b of list) b.setAttribute('aria-pressed', String(b.dataset.show === state[k]));
  for (const a of all('.area')) a.hidden = !a.querySelector('.row:not([hidden])');
};
for (const kind of ['findings', 'tests']) for (const b of all('#filter-' + kind + ' button')) b.addEventListener('click', () => { state[kind] = b.dataset.show; apply(); });
const extra = ['device', 'kind'].map((k) => [k, all('#filter-' + k + ' button')]);
for (const [k, list] of extra) for (const b of list) b.addEventListener('click', () => { state[k] = b.dataset.show; apply(); });
area.addEventListener('change', apply);
page?.addEventListener('change', apply);
search.addEventListener('input', () => { if (search.value && !state[current]) { const text = search.value; history.pushState(null, '', '#findings'); route(); search.value = text; search.focus(); } apply(); });
let current = 'overview';
const go = (name) => {
  current = name;
  for (const v of views) v.hidden = v.id !== name;
};
// Addresses: #overview, #findings, #findings/page/%2Fpricing, #markdown, #findings/High, #tests/fail, #tests/area/color, #finding-3, #test-A11-02.
const route = () => {
  const hash = decodeURIComponent(location.hash.slice(1)) || 'overview';
  const target = document.getElementById(hash), [name, a, b] = hash.split('/');
  if (target?.matches('.finding, .row')) {
    const kind = target.matches('.finding') ? 'findings' : 'tests';
    state[kind] = state.device = state.kind = 'all'; area.value = 'all'; search.value = ''; if (page) page.value = 'all';
    go(kind); apply(); target.scrollIntoView();
  } else if (['overview', 'findings', 'tests', 'markdown'].includes(name)) {
    if (state[name]) { state[name] = a && !['area', 'page'].includes(a) ? a : 'all'; area.value = a === 'area' ? b : 'all'; if (page) page.value = a === 'page' ? decodeURIComponent(location.hash.split('/').slice(2).join('/')) : 'all'; }
    go(name); apply(); scrollTo(0, 0);
  }
  const at = name + (a ? '/' + a : '');
  const best = nav.find((l) => l.dataset.go === at) ?? nav.find((l) => l.dataset.go === current);
  for (const l of nav) l === best ? l.setAttribute('aria-current', 'page') : l.removeAttribute('aria-current');
};
addEventListener('hashchange', route);
// The browser jumps to the address's section after loading, below the top bar. Set the position again once it has.
addEventListener('load', () => requestAnimationFrame(route));
const copy = document.querySelector('#copy'), source = document.querySelector('#markdown pre');
copy.addEventListener('click', async () => {
  const label = copy.querySelector('span');
  try { await navigator.clipboard.writeText(source.textContent); label.textContent = 'Copied'; } catch { getSelection().selectAllChildren(source); label.textContent = 'Selected, press Ctrl+C'; }
  setTimeout(() => { label.textContent = 'Copy'; }, 2000);
});
const tip = document.querySelector('#tip');
document.querySelector('.map').addEventListener('pointermove', (e) => {
  const cell = e.target.closest('.cells a');
  tip.hidden = !cell;
  if (!cell) return;
  tip.textContent = cell.dataset.tip;
  tip.style.left = Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8) + 'px';
  tip.style.top = Math.min(e.clientY + 14, innerHeight - tip.offsetHeight - 8) + 'px';
});
document.querySelector('.map').addEventListener('pointerleave', () => { tip.hidden = true; });
route();
`;

function pngSize(dir, file) {
  try {
    const b = readFileSync(join(dir, file));
    return [b.readUInt32BE(16), b.readUInt32BE(20)];
  } catch { return [1440, 900]; }
}

// A 16:10 crop around the marked boxes, so the problem is visible without opening the full screenshot.
export function cropAround(boxes, [w, h]) {
  if (!boxes.length) return [0, 0, w, Math.min(h, w * 0.625)];
  const x1 = Math.min(...boxes.map((b) => b[0])), y1 = Math.min(...boxes.map((b) => b[1]));
  const x2 = Math.max(...boxes.map((b) => b[0] + b[2])), y2 = Math.max(...boxes.map((b) => b[1] + b[3]));
  const width = Math.min(w, h * 1.6, Math.max((x2 - x1) * 1.3, (y2 - y1) * 1.3 * 1.6, Math.min(w, 560))), height = width / 1.6;
  const fit = (mid, size, max) => Math.max(0, Math.min(mid - size / 2, max - size));
  return [fit((x1 + x2) / 2, width, w), fit((y1 + y2) / 2, height, h), width, height].map(Math.floor);
}

function shot(s, f, dir, color, kind = 'Screenshot') {
  const [w, h] = pngSize(dir, s.file), crop = cropAround(s.boxes, [w, h]), line = Math.max(2, Math.round(crop[2] / 160));
  const src = esc(encodeURI(s.file)), name = esc(`${kind} for finding ${f.id}: ${f.title}`);
  return `<a class="shot" href="${src}"><svg viewBox="${crop.join(' ')}" role="img" aria-label="${name}"><image href="${src}" width="${w}" height="${h}"/>${s.boxes.map((b) => `<rect x="${b[0]}" y="${b[1]}" width="${b[2]}" height="${b[3]}" rx="${line * 2}" fill="none" stroke="${color}" stroke-width="${line}"/>`).join('')}</svg></a>`;
}

function finding(f, dir, kinds) {
  const { shots: before, after } = f;
  const image = before.length && after.length
    ? `<div class="pair"><div><span>Before</span>${shot(before[0], f, dir, '#d92d20', 'Before screenshot')}</div><div><span>After</span>${shot(after[0], f, dir, '#1f9d63', 'After screenshot')}</div></div>`
    : before.map((s) => shot(s, f, dir, '#d92d20')).join('');
  return `<article class="finding${f.solved ? ' solved' : ''}" id="${f.anchor}" data-keys="${f.solved ? 'solved' : `open ${f.severity}`}" data-pages="${esc(f.pages.join('|'))}" data-devices="${f.devices.join(' ')}" data-kinds="${f.kinds.join(' ')}">
${image}<div class="body"><div class="tags"><span class="tag" style="background:${SEVERITY[f.severity]};color:#fff">${f.severity}</span>${f.solved ? `<span class="tag ok">${icon('pass', 16)}Solved</span>` : `<span class="tag">${icon('open', 16)}Open</span>`}${f.kinds.slice(0, 2).map((k) => `<span class="tag">${esc(kinds[k])}</span>`).join('')}${f.devices.length < 3 ? f.devices.map((d) => `<span class="tag">${icon(d, 16)}${DEVICE[d]}</span>`).join('') : `<span class="tag">${['phone', 'tablet', 'desktop'].map((d) => icon(d, 16)).join('')}All devices</span>`}</div>
<h3>${esc(f.id)}. ${rich(f.title)}</h3><p>${rich(f.evidence)}</p>
<p class="fix">${icon(f.solved ? 'pass' : 'build', 20)}<span><b>${f.solved ? 'Rechecked:' : 'Fix:'}</b> ${rich(f.solved ? f.solvedBy : f.fix)}</span></p>
<p class="caught"><b>Caught by:</b> ${f.caught.map((t) => `<a href="#test-${t.id}">${rich(t.name)}</a>`).join(', ')}</p>
<div class="links">${f.links.map((l) => `<a class="btn" href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label)}${icon('external', 16)}</a>`).join('')}</div>
${f.where ? `<p class="where">${rich(f.where)}</p>` : ''}${f.pages.length > 3 ? `<details class="where"><summary>Show the ${f.pages.length} pages</summary><ul>${f.pages.map((p) => `<li>${esc(p)}</li>`).join('')}</ul></details>` : ''}</div></article>`;
}

function testRow(t) {
  const [label, name] = STATUS[t.status], to = (f) => `<a href="#${f.anchor}">${esc(f.id)}. ${rich(f.title)}</a>`;
  const why = t.status === 'fail' ? t.found.map(to).join('<br>')
    : ['pass', 'done'].includes(t.status) ? `${rich(t.note)}${t.found ? `: ${t.found.map(to).join(', ')}` : ''}`
      : `${t.partial ? `<b>Partly run:</b> ${rich(t.note)}<br>` : ''}${rich(t.why)}${t.how ? `<br><b>To run it:</b> ${rich(t.how)}` : ''}`;
  return `<li id="test-${t.id}" class="row ${slug(t.status)}" data-keys="${slug(t.status)}" data-area="${slug(t.area)}"><span class="state">${icon(name)}${label}</span><span>${rich(t.name)}</span><span class="why">${why}</span></li>`;
}

export function render(m, dir) {
  const { rows, findings, verdict } = m, total = findings.length, solved = findings.filter((f) => f.solved).length;
  const counts = Object.keys(STATUS).map((k) => [k, rows.filter((t) => t.status === k).length]).filter(([, n]) => n);
  const severities = Object.keys(SEVERITY).filter((s) => findings.some((f) => f.severity === s)).map((s) => [s, findings.filter((f) => f.severity === s && !f.solved).length]);
  const most = Math.max(1, ...severities.map(([, n]) => n)), areas = [...new Set(rows.map((t) => t.area))], blocked = rows.filter((t) => t.status === 'not run');
  const serious = findings.filter((f) => ['Critical', 'High'].includes(f.severity) && !f.solved).length, worst = severities.find(([, n]) => n)?.[0];
  const many = m.pages.length > 1;
  // Pages of one type with the same findings share a row, so 25 equal product pages do not hide the one that breaks.
  const sets = new Map();
  for (const p of m.pages) {
    const own = findings.filter((f) => !f.solved && f.pages.includes(p.path)), key = `${p.type}|${own.map((f) => f.id)}`;
    if (!sets.has(key)) sets.set(key, { path: p.path, type: p.type, pages: 0, judged: 0, own: own.length, worst: Math.min(9, ...own.map((f) => Object.keys(SEVERITY).indexOf(f.severity))) });
    const set = sets.get(key);
    set.pages++;
    if (p.judged) set.judged++;
  }
  const perPage = [...sets.values()].sort((x, y) => x.worst - y.worst || y.own - x.own);
  const everywhere = findings.filter((f) => !f.solved && f.pages.includes('all pages')).length, peak = Math.max(1, ...perPage.map((p) => p.own));
  const pageRow = (p) => `<a class="page" href="#findings/page/${encodeURIComponent(p.path)}"><span>${esc(p.path)}${p.pages > 1 ? ` and ${p.pages - 1} more` : ''}<small>${esc(p.type)} · ${p.judged ? (p.pages > 1 ? `${p.judged} of ${p.pages} judged in full` : 'judged in full') : 'measured by scripts'}</small></span><i style="width:${(p.own / peak) * 100}%;background:${Object.values(SEVERITY)[p.worst] ?? '#1f9d63'}"></i><b>${p.own}</b></a>`;
  const mood = verdict === 'Pass' ? '' : verdict === 'Fail' ? ' bad' : ' warn';
  const count = (n) => counts.find(([k]) => k === n)?.[1] ?? 0;
  const pressed = (list, id, label, extra = '') => `<div class="tools" id="${id}" role="group" aria-label="${label}">${list.map(([k, name, n, ic], i) => `<button type="button" class="btn" data-show="${k}" aria-pressed="${i === 0}">${ic}${name} <em>${n}</em></button>`).join('')}${extra}</div>`;
  const dot = (c) => `<i class="dot" style="background:${c}"></i>`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${esc(m.title)}</title>
<style>@font-face { font-family: Geist; src: url(data:font/woff2;base64,${font('geist')}) format("woff2"); font-weight: 100 900; font-display: swap; }
@font-face { font-family: "Inter Numbers"; src: url(data:font/woff2;base64,${font('inter-numbers')}) format("woff2"); font-weight: 100 900; font-display: swap; unicode-range: U+25, U+2B, U+30-39; }
${CSS}</style>
</head>
<body>
${sprite()}
<div class="app">
<nav class="side" aria-label="Report">
<div class="brand"><span>${icon('check', 24)}</span><p><b>UI/UX audit</b><small>${esc(m.date)}</small></p></div>
<h2>Report</h2>
<a href="#overview" data-go="overview" aria-current="page">${icon('dashboard')}Overview</a>
<a href="#findings" data-go="findings">${icon('bug')}Findings<em>${total}</em></a>
<a href="#tests" data-go="tests">${icon('tests')}All tests<em>${rows.length}</em></a>
${total ? `<h2>Open by severity</h2>${severities.map(([s, n]) => `<a href="#findings/${s}" data-go="findings/${s}">${dot(SEVERITY[s])}${s}<em>${n}</em></a>`).join('')}` : ''}
<h2>Tests by result</h2>
${counts.map(([k, n]) => `<a href="#tests/${slug(k)}" data-go="tests/${slug(k)}">${dot(STATUS[k][2])}${STATUS[k][0]}<em>${n}</em></a>`).join('\n')}
<div class="foot">${m.site ? `<a href="${esc(m.site)}">${icon('web')}Audited page</a>` : ''}</div>
</nav>
<main>
<div class="top"><div><h1>${esc(m.title)}</h1><p>${rich(m.build)}</p></div>
<label class="find">${icon('search')}<input id="search" type="search" placeholder="Search the report" aria-label="Search findings and tests"></label>
<a class="btn" href="#markdown">${icon('markdown')}View Markdown</a>
${worst ? `<a class="btn main" href="#findings/${worst}">See ${plural(severities.find(([s]) => s === worst)[1], `${worst} finding`)}${icon('next')}</a>` : ''}</div>

<section class="view" id="overview" aria-label="Overview"><div class="grid">
<section class="card"><header><div><h2>Verdict</h2><p class="big">${verdict}${serious ? `<span class="badge bad">${serious} serious</span>` : `<span class="badge${mood}">${plural(total - solved, 'open finding')}</span>`}</p></div></header>
<ul class="points">${m.summary.map((s) => `<li>${icon('next')}<span>${rich(s)}</span></li>`).join('')}</ul></section>
<section class="card"><header><div><h2>Tests</h2><p class="big">${rows.length}<span class="badge">${count('pass')} passed</span></p></div><a class="btn" href="#tests">View all</a></header>
<div class="bar" aria-hidden="true">${counts.map(([k, n]) => `<i style="flex:${n};background:${STATUS[k][2]}"></i>`).join('')}</div>
<ul class="lines">${counts.map(([k, n]) => `<li><a href="#tests/${slug(k)}">${dot(STATUS[k][2])}${STATUS[k][0]}<b>${n}</b><small>${Math.round((n / rows.length) * 100)}%</small></a></li>`).join('')}</ul>${m.basis?.length ? `<p class="where">Passes: ${m.basis.map(([text, n]) => `${n} ${esc(text)}`).join(', ')}</p>` : ''}</section>
<section class="card"><header><div><h2>Findings solved</h2><p class="big">${solved} of ${total}<span class="badge${total - solved ? ' bad' : ''}">${total - solved} open</span></p></div><a class="btn" href="#findings">View all</a></header>
<div class="bar" role="img" aria-label="${solved} of ${total} findings solved"><i style="flex:${solved};background:#1f9d63;min-width:0"></i><i style="flex:${Math.max(total - solved, total ? 0 : 1)};background:#e4e6ea;min-width:0"></i></div>
${severities.map(([s, n]) => `<a class="sev" href="#findings/${s}"><span>${s}</span><i style="width:${(n / most) * 100}%;background:${SEVERITY[s]}"></i><b>${n}</b></a>`).join('')}</section>
<section class="card wide"><header><div><h2>Every test by area</h2><p class="big">${count('fail')} failed<span class="badge bad">${areas.filter((a) => rows.some((t) => t.area === a && t.status === 'fail')).length} of ${areas.length} areas</span></p></div></header>
<div class="map">${areas.map((a) => { const own = rows.filter((t) => t.area === a), bad = own.filter((t) => t.status === 'fail').length, order = Object.keys(STATUS); return `<a href="#tests/area/${slug(a)}">${esc(a)}</a><div class="cells" aria-hidden="true">${[...own].sort((x, y) => (y.status === 'fail') - (x.status === 'fail') || order.indexOf(x.status) - order.indexOf(y.status)).map((t) => `<a href="#test-${t.id}" tabindex="-1" style="background:${STATUS[t.status][3]}" data-tip="${esc(`${STATUS[t.status][0]}: ${t.name.replace(/`/g, '')}`)}"></a>`).join('')}</div><span${bad ? ' class="bad"' : ''}>${bad ? `${bad} failed` : 'None failed'}</span>`; }).join('\n')}</div>
<div class="key">${counts.map(([k]) => `<span><i style="background:${STATUS[k][3]}"></i>${STATUS[k][0]}</span>`).join('')}</div></section>
<section class="card"><header><div><h2>Fix first</h2><p class="big">Top ${m.top.length}</p></div></header>
<ol class="first">${m.top.map((f) => `<li><a href="#${f.anchor}"><i style="background:${SEVERITY[f.severity]}"></i><span><b>${rich(f.title)}</b><small>${f.solved ? 'Solved' : f.severity} · ${rich(f.fix)}</small></span>${icon('next')}</a></li>`).join('')}</ol></section>
${many ? `<section class="card" style="grid-column:1 / -1"><header><div><h2>Pages</h2><p class="big">${m.pages.length}<span class="badge">${m.pages.filter((p) => p.judged).length} judged in full</span>${everywhere ? `<span class="badge warn">${plural(everywhere, 'finding')} on every page</span>` : ''}</p></div></header>
<p class="note">Open findings that are not on every page. Pages with the same findings share a row. Click one to see all of its findings.</p>
<div class="pages">${perPage.slice(0, 12).map(pageRow).join('')}</div>${perPage.length > 12 ? `<details><summary>Show ${perPage.length - 12} more</summary><div class="pages">${perPage.slice(12).map(pageRow).join('')}</div></details>` : ''}</section>` : ''}
${blocked.length ? `<section class="card" style="grid-column:1 / -1"><header><div><h2>Couldn't run</h2><p class="big">${plural(blocked.length, 'test')}<span class="badge warn">needs you, a device or a live site</span></p></div><a class="btn" href="#tests/not-run">View all</a></header>
<ul class="todo">${blocked.map((t) => `<li><b>${icon('blocked')}<span>${rich(t.name)}</span></b><p>${rich(t.why)}</p>${t.how ? `<p><strong>To run it:</strong> ${rich(t.how)}</p>` : ''}</li>`).join('')}</ul></section>` : ''}
</div></section>

<section class="view" id="findings" aria-label="Findings"><h2>Findings</h2>
${pressed([['all', 'All', total, ''], ...severities.map(([s, n]) => [s, s, n, dot(SEVERITY[s])]), ...(solved ? [['solved', 'Solved', solved, icon('pass', 18)]] : [])], 'filter-findings', 'Filter findings', many ? `<select id="page" aria-label="Page"><option value="all">All pages</option>${m.pages.map((p) => `<option value="${esc(p.path)}">${esc(p.path)}</option>`).join('')}</select>` : '')}
${pressed([['all', 'All devices', total, ''], ...Object.entries(DEVICE).map(([k, name]) => [k, name, findings.filter((f) => f.devices.includes(k)).length, icon(k, 18)])], 'filter-device', 'Filter findings by device')}
${pressed([['all', 'All issues', total, ''], ...Object.entries(m.kinds).map(([k, name]) => [k, name, findings.filter((f) => f.kinds.includes(k)).length, '']).filter(([, , n]) => n)], 'filter-kind', 'Filter findings by kind of issue')}
<p class="shown" id="shown-findings" role="status">${total} of ${total} shown</p>
<div class="cards">${findings.map((f) => finding(f, dir, m.kinds)).join('\n')}</div></section>

<section class="view" id="tests" aria-label="All tests"><h2>All ${rows.length} tests</h2>
${pressed([['all', 'All', rows.length, ''], ...counts.map(([k, n]) => [slug(k), STATUS[k][0], n, icon(STATUS[k][1], 18)])], 'filter-tests', 'Filter tests', `<select id="area" aria-label="Area"><option value="all">All areas</option>${areas.map((a) => `<option value="${slug(a)}">${esc(a)}</option>`).join('')}</select>`)}
<p class="shown" id="shown-tests" role="status">${rows.length} of ${rows.length} shown</p>
${areas.map((a) => { const own = rows.filter((t) => t.area === a); return `<section class="area"><h3>${esc(a)}<span>${counts.map(([k]) => [k, own.filter((t) => t.status === k).length]).filter(([, n]) => n).map(([k, n]) => `${n} ${STATUS[k][0].toLowerCase()}`).join(' · ')}</span></h3><ul>${own.map(testRow).join('')}</ul></section>`; }).join('\n')}</section>

<section class="view" id="markdown" aria-label="Markdown"><h2>Markdown</h2>
<div class="tools"><button type="button" class="btn" id="copy">${icon('copy', 18)}<span role="status">Copy</span></button><a class="btn" href="report.md" download>${icon('external', 18)}Download report.md</a></div>
<pre tabindex="0" aria-label="Markdown source">${esc(m.markdown)}</pre></section>
</main>
</div>
<div id="tip" hidden></div>
<script>${SCRIPT}</script>
</body>
</html>
`;
}
