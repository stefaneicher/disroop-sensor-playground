// Builds the real Lauberhorn terrain for the ski game from open data (run once, results are committed):
//   node games/ski/dev/terrain.mjs
// Sources: swissALTI3D 2 m and forest areas (© swisstopo), race line, buildings, railway and lifts (© OpenStreetMap contributors, ODbL).
// Downloads are cached in build/topo. Writes static/assets/terrain-lauberhorn.png, static/assets/lauberhorn.json and src/lauberhorn-line.ts.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync, inflateSync } from 'node:zlib';

const ski = join(dirname(fileURLToPath(import.meta.url)), '..');
const cache = join(ski, '../../build/topo');
mkdirSync(cache, { recursive: true });

const CENTRE = [2637950, 1159450]; // LV95 east, north = origin of the game world
const BASE = 1270; // m above sea level at y = 0
const SIZE = 512;
const CELL = 8;
const HALF = (SIZE * CELL) / 2;
const BBOX = '(46.572,7.895,46.612,7.965)';

async function get(name, url, init) {
  const file = join(cache, name);
  if (!existsSync(file)) {
    for (let i = 0; ; i++) {
      const res = await fetch(url, { ...init, headers: { 'User-Agent': 'ski-terrain-tool' }, signal: AbortSignal.timeout(60000) }).catch(() => null);
      if (res?.ok) {
        writeFileSync(file, Buffer.from(await res.arrayBuffer()));
        break;
      }
      if (i === 3) throw new Error(`${url}: ${res?.status ?? 'keine Antwort'}`);
      await new Promise((r) => setTimeout(r, 5000));
    }
  }
  return readFileSync(file);
}

const overpass = async (name, q) =>
  JSON.parse(await get(name, 'https://overpass-api.de/api/interpreter', { method: 'POST', body: new URLSearchParams({ data: `[out:json][timeout:50];(${q});out tags geom;` }) })).elements;

/** WGS84 to LV95 (swisstopo approximation, about 1 m). */
function lv95({ lat, lon }) {
  const f = (lat * 3600 - 169028.66) / 1e4;
  const l = (lon * 3600 - 26782.5) / 1e4;
  return [
    2600072.37 + 211455.93 * l - 10938.51 * l * f - 0.36 * l * f * f - 44.54 * l ** 3,
    1200147.07 + 308807.95 * f + 3745.25 * l * l + 76.63 * f * f - 194.56 * l * l * f + 119.79 * f ** 3,
  ];
}

// ---- height model ----------------------------------------------------------------------------------------------

function lzw(src) {
  const out = [];
  let bits = 0, nb = 0, p = 0, w = 9, prev = null, dict;
  const reset = () => {
    dict = Array.from({ length: 258 }, (_, i) => (i < 256 ? Uint8Array.of(i) : null));
    w = 9;
    prev = null;
  };
  reset();
  for (;;) {
    while (nb < w) {
      if (p >= src.length) return Buffer.concat(out);
      bits = ((bits << 8) | src[p++]) >>> 0;
      nb += 8;
    }
    const c = (bits >>> (nb - w)) & ((1 << w) - 1);
    nb -= w;
    bits &= (1 << nb) - 1;
    if (c === 257) return Buffer.concat(out);
    if (c === 256) {
      reset();
      continue;
    }
    let e = dict[c];
    if (prev) {
      e ??= Uint8Array.from([...prev, prev[0]]);
      const n = new Uint8Array(prev.length + 1);
      n.set(prev);
      n[prev.length] = e[0];
      dict.push(n);
    }
    out.push(e);
    prev = e;
    const next = dict.length + 1;
    w = next >= 2048 ? 12 : next >= 1024 ? 11 : next >= 512 ? 10 : 9;
  }
}

