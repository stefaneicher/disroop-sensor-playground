// Shared tools of the terrain generators: downloads, height model and PNG reader, piste grooming, output files.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync, inflateSync } from 'node:zlib';

const ski = join(dirname(fileURLToPath(import.meta.url)), '..');
const cache = join(ski, '../../build/topo');
mkdirSync(cache, { recursive: true });

export const SIZE = 512;
export const CELL = 8;
export const HALF = (SIZE * CELL) / 2;

export async function get(name, url, init) {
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

export const overpass = async (name, q) =>
  JSON.parse(await get(name, 'https://overpass-api.de/api/interpreter', { method: 'POST', body: new URLSearchParams({ data: `[out:json][timeout:50];(${q});out tags geom;` }) })).elements;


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

/** Tiled or striped 32 bit float TIFF, raw or LZW, predictor 1 to 3. */
export function tiff(b) {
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
    const d = tag[259][0] === 1 ? b.subarray(o, o + lens[k]) : lzw(b.subarray(o, o + lens[k]));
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


export function pngRead(b) { // 8 bit RGBA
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


/** 8 m height model and forest (0..255) as one picture. */
export function writeTerrain(id, base, heightAt, woodAt) {
  const px = Buffer.alloc(SIZE * SIZE * 3);
  for (let j = 0; j < SIZE; j++) {
    for (let i = 0; i < SIZE; i++) {
      const v = Math.round((heightAt((i + 0.5) * CELL - HALF, (j + 0.5) * CELL - HALF) + base - 600) * 4); // quarter metres above 600 m
      px.set([v >> 8, v & 255, woodAt(i, j)], (j * SIZE + i) * 3);
    }
  }
  writeFileSync(join(ski, `static/assets/terrain-${id}.png`), pngWrite(SIZE, SIZE, px));
}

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
/** Riding line every 5 m from a mapped way, and how far it strays from the map. `radius`: tightest bend allowed at a distance. */
export function raceLine(points, radius = () => 36) {
  let line = resample(points, 5);
  const mapped = line;
  // the mapped line has corners; a downhill racer rides arcs. Smooth all of it, then bends tighter than the radius a little more.
  for (let n = 0; n < 8; n++) line = line.map((_, i) => (i && i < line.length - 1 ? relax(line, i, 1) : line[i]));
  for (let n = 0; n < 150; n++) {
    line = resample(line, 5);
    const tight = line.map((_, i) => {
      if (i < 2 || i > line.length - 3) return false;
      const a = Math.atan2(line[i][0] - line[i - 2][0], line[i][1] - line[i - 2][1]), b = Math.atan2(line[i + 2][0] - line[i][0], line[i + 2][1] - line[i][1]);
      return Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))) / 10 > 1 / radius(i * 5);
    });
    if (!tight.includes(true)) break;
    line = line.map((_, i) => (i && i < line.length - 1 && tight.slice(Math.max(0, i - 4), i + 5).includes(true) ? relax(line, i, 1) : line[i]));
  }
  const off = Math.max(...line.map((p) => Math.min(...mapped.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1])))));
  return { line, off, mapped: (mapped.length - 1) * 5 };
}

// A race piste is groomed: long rolls only. Local straight-line fits (sigma 20 m) drop the ditches and paths the height
// model shows (the race crosses them on bridges and banked snow): points far off the fit lose their weight.
export function groom(raw) {
  const ys = [...raw];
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
  return ys;
}

/** how much the hill falls across the run (rise per metre to the right); groomers take out a good part of it */
export function crossSlope(line, heightAt) {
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
  return bank;
}

export const r1 = (v) => Math.round(v * 10) / 10;
export function writeLine(id, script, base, credit, line, ys, bank) {
  const ID = id.toUpperCase();
  writeFileSync(join(ski, `src/${id}-line.ts`), `/** Generated by games/ski/dev/${script}, do not edit. Real course every 5 m: x (east), height, z (south) in metres. ${credit} */
export const ${ID}_BASE = ${base}; // m above sea level at y = 0
export const ${ID}_LINE: readonly number[] = [
${line.reduce((rows, p, i) => (i % 8 ? rows : [...rows, `  ${line.slice(i, i + 8).map((q, k) => [r1(q[0]), Math.round(ys[i + k] * 100) / 100, r1(q[1])].join(', ')).join(', ')},`]), []).join('\n')}
];
/** Cross slope every 5 m: rise per metre towards the right. */
export const ${ID}_BANK: readonly number[] = [
${bank.reduce((rows, _, i) => (i % 20 ? rows : [...rows, `  ${bank.slice(i, i + 20).map((v) => Math.round(v * 1000) / 1000).join(', ')},`]), []).join('\n')}
];
`);
}

export const inside = ([x, z]) => Math.abs(x) < HALF - 20 && Math.abs(z) < HALF - 20;
/** Footprint as x, z, width, depth, angle; null for sheds and big halls. */
export function house(p) {
  const edge = p.slice(1).map((q, i) => [q[0] - p[i][0], q[1] - p[i][1]]).sort((a, c) => Math.hypot(...c) - Math.hypot(...a))[0];
  const a = Math.atan2(edge[1], edge[0]), c = Math.cos(a), s = Math.sin(a);
  const u = p.map((q) => q[0] * c + q[1] * s), v = p.map((q) => -q[0] * s + q[1] * c);
  const w = Math.max(...u) - Math.min(...u), d = Math.max(...v) - Math.min(...v);
  if (w * d < 25 || w > 70) return null;
  const um = (Math.max(...u) + Math.min(...u)) / 2, vm = (Math.max(...v) + Math.min(...v)) / 2;
  return [Math.round(um * c - vm * s), Math.round(um * s + vm * c), r1(w), r1(d), Math.round(a * 100) / 100];
}

export const writeLandmarks = (id, marks) => writeFileSync(join(ski, `static/assets/${id}.json`), JSON.stringify(marks));
