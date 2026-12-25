// Builds the real Lauberhorn terrain for the ski game from open data (run once, results are committed):
//   node games/ski/dev/terrain.mjs
// Sources: swissALTI3D 2 m and forest areas (© swisstopo), race line, buildings, railway and lifts (© OpenStreetMap contributors, ODbL).
// Downloads are cached in build/topo. Writes static/assets/terrain-lauberhorn.png, static/assets/lauberhorn.json and src/lauberhorn-line.ts.
import { crossSlope, get, groom, HALF, house, inside, overpass, pngRead, raceLine, SIZE, tiff, writeLandmarks, writeLine, writeTerrain } from './geo.mjs';

const CENTRE = [2637950, 1159450]; // LV95 east, north = origin of the game world
const BASE = 1270; // m above sea level at y = 0
const BBOX = '(46.572,7.895,46.612,7.965)';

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

const box = [CENTRE[0] - HALF, CENTRE[1] - HALF, CENTRE[0] + HALF, CENTRE[1] + HALF].join();
const wood = pngRead(await get('wald.png', `https://wms.geo.admin.ch/?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=ch.swisstopo.swisstlm3d-wald&STYLES=&CRS=EPSG:2056&BBOX=${box}&WIDTH=${SIZE}&HEIGHT=${SIZE}&FORMAT=image/png&TRANSPARENT=true`));
writeTerrain('lauberhorn', BASE, heightAt, (i, j) => {
  const k = (j * SIZE + i) * 4;
  return wood.px[k + 3] < 128 ? 0 : wood.px[k] < 60 ? 255 : 128; // forest, open forest
});

// ---- race line -------------------------------------------------------------------------------------------------

const pistes = await overpass('pisten.json', `way["piste:type"]${BBOX};way["railway"="narrow_gauge"]${BBOX};way["aerialway"="chair_lift"]${BBOX};`);
const way = (id) => pistes.find((e) => e.id === id).geometry.map((p) => world(lv95(p)));
const START = world([2638935, 1159546]); // the start house, a few metres after the first point of the way
const piste = [...way(52331677), ...way(670568315), ...way(670568314)];
const { line, off, mapped } = raceLine(piste.slice(piste.reduce((best, p, i) => (Math.hypot(p[0] - START[0], p[1] - START[1]) < Math.hypot(piste[best][0] - START[0], piste[best][1] - START[1]) ? i : best), 0)));

const ys = line.map(([x, z]) => heightAt(x, z));
const between = (a, b) => { // straight ramp between two distances (tunnel under the railway)
  for (let i = Math.ceil(a / 5); i <= b / 5; i++) ys[i] = ys[Math.floor(a / 5)] + ((ys[Math.ceil(b / 5)] - ys[Math.floor(a / 5)]) * (i - Math.floor(a / 5))) / (Math.ceil(b / 5) - Math.floor(a / 5));
};
if (process.argv.includes('--profil')) line.forEach((p, i) => i % 4 || console.log(i * 5, ...p.map(Math.round), (ys[i] + BASE).toFixed(1)));
for (let i = 401; i <= 406; i++) ys[i] = 1771.5 - BASE; // floor of the underpass, the height model shows the railway above it
between(1950, 2005);
between(2030, 2080);
const groomed = groom(ys);
writeLine('lauberhorn', 'terrain.mjs', BASE, '© swisstopo, © OpenStreetMap contributors', line, groomed, crossSlope(line, heightAt));

// ---- buildings, railway, lifts ---------------------------------------------------------------------------------

const houses = [];
for (const b of await overpass('haeuser.json', `way["building"]${BBOX};`)) {
  const p = b.geometry.map((g) => world(lv95(g)));
  const h = p.every(inside) && house(p);
  if (h) houses.push(h);
}
const rails = pistes.filter((e) => e.tags.railway && e.tags.ref === '316').map((e) => e.geometry.map((g) => world(lv95(g)).map(Math.round))).filter((p) => p.length > 1 && p.every(inside));
const lifts = pistes.filter((e) => ['Wixi', 'Lauberhorn', 'Innerwengen'].includes(e.tags.name) && e.tags.aerialway).map((e) => ({ name: e.tags.name, line: [e.geometry[0], e.geometry.at(-1)].map((g) => world(lv95(g)).map(Math.round)) }));
writeLandmarks('lauberhorn', { houses, rails, lifts });
console.log(`Linie ${(line.length - 1) * 5} m (Karte ${mapped} m, Abweichung höchstens ${off.toFixed(0)} m), ${(groomed[0] + BASE).toFixed(0)} → ${(groomed.at(-1) + BASE).toFixed(0)} m, ${houses.length} Häuser, ${rails.length} Gleisstücke, Lifte: ${lifts.map((l) => l.name).join(', ')}`);