/** Tiled or striped 32 bit float TIFF, LZW, predictor 1 to 3. */
function tiff(b) {
  const tag = {};
  const at0 = b.readUInt32LE(4);
  for (let i = 0; i < b.readUInt16LE(at0); i++) {
    const q = at0 + 2 + i * 12;
    const type = b.readUInt16LE(q + 2);
    const count = b.readUInt32LE(q + 4);
    const size = type === 3 ? 2 : type === 4 ? 4 : 0;
    if (!size) continue;
    const at = size * count > 4 ? b.readUInt32LE(q + 8) : q + 8;
    tag[b.readUInt16LE(q)] = Array.from({ length: count }, (_, k) => (size === 2 ? b.readUInt16LE(at + k * 2) : b.readUInt32LE(at + k * 4)));
  }
  const W = tag[256][0], H = tag[257][0], pred = tag[317]?.[0] ?? 1;
  const tw = tag[322]?.[0] ?? W, th = tag[323]?.[0] ?? tag[278][0], offs = tag[324] ?? tag[273], lens = tag[325] ?? tag[279];
  const out = new Float32Array(W * H);
  const q = Buffer.alloc(4);
  offs.forEach((o, k) => {
    const d = lzw(b.subarray(o, o + lens[k]));
    const across = Math.ceil(W / tw), x0 = (k % across) * tw, y0 = Math.floor(k / across) * th;
    for (let r = 0; r < th && y0 + r < H; r++) {
      const row = Buffer.from(d.subarray(r * tw * 4, (r + 1) * tw * 4));
      if (pred === 3) for (let i = 1; i < row.length; i++) row[i] = (row[i] + row[i - 1]) & 255;
      let acc = 0;
      for (let i = 0; i < tw && x0 + i < W; i++) {
        if (pred === 3) for (let j = 0; j < 4; j++) q[3 - j] = row[j * tw + i];
        else if (pred === 2) q.writeUInt32LE((acc = (acc + row.readUInt32LE(i * 4)) >>> 0));
        else row.copy(q, 0, i * 4, i * 4 + 4);
        out[(y0 + r) * W + x0 + i] = q.readFloatLE(0);
      }
    }
  });
  return out;
}

const tiles = new Map();
const stac = JSON.parse(await get('stac.json', 'https://data.geo.admin.ch/api/stac/v0.9/collections/ch.swisstopo.swissalti3d/items?bbox=7.905,46.567,7.962,46.606&limit=100')).features;
await Promise.all(stac.filter((f) => f.id.includes('_2025_')).map(async (f) => {
  const [, e, n] = /_(\d{4})-(\d{4})/.exec(f.id);
  if (e < 2635 || e > 2639 || n < 1157 || n > 1161) return;
  const href = Object.values(f.assets).find((a) => a.href.endsWith('_2_2056_5728.tif')).href;
  tiles.set(`${e}-${n}`, tiff(await get(`${f.id}.tif`, href)));
}));
if (tiles.size !== 25) throw new Error(`25 Höhenkacheln erwartet, ${tiles.size} erhalten`);

const cellAt = (i, j) => { // 2 m cells, i east of 2635000, j south of 1162000
  const t = tiles.get(`${2635 + Math.floor(i / 500)}-${1161 - Math.floor(j / 500)}`);
  return t[(j % 500) * 500 + (i % 500)];
};
function height(e, n) {
  const u = Math.max(0, Math.min(2498, (e - 2635000) / 2 - 0.5)), v = Math.max(0, Math.min(2498, (1162000 - n) / 2 - 0.5));
  const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
  return (cellAt(i, j) * (1 - a) + cellAt(i + 1, j) * a) * (1 - b) + (cellAt(i, j + 1) * (1 - a) + cellAt(i + 1, j + 1) * a) * b;
}
const world = ([e, n]) => [e - CENTRE[0], CENTRE[1] - n]; // x east, z south
const heightAt = (x, z) => height(CENTRE[0] + x, CENTRE[1] - z) - BASE;

// ---- PNG -------------------------------------------------------------------------------------------------------

