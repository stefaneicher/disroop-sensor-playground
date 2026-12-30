// Builds the real Stelvio terrain (Bormio) for the ski game from open data (run once, results are committed):
//   node games/ski/dev/terrain-stelvio.mjs
// Sources: ground model 5 m and forest map (© Regione Lombardia, CC BY 4.0), race line, buildings and lifts (© OpenStreetMap contributors, ODbL).
// Downloads are cached in build/topo. Writes static/assets/terrain-stelvio.png, static/assets/stelvio.json and src/stelvio-line.ts.
// Behind a proxy: NODE_USE_ENV_PROXY=1. Options: --profil (heights along the line), --breite (mapped piste width).
import { CELL, crossSlope, get, groom, HALF, house, inside, pngRead, raceLine, SIZE, tiff, writeLandmarks, writeLine, writeTerrain } from './geo.mjs';

const CENTRE = { lat: 46.4522, lon: 10.389 }; // origin of the game world
const BASE = 1225; // m above sea level at y = 0
const START = 2268; // published heights of the start gate and the finish line
const FINISH = 1245;
const RUNOUT = 110;
const f = (CENTRE.lat * Math.PI) / 180;
const MLAT = 111132.92 - 559.82 * Math.cos(2 * f) + 1.175 * Math.cos(4 * f); // metres per degree
const MLON = 111412.84 * Math.cos(f) - 93.5 * Math.cos(3 * f);
const world = ({ lat, lon }) => [(lon - CENTRE.lon) * MLON, (CENTRE.lat - lat) * MLAT]; // x east, z south

// ---- height model, forest --------------------------------------------------------------------------------------

const REACH = 2060;
const GRID = 824; // 5 m
const box = [CENTRE.lon - REACH / MLON, CENTRE.lat - REACH / MLAT, CENTRE.lon + REACH / MLON, CENTRE.lat + REACH / MLAT].join();
const SERVER = 'https://www.cartografia.servizirl.it/arcgis2/rest/services';
const query = `bbox=${box}&bboxSR=4326&imageSR=4326&f=image`;
const ground = tiff(await get('lombardia-dtm5.tif', `${SERVER}/BaseMap/DTM5_RL_img/ImageServer/exportImage?${query}&size=${GRID},${GRID}&adjustAspectRatio=false&format=tiff&pixelType=F32&interpolation=RSP_BilinearInterpolation`));
const heightAt = (x, z) => {
  const u = Math.max(0, Math.min(GRID - 1.001, ((x + REACH) / (2 * REACH)) * GRID - 0.5)), v = Math.max(0, Math.min(GRID - 1.001, ((z + REACH) / (2 * REACH)) * GRID - 0.5));
  const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * GRID + i;
  return (ground[k] * (1 - a) + ground[k + 1] * a) * (1 - b) + (ground[k + GRID] * (1 - a) + ground[k + GRID + 1] * a) * b - BASE;
};
// a map server keeps the shape of a degree: the picture must be as much wider than high as the box is in degrees
const woods = pngRead(await get('lombardia-wald.png', `${SERVER}/agricoltura/carta_forestale/MapServer/export?${query}&size=${Math.round((1030 * MLAT) / MLON)},1030&format=png32&transparent=true`));
const wooded = (x, z) => {
  const i = Math.floor(((x + REACH) / (2 * REACH)) * woods.w), j = Math.floor(((z + REACH) / (2 * REACH)) * woods.h);
  return woods.px[(j * woods.w + i) * 4 + 3] > 0;
};
writeTerrain('stelvio', BASE, heightAt, (i, j) => {
  let n = 0;
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (wooded((i + 0.5 + a * 0.4) * CELL - HALF, (j + 0.5 + b * 0.4) * CELL - HALF)) n++;
  return n > 6 ? 255 : n > 2 ? 128 : 0;
});

// ---- OpenStreetMap ---------------------------------------------------------------------------------------------

