// Questions only the picture can answer: is the text readable on this photo, did focus change anything, did this part of the page change.
import { PNG } from 'pngjs';

export const decode = (buffer) => PNG.sync.read(buffer);
const linear = Array.from({ length: 256 }, (_, n) => { const v = n / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
const light = (r, g, b) => 0.2126 * linear[r] + 0.7152 * linear[g] + 0.0722 * linear[b];
export const ratio = (a, b) => { const x = light(...a), y = light(...b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const mix = (fg, bg, alpha) => fg.map((n, i) => Math.round(n * alpha + bg[i] * (1 - alpha)));

// Contrast of a text color on a picture of its background, without the text. The least readable seventh counts, not the average.
// An underline or the edge of a box is less than that, a bright spot in a photo is more.
export function contrastOn(background, [r, g, b, alpha = 1]) {
  const { data, width, height } = background, step = Math.max(1, Math.floor((width * height) / 4000)), all = [];
  for (let i = 0; i < width * height; i += step) { const bg = [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]]; all.push(ratio(mix([r, g, b], bg, alpha), bg)); }
  all.sort((x, y) => x - y);
  return all.length ? Math.round(all[Math.floor(all.length / 7)] * 100) / 100 : null;
}

// How many pixels differ so clearly that a person sees it.
export function visibleChange(a, b, least = 1.25) {
  let n = 0;
  const width = Math.min(a.width, b.width), height = Math.min(a.height, b.height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * a.width + x) * 4, j = (y * b.width + x) * 4;
    if (a.data[i] === b.data[j] && a.data[i + 1] === b.data[j + 1] && a.data[i + 2] === b.data[j + 2]) continue;
    const p = [a.data[i], a.data[i + 1], a.data[i + 2]], q = [b.data[j], b.data[j + 1], b.data[j + 2]];
    if (ratio(p, q) >= least || Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) > 60) n++;
  }
  return n;
}

// The parts of two screenshots that differ, as rows from top to bottom. Small squares are compared one by one: on a long page
// a new button is far less than a thousandth of the picture. Boxes in `skip` move by themselves and are left out.
export function changedParts(a, b, skip = [], tile = 40) {
  const width = Math.max(a.width, b.width), height = Math.max(a.height, b.height), rows = [];
  const inside = (x, y) => skip.some(([l, t, w, h]) => x < l + w && x + tile > l && y < t + h && y + tile > t);
  for (let ty = 0; ty < height; ty += tile) {
    let from = null, to = null;
    for (let tx = 0; tx < width; tx += tile) {
      if (inside(tx, ty)) continue;
      let n = 0;
      for (let y = ty; y < Math.min(ty + tile, height) && n < 12; y++) for (let x = tx; x < Math.min(tx + tile, width); x++) {
        const inA = x < a.width && y < a.height, inB = x < b.width && y < b.height;
        if (inA !== inB) { n++; continue; }
        if (!inA) continue;
        const i = (y * a.width + x) * 4, j = (y * b.width + x) * 4;
        if (Math.abs(a.data[i] - b.data[j]) + Math.abs(a.data[i + 1] - b.data[j + 1]) + Math.abs(a.data[i + 2] - b.data[j + 2]) > 36) n++;
      }
      if (n >= 12) { from ??= tx; to = Math.min(tx + tile, width); }
    }
    if (from === null) continue;
    const last = rows.at(-1), bottom = Math.min(ty + tile, height);
    if (last && last.bottom === ty) Object.assign(last, { bottom, left: Math.min(last.left, from), right: Math.max(last.right, to) });
    else rows.push({ top: ty, bottom, left: from, right: to });
  }
  return rows;
}