function pngRead(b) { // 8 bit RGBA
  const w = b.readUInt32BE(16), h = b.readUInt32BE(20), parts = [];
  for (let p = 8; p < b.length;) {
    const n = b.readUInt32BE(p);
    if (b.toString('latin1', p + 4, p + 8) === 'IDAT') parts.push(b.subarray(p + 8, p + 8 + n));
    p += 12 + n;
  }
  const raw = inflateSync(Buffer.concat(parts)), out = Buffer.alloc(w * h * 4), row = w * 4;
  for (let y = 0; y < h; y++) {
    const f = raw[y * (row + 1)];
    for (let i = 0; i < row; i++) {
      const a = i > 3 ? out[y * row + i - 4] : 0, up = y ? out[(y - 1) * row + i] : 0, c = i > 3 && y ? out[(y - 1) * row + i - 4] : 0;
      const pa = Math.abs(up - c), pb = Math.abs(a - c), pc = Math.abs(a + up - 2 * c);
      const add = [0, a, up, (a + up) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? up : c][f];
      out[y * row + i] = raw[y * (row + 1) + 1 + i] + add;
    }
  }
  return { w, h, px: out };
}

const CRC = Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8);
  let c = 0xffffffff;
  for (const v of body) c = CRC[(c ^ v) & 255] ^ (c >>> 8);
  out.writeUInt32BE(data.length);
  body.copy(out, 4);
  out.writeUInt32BE((c ^ 0xffffffff) >>> 0, body.length + 4);
  return out;
}
function pngWrite(w, h, px) { // 8 bit RGB, every row with the "up" filter
  const raw = Buffer.alloc(h * (w * 3 + 1));
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 2;
    for (let i = 0; i < w * 3; i++) raw[y * (w * 3 + 1) + 1 + i] = px[y * w * 3 + i] - (y ? px[(y - 1) * w * 3 + i] : 0);
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w);
  head.writeUInt32BE(h, 4);
  head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

const box = [CENTRE[0] - HALF, CENTRE[1] - HALF, CENTRE[0] + HALF, CENTRE[1] + HALF].join();
const wood = pngRead(await get('wald.png', `https://wms.geo.admin.ch/?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=ch.swisstopo.swisstlm3d-wald&STYLES=&CRS=EPSG:2056&BBOX=${box}&WIDTH=${SIZE}&HEIGHT=${SIZE}&FORMAT=image/png&TRANSPARENT=true`));
const px = Buffer.alloc(SIZE * SIZE * 3);
for (let j = 0; j < SIZE; j++) {
  for (let i = 0; i < SIZE; i++) {
    const k = j * SIZE + i;
    const v = Math.round((heightAt((i + 0.5) * CELL - HALF, (j + 0.5) * CELL - HALF) + BASE - 600) * 4); // quarter metres above 600 m
    px.set([v >> 8, v & 255, wood.px[k * 4 + 3] < 128 ? 0 : wood.px[k * 4] < 60 ? 255 : 128], k * 3); // forest, open forest
  }
}
writeFileSync(join(ski, 'static/assets/terrain-lauberhorn.png'), pngWrite(SIZE, SIZE, px));

// ---- race line -------------------------------------------------------------------------------------------------

const pistes = await overpass('pisten.json', `way["piste:type"]${BBOX};way["railway"="narrow_gauge"]${BBOX};way["aerialway"="chair_lift"]${BBOX};`);
const way = (id) => pistes.find((e) => e.id === id).geometry.map((p) => world(lv95(p)));
const START = world([2638935, 1159546]); // the start house, a few metres after the first point of the way
let line = [...way(52331677), ...way(670568315), ...way(670568314)];
line = line.slice(line.reduce((best, p, i) => (Math.hypot(p[0] - START[0], p[1] - START[1]) < Math.hypot(line[best][0] - START[0], line[best][1] - START[1]) ? i : best), 0));