const nodes = new Map(), ways = new Map();
for (const [s, n] of [[46.4336, 46.4522], [46.4522, 46.4708]]) for (const [w, e] of [[10.362, 10.389], [10.389, 10.416]]) {
  for (const el of JSON.parse(await get(`bormio-${s}-${w}.json`, `https://api.openstreetmap.org/api/0.6/map.json?bbox=${w},${s},${e},${n}`)).elements) if (el.type !== 'relation') (el.type === 'node' ? nodes : ways).set(el.id, el);
}
const shape = (w) => w.nodes.map((id) => nodes.get(id)).filter(Boolean).map(world);

// ---- race line -------------------------------------------------------------------------------------------------

const way = (id) => shape(ways.get(id));
const top = way(1196009338); // "Stelvio WC DH" from above the start gate to the junction with the public run
const run = way(758513277);
const join = run.findIndex((p) => Math.hypot(p[0] - top.at(-1)[0], p[1] - top.at(-1)[1]) < 1);
const { line: whole, off, mapped } = raceLine([...top, ...run.slice(join + 1), ...[758513278, 99014981, 1132989165].flatMap((id) => way(id).slice(1))]);
const hs = whole.map((p) => heightAt(...p) + BASE);
const first = hs.findIndex((h) => h < START);
const finish = hs.findIndex((h) => h < FINISH);
const line = whole.slice(first, finish + RUNOUT / 5 + 1);
const raw = line.map(([x, z]) => heightAt(x, z));
const ys = groom(raw);
if (process.argv.includes('--profil')) line.forEach((p, i) => i % 6 || console.log(i * 5, ...p.map(Math.round), (raw[i] + BASE).toFixed(1), (ys[i] + BASE).toFixed(1), `${(((ys[Math.max(0, i - 3)] - ys[Math.min(ys.length - 1, i + 3)]) / 30) * 100).toFixed(0)} %`));
if (process.argv.includes('--breite')) {
  const areas = [...ways.values()].filter((w) => w.tags?.area === 'yes' && w.tags['piste:type']).map(shape);
  const within = (x, z) => areas.some((p) => p.reduce((c, [ax, az], i) => { const [bx, bz] = p[(i + 1) % p.length]; return az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax ? !c : c; }, false));
  line.forEach(([x, z], i) => {
    if (i % 10 || !i || i === line.length - 1) return;
    const [a, b] = [line[i - 1], line[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), rx = -(b[1] - a[1]) / l, rz = (b[0] - a[0]) / l;
    const side = (k) => { let d = 0; while (d < 60 && within(x + rx * k * d, z + rz * k * d)) d++; return d; };
    console.log(i * 5, `links ${side(-1)} m, rechts ${side(1)} m`);
  });
}
writeLine('stelvio', 'terrain-stelvio.mjs', BASE, '© Regione Lombardia, © OpenStreetMap contributors', line, ys, crossSlope(line, heightAt));

// ---- buildings, lifts ------------------------------------------------------------------------------------------

const all = [...ways.values()];
const houses = all.filter((w) => w.tags?.building).map(shape).filter((p) => p.length > 3 && p.every(inside)).map(house).filter(Boolean);
const LIFTS = { 'Bormio - Bormio 2000': true, 'Bormio 2000 - Cimino': false, 'Ciuk - Laghetti': false, 'Bormio 2000 - Pian dei Larici': false };
const lifts = all.filter((w) => w.tags?.name in LIFTS && w.tags.aerialway).map((w) => {
  const p = shape(w), end = p.findLast(inside); // the Cimino lift leaves the map at the top
  return { name: w.tags.name, line: [p[0], end].map((q) => q.map(Math.round)), ...(LIFTS[w.tags.name] && { cabins: true }) };
});
writeLandmarks('stelvio', { houses, rails: [], lifts });
console.log(`Linie ${(line.length - 1) * 5} m (Karte ${mapped} m, Abweichung höchstens ${off.toFixed(0)} m), Ziel nach ${(finish - first) * 5} m, ${(ys[0] + BASE).toFixed(0)} → ${(ys.at(-1) + BASE).toFixed(0)} m, ${houses.length} Häuser, Lifte: ${lifts.map((l) => l.name).join(', ')}`);
