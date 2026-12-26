// Builds the real Streif terrain (Hahnenkamm, Kitzbühel) for the ski game from open data (run once, results are committed):
//   node games/ski/dev/terrain-streif.mjs
// Sources: ground and surface model 5 m (© Land Tirol, CC BY 4.0), race line, buildings and lifts (© OpenStreetMap contributors, ODbL).
// Forest is where the surface stands more than 4 m above the ground and OpenStreetMap shows no building.
// Downloads are cached in build/topo. Writes static/assets/terrain-streif.png, static/assets/streif.json and src/streif-line.ts.
import { CELL, crossSlope, get, groom, HALF, house, inside, overpass, raceLine, SIZE, tiff, writeLandmarks, writeLine, writeTerrain } from './geo.mjs';

const CENTRE = { lat: 47.4352, lon: 12.3795 }; // origin of the game world
const BASE = 790; // m above sea level at y = 0
const BBOX = '(47.417,12.352,47.454,12.407)';
const f = (CENTRE.lat * Math.PI) / 180;
const MLAT = 111132.92 - 559.82 * Math.cos(2 * f) + 1.175 * Math.cos(4 * f); // metres per degree
const MLON = 111412.84 * Math.cos(f) - 93.5 * Math.cos(3 * f);
const world = ({ lat, lon }) => [(lon - CENTRE.lon) * MLON, (CENTRE.lat - lat) * MLAT]; // x east, z south

// ---- height models ---------------------------------------------------------------------------------------------

const REACH = 2060;
const GRID = 824; // 5 m
const box = [CENTRE.lon - REACH / MLON, CENTRE.lat - REACH / MLAT, CENTRE.lon + REACH / MLON, CENTRE.lat + REACH / MLAT].join();
const model = async (file, id) => tiff(await get(file, `https://gis.tirol.gv.at/arcgis/services/Service_Public/terrain/MapServer/WCSServer?SERVICE=WCS&VERSION=1.0.0&REQUEST=GetCoverage&COVERAGE=${id}&CRS=EPSG:4326&RESPONSE_CRS=EPSG:4326&BBOX=${box}&WIDTH=${GRID}&HEIGHT=${GRID}&FORMAT=GeoTIFF&INTERPOLATION=bilinear`));
const ground = await model('tirol-dgm.tif', 1);
const surface = await model('tirol-dom.tif', 2);
const pick = (m, x, z) => {
  const u = Math.max(0, Math.min(GRID - 1.001, ((x + REACH) / (2 * REACH)) * GRID - 0.5)), v = Math.max(0, Math.min(GRID - 1.001, ((z + REACH) / (2 * REACH)) * GRID - 0.5));
  const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * GRID + i;
  return (m[k] * (1 - a) + m[k + 1] * a) * (1 - b) + (m[k + GRID] * (1 - a) + m[k + GRID + 1] * a) * b;
};
const heightAt = (x, z) => pick(ground, x, z) - BASE;
const above = (x, z) => pick(surface, x, z) - pick(ground, x, z);

const buildings = (await overpass('streif-haeuser.json', `way["building"]${BBOX};`)).map((b) => b.geometry.map(world)).filter((p) => p.every(inside));
const built = new Set(buildings.flatMap((p) => {
  const xs = p.map((q) => q[0]), zs = p.map((q) => q[1]), out = [];
  for (let x = Math.min(...xs) - 6; x <= Math.max(...xs) + 6; x += 4) for (let z = Math.min(...zs) - 6; z <= Math.max(...zs) + 6; z += 4) out.push(`${Math.floor((x + HALF) / CELL)},${Math.floor((z + HALF) / CELL)}`);
  return out;
}));
if (process.argv.includes('--versatz')) { // do map and height model fit? The surface above the mapped buildings must peak at 0/0
  for (let dz = -20; dz <= 20; dz += 5) console.log(dz, ...[-20, -15, -10, -5, 0, 5, 10, 15, 20].map((dx) => (buildings.reduce((a, p) => a + Math.min(12, above(p.reduce((s, q) => s + q[0], 0) / p.length + dx, p.reduce((s, q) => s + q[1], 0) / p.length + dz)), 0) / buildings.length).toFixed(2)));
}
writeTerrain('streif', BASE, heightAt, (i, j) => {
  if (built.has(`${i},${j}`)) return 0;
  let n = 0;
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (above((i + 0.5 + a * 0.4) * CELL - HALF, (j + 0.5 + b * 0.4) * CELL - HALF) > 4) n++;
  return n > 6 ? 255 : n > 2 ? 128 : 0;
});

// ---- race line -------------------------------------------------------------------------------------------------

const pistes = await overpass('streif-pisten.json', `way["piste:type"]${BBOX};way["aerialway"]${BBOX};`);
const way = (id) => pistes.find((e) => e.id === id).geometry.map(world);
// "Streif-Rennstrecke" from the start house to the finish; 229220049 is the family run that the race shares below the Gschöss
const { line: whole, off, mapped } = raceLine([229219551, 229220048, 229220044, 229220049, 183009202, 1472105874, 956695997, 320430167, 547439924].flatMap(way), (s) => (s > 2280 && s < 2400 ? 160 : s > 2200 && s < 2520 ? 75 : 32)); // nobody turns in the air behind the Hausbergkante
const line = whole.slice(0, 3110 / 5 + 1); // the finish line stands at 805 m (after 3000 m), the mapped way goes on to the Rasmushof
const raw = line.map(([x, z]) => heightAt(x, z));
for (let i = 274; i <= 298; i++) raw[i] = 1249 - BASE - (2.5 * (i - 274)) / 24; // the hill dips and climbs 7 m to a farm track before the Seidlalm jump: race snow evens it out
for (let i = 412; i < 426; i++) raw[i] = raw[411] + ((raw[426] - raw[411]) * (i - 411)) / 15; // and the one on the Oberhausberg
const ys = groom(raw);
if (process.argv.includes('--profil')) line.forEach((p, i) => i % 6 || console.log(i * 5, ...p.map(Math.round), (raw[i] + BASE).toFixed(1), (ys[i] + BASE).toFixed(1), `${(((ys[Math.max(0, i - 3)] - ys[Math.min(ys.length - 1, i + 3)]) / 30) * 100).toFixed(0)} %`));
writeLine('streif', 'terrain-streif.mjs', BASE, '© Land Tirol (CC BY 4.0), © OpenStreetMap contributors', line, ys, crossSlope(line, heightAt));

// ---- buildings, lifts ------------------------------------------------------------------------------------------

const houses = buildings.map(house).filter(Boolean);
const lifts = pistes.filter((e) => ['Hahnenkammbahn', 'Ganslern', 'Walde'].includes(e.tags.name) && e.tags.aerialway && e.tags.aerialway !== 'station').map((e) => ({ name: e.tags.name, line: [e.geometry[0], e.geometry.at(-1)].map((g) => world(g).map(Math.round)), ...(e.tags.aerialway === 'gondola' && { cabins: true }) }));
writeLandmarks('streif', { houses, rails: [], lifts });
console.log(`Linie ${(line.length - 1) * 5} m (Karte ${mapped} m, Abweichung höchstens ${off.toFixed(0)} m), ${(ys[0] + BASE).toFixed(0)} → ${(ys.at(-1) + BASE).toFixed(0)} m, ${houses.length} Häuser, Lifte: ${lifts.map((l) => l.name).join(', ')}`);