function resample(pts, step) {
  const total = pts.slice(1).reduce((a, p, i) => a + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0);
  const count = Math.round(total / step);
  step = total / count; // keeps the last point: repeated resampling must not eat the finish
  const out = [pts[0]];
  let left = step;
  for (let i = 1; i < pts.length; i++) {
    let [x, z] = pts[i - 1];
    for (let d; (d = Math.hypot(pts[i][0] - x, pts[i][1] - z)) >= left; left = step) {
      x += ((pts[i][0] - x) * left) / d;
      z += ((pts[i][1] - z) * left) / d;
      out.push([x, z]);
    }
    left -= Math.hypot(pts[i][0] - x, pts[i][1] - z);
  }
  return [...out.slice(0, count), pts.at(-1)];
}
const relax = (p, i, k) => p[i].map((v, c) => v + ((p[i - 1][c] + p[i + 1][c]) / 2 - v) * k);
line = resample(line, 5);
const mapped = line;
// the mapped line has corners; a downhill racer rides arcs. Smooth all of it, then bends tighter than 36 m a little more.
for (let n = 0; n < 8; n++) line = line.map((_, i) => (i && i < line.length - 1 ? relax(line, i, 1) : line[i]));
for (let n = 0; n < 150; n++) {
  line = resample(line, 5);
  const tight = line.map((_, i) => {
    if (i < 2 || i > line.length - 3) return false;
    const a = Math.atan2(line[i][0] - line[i - 2][0], line[i][1] - line[i - 2][1]), b = Math.atan2(line[i + 2][0] - line[i][0], line[i + 2][1] - line[i][1]);
    return Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))) / 10 > 1 / 36;
  });
  if (!tight.includes(true)) break;
  line = line.map((_, i) => (i && i < line.length - 1 && tight.slice(Math.max(0, i - 4), i + 5).includes(true) ? relax(line, i, 1) : line[i]));
}
const off = Math.max(...line.map((p) => Math.min(...mapped.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1])))));
const ys = line.map(([x, z]) => heightAt(x, z));
const between = (a, b) => { // straight ramp between two distances (tunnel under the railway)
  for (let i = Math.ceil(a / 5); i <= b / 5; i++) ys[i] = ys[Math.floor(a / 5)] + ((ys[Math.ceil(b / 5)] - ys[Math.floor(a / 5)]) * (i - Math.floor(a / 5))) / (Math.ceil(b / 5) - Math.floor(a / 5));
};
if (process.argv.includes('--profil')) line.forEach((p, i) => i % 4 || console.log(i * 5, ...p.map(Math.round), (ys[i] + BASE).toFixed(1)));
for (let i = 401; i <= 406; i++) ys[i] = 1771.5 - BASE; // floor of the underpass, the height model shows the railway above it
between(1950, 2005);
between(2030, 2080);
// A race piste is groomed: long rolls only. Local straight-line fits (sigma 20 m) drop the ditches and paths the height
// model shows (the race crosses them on bridges and banked snow): points far off the fit lose their weight.
const raw = [...ys];
const weight = ys.map(() => 1);
for (let n = 0; n < 5; n++) {
  const fit = raw.map((_, i) => {
    let s = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (let j = Math.max(0, i - 12); j <= Math.min(raw.length - 1, i + 12); j++) {
      const d = (j - i) * 5, w = Math.exp(-d * d / 800) * weight[j];
      s += w; sx += w * d; sy += w * raw[j]; sxx += w * d * d; sxy += w * d * raw[j];
    }
    return (sy * sxx - sx * sxy) / (s * sxx - sx * sx);
  });
  fit.forEach((v, i) => { ys[i] = v; weight[i] = 1 / (1 + ((raw[i] - v) / 1.2) ** 2); });
}
// how much the hill falls across the run (rise per metre to the right); groomers take out a good part of it
const cross = line.map((p, i) => {
  const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const rx = -(b[1] - a[1]) / l, rz = (b[0] - a[0]) / l; // right-hand side of the direction of travel
  return ((heightAt(p[0] + rx * 14, p[1] + rz * 14) - heightAt(p[0] - rx * 14, p[1] - rz * 14)) / 28) * 0.55;
});
const bank = cross.map((_, i) => {
  let s = 0, n = 0;
  for (let j = Math.max(0, i - 9); j <= Math.min(cross.length - 1, i + 9); j++) { const w = Math.exp(-((j - i) ** 2) / 32); s += w * Math.max(-0.17, Math.min(0.17, cross[j])); n += w; }
  return s / n;
});
const r1 = (v) => Math.round(v * 10) / 10;
writeFileSync(join(ski, 'src/lauberhorn-line.ts'), `/** Generated by games/ski/dev/terrain.mjs, do not edit. Real course every 5 m: x (east), height, z (south) in metres. © swisstopo, © OpenStreetMap contributors */
export const LAUBERHORN_BASE = ${BASE}; // m above sea level at y = 0
export const LAUBERHORN_LINE: readonly number[] = [
${line.reduce((rows, p, i) => (i % 8 ? rows : [...rows, `  ${line.slice(i, i + 8).map((q, k) => [r1(q[0]), Math.round(ys[i + k] * 100) / 100, r1(q[1])].join(', ')).join(', ')},`]), []).join('\n')}
];
/** Cross slope every 5 m: rise per metre towards the right. */
export const LAUBERHORN_BANK: readonly number[] = [
${bank.reduce((rows, _, i) => (i % 20 ? rows : [...rows, `  ${bank.slice(i, i + 20).map((v) => Math.round(v * 1000) / 1000).join(', ')},`]), []).join('\n')}
];
`);

