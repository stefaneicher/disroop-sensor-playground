// Baut die Skicross-Strecke in das vorhandene echte Gelände am Lauberhorn (terrain-lauberhorn.png): node games/skicross/dev/line.mjs [--profil]
// Grundlinie ist ein Stück der Abfahrt, darüber liegen weite Bögen. Höhe und Umgebung kommen aus dem Höhenmodell, geplant wird nur die Form.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { inflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { pngRead } from '../../ski/dev/geo.mjs';
import { LAUBERHORN_BASE, LAUBERHORN_LINE } from '../../ski/src/lauberhorn-line.ts';

const here = dirname(fileURLToPath(import.meta.url));
const FROM = +(process.env.FROM ?? 1900), LEN = +(process.env.LEN ?? 1100), AMP = +(process.env.AMP ?? 26), WAVE = +(process.env.WAVE ?? 270);
export const CELL = 8;

const file = readFileSync(join(here, '../../ski/static/assets/terrain-lauberhorn.png'));
const channels = file[25] === 6 ? 4 : 3;
const { w: SIZE, px } = channels === 4 ? pngRead(file) : rgb(file);
const HALF = (SIZE * CELL) / 2;
const raw = (i, j) => { const k = (Math.max(0, Math.min(SIZE - 1, j)) * SIZE + Math.max(0, Math.min(SIZE - 1, i))) * channels; return (px[k] * 256 + px[k + 1]) / 4 + 600 - LAUBERHORN_BASE; };
const wood = (x, z) => px[(Math.floor((z + HALF) / CELL) * SIZE + Math.floor((x + HALF) / CELL)) * channels + 2];
const height = (x, z) => {
  const u = (x + HALF) / CELL - 0.5, v = (z + HALF) / CELL - 0.5, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
  return (raw(i, j) * (1 - a) + raw(i + 1, j) * a) * (1 - b) + (raw(i, j + 1) * (1 - a) + raw(i + 1, j + 1) * a) * b;
};

/** PNG mit 3 Kanälen: pngRead kann nur RGBA. */
function rgb(b) {
  const w = b.readUInt32BE(16), h = b.readUInt32BE(20), parts = [];
  for (let p = 8; p < b.length;) { const n = b.readUInt32BE(p); if (b.toString('latin1', p + 4, p + 8) === 'IDAT') parts.push(b.subarray(p + 8, p + 8 + n)); p += 12 + n; }
  const src = inflateSync(Buffer.concat(parts)), row = w * 3, out = Buffer.alloc(row * h);
  for (let y = 0; y < h; y++) {
    const f = src[y * (row + 1)];
    for (let i = 0; i < row; i++) {
      const a = i > 2 ? out[y * row + i - 3] : 0, up = y ? out[(y - 1) * row + i] : 0, c = i > 2 && y ? out[(y - 1) * row + i - 3] : 0;
      const pa = Math.abs(up - c), pb = Math.abs(a - c), pc = Math.abs(a + up - 2 * c);
      out[y * row + i] = src[y * (row + 1) + 1 + i] + [0, a, up, (a + up) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? up : c][f];
    }
  }
  return { w, h, px: out };
}

const resample = (pts, step) => {
  const out = [pts[0]]; let left = step;
  for (let i = 1; i < pts.length; i++) {
    let [ax, az] = pts[i - 1]; const [bx, bz] = pts[i]; let d = Math.hypot(bx - ax, bz - az);
    while (d >= left) { const t = left / d; ax += (bx - ax) * t; az += (bz - az) * t; out.push([ax, az]); d -= left; left = step; }
    left -= d;
  }
  return out;
};
const smooth = (a, r) => a.map((_, i) => { let s = 0, n = 0; for (let j = Math.max(0, i - r); j <= Math.min(a.length - 1, i + r); j++) { s += a[j]; n++; } return s / n; });

let base = [];
for (let i = 0; i < LAUBERHORN_LINE.length; i += 3) base.push([LAUBERHORN_LINE[i], LAUBERHORN_LINE[i + 2]]);
for (let n = 0; n < 6; n++) { const xs = smooth(base.map((p) => p[0]), 8), zs = smooth(base.map((p) => p[1]), 8); base = base.map((p, i) => (i < 8 || i > base.length - 9 ? p : [xs[i], zs[i]])); }
base = resample(base, 5).slice(FROM / 5, (FROM + LEN) / 5 + 1);
// Bögen quer zur Fahrt, am Start und im Ziel gerade
let line = base.map((p, i) => {
  const a = base[Math.max(0, i - 1)], b = base[Math.min(base.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]), s = i * 5;
  const k = Math.min(1, Math.max(0, (s - 70) / 90)) * Math.min(1, Math.max(0, (LEN - 170 - s) / 90)), o = AMP * k * k * (3 - 2 * k) * Math.sin((2 * Math.PI * (s - 70)) / WAVE);
  return [p[0] - ((b[1] - a[1]) / l) * o, p[1] + ((b[0] - a[0]) / l) * o];
});
line = resample(line, 5);
const ground = line.map((p) => height(...p));
// gebaute Startrampe, danach das echte Gelände
const ramp = (s) => { const k = Math.min(1, s / 45); return 8 * (1 - k * k * (3 - 2 * k)); };
const ys = smooth(smooth(ground, 5), 5).map((y, i) => y + ramp(i * 5));
const heading = line.map((_, i) => { const a = line[Math.max(0, i - 2)], b = line[Math.min(line.length - 1, i + 2)]; return Math.atan2(b[0] - a[0], a[1] - b[1]); });
const curv = heading.map((_, i) => { const d = heading[Math.min(line.length - 1, i + 1)] - heading[Math.max(0, i - 1)]; return Math.atan2(Math.sin(d), Math.cos(d)) / 10; });
// Steilkurven: aussen höher, nach der Krümmung
const bank = smooth(curv.map((c) => Math.max(-0.42, Math.min(0.42, -c * 17))), 4);

const stats = () => {
  const g = ys.slice(1).map((y, i) => (ys[i] - y) / 5);
  const off = Math.max(...ground.map((h, i) => Math.abs(h - ys[i])));
  return { FROM, len: (line.length - 1) * 5, drop: Math.round(ys[0] - ys.at(-1)), min: +Math.min(...g).toFixed(2), max: +Math.max(...g).toFixed(2), R: Math.round(1 / Math.max(...curv.map(Math.abs))), off: +off.toFixed(1), wood: line.filter((p) => wood(...p) > 0).length };
};
if (process.argv.includes('--profil')) {
  console.log(JSON.stringify(stats()), smooth(ys.slice(1).map((y, i) => ((ys[i] - y) / 5) * 100), 5).filter((_, i) => i % 10 === 0).map(Math.round).join(' '));
} else {
  const r1 = (v) => Math.round(v * 10) / 10, rows = (a, n) => a.reduce((o, _, i) => (i % n ? o : [...o, `  ${a.slice(i, i + n).join(', ')},`]), []).join('\n');
  writeFileSync(join(here, '../src/line.ts'), `/** Generated by games/skicross/dev/line.mjs, do not edit. Skicross course on the real ground of the Lauberhorn every 5 m: x (east), height, z (south) in metres. © swisstopo */
export const SKICROSS_LINE: readonly number[] = [
${rows(line.map((p, i) => [r1(p[0]), Math.round(ys[i] * 100) / 100, r1(p[1])].join(', ')), 8)}
];
/** Cross slope every 5 m: rise per metre towards the right. */
export const SKICROSS_BANK: readonly number[] = [
${rows(bank.map((v) => Math.round(v * 1000) / 1000), 20)}
];
`);
  console.log(stats());
}