// ---- buildings, railway, lifts ---------------------------------------------------------------------------------

const inside = ([x, z]) => Math.abs(x) < HALF - 20 && Math.abs(z) < HALF - 20;
const houses = [];
for (const b of await overpass('haeuser.json', `way["building"]${BBOX};`)) {
  const p = b.geometry.map((g) => world(lv95(g)));
  if (!p.every(inside)) continue;
  const edge = p.slice(1).map((q, i) => [q[0] - p[i][0], q[1] - p[i][1]]).sort((a, c) => Math.hypot(...c) - Math.hypot(...a))[0];
  const a = Math.atan2(edge[1], edge[0]), c = Math.cos(a), s = Math.sin(a);
  const u = p.map((q) => q[0] * c + q[1] * s), v = p.map((q) => -q[0] * s + q[1] * c);
  const w = Math.max(...u) - Math.min(...u), d = Math.max(...v) - Math.min(...v);
  if (w * d < 25 || w > 70) continue;
  const um = (Math.max(...u) + Math.min(...u)) / 2, vm = (Math.max(...v) + Math.min(...v)) / 2;
  houses.push([Math.round(um * c - vm * s), Math.round(um * s + vm * c), r1(w), r1(d), Math.round(a * 100) / 100]);
}
const rails = pistes.filter((e) => e.tags.railway && e.tags.ref === '316').map((e) => e.geometry.map((g) => world(lv95(g)).map(Math.round))).filter((p) => p.length > 1 && p.every(inside));
const lifts = pistes.filter((e) => ['Wixi', 'Lauberhorn', 'Innerwengen'].includes(e.tags.name) && e.tags.aerialway).map((e) => ({ name: e.tags.name, line: [e.geometry[0], e.geometry.at(-1)].map((g) => world(lv95(g)).map(Math.round)) }));
writeFileSync(join(ski, 'static/assets/lauberhorn.json'), JSON.stringify({ houses, rails, lifts }));
console.log(`Linie ${(line.length - 1) * 5} m (Karte ${(mapped.length - 1) * 5} m, Abweichung höchstens ${off.toFixed(0)} m), ${(ys[0] + BASE).toFixed(0)} → ${(ys.at(-1) + BASE).toFixed(0)} m, ${houses.length} Häuser, ${rails.length} Gleisstücke, Lifte: ${lifts.map((l) => l.name).join(', ')}`);
