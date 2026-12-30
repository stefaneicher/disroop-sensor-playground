import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COURSES } from '../src/courses.ts';
import { LAUBERHORN_BASE } from '../src/lauberhorn-line.ts';
import { STELVIO_BASE } from '../src/stelvio-line.ts';
import { STREIF_BASE } from '../src/streif-line.ts';
import { Track } from '../src/track.ts';
import { autopilot, startSkier, stepSkier, type World } from '../src/physics.ts';

function run(def: (typeof COURSES)[number], skill = 1) {
  const track = new Track(def);
  const w: World = { track, gates: track.gates() };
  const k = startSkier(track);
  const events: string[] = [];
  for (let i = 0; i < 60 * 400 && !k.finished; i++) {
    for (const e of stepSkier(w, k, autopilot(w, k, skill), 1 / 60)) events.push(e.type);
  }
  return { track, k, events };
}

for (const def of COURSES) {
  test(`${def.id}: lengths and drop match the official numbers`, () => {
    const t = new Track(def);
    const official = Number(/Länge (\d+) m/.exec(def.facts[0]!)![1]);
    // on a surveyed line distances are horizontal along the middle of the piste; the official length follows the slope and the racer's swings
    const slope = t.samples.slice(1).reduce((a, p, i) => a + Math.hypot(2, p.y - t.samples[i]!.y), 0) - def.runout;
    if (def.line) assert.ok(slope > official * 0.85 && slope < official, `${slope} vs ${official}`);
    else assert.ok(Math.abs(t.finish - official) < 60, `${t.finish} vs ${official}`);
    const first = t.samples[0]!;
    const last = t.samples[t.samples.length - 1]!;
    assert.ok(Math.abs(first.y - last.y - def.drop) < 25, `drop ${first.y - last.y}`);
    for (const s of t.samples) assert.ok(Number.isFinite(s.x + s.y + s.z));
  });

  test(`${def.id}: a clean tuck run finishes near the record time`, () => {
    const { k, events } = run(def);
    assert.ok(k.finished, `finished at s=${k.s.toFixed(0)}, t=${k.t.toFixed(1)}`);
    const kmh = k.maxV * 3.6;
    console.log(def.id, 'time', k.t.toFixed(1), 'vmax', kmh.toFixed(0), 'crashes', k.crashes, 'gates', k.gatesHit, '/', k.gatesMissed, 'events', events.filter((e) => e === 'land').length);
    assert.ok(k.t > def.goldTime * 0.9 && k.t < def.goldTime * 1.35, `time ${k.t}`);
    assert.ok(kmh > 110 && kmh < 190, `vmax ${kmh}`);
  });
}

const PLACES = [
  [['Start Lauberhornschulter', 0, 2315], ['Russisprung', 0.3, 2180], ['Panoramakurve', 0, 2000], ['Hundschopf', 0.3, 1975], ['Minsch-Kante', 0.6, 1915], ['Canadian Corner', 0.35, 1890], ['Alpweg', 0.2, 1860], ['Wasserstation (Tunnel)', 0.5, 1770], ['Hanneggschuss', 0.07, 1590]],
  // start and finish are published, the Seidlalm stands at 1250 m on the map
  [['Startschuss', 0, 1665], ['Seidlalmsprung', 0.48, 1245], ['Auslauf', 0, 805]],
  // heights from the official course map (Pista Stelvio) and the 2026 Olympic start
  [['Startschuss', 0, 2268], ['Salto La Rocca', 0.42, 2147], ['Canalino Sertorelli', 0, 2100], ["Pian dell'Orso", 0.1, 1960], ['Carcentina', 0.5, 1760], ['Ciuk', 0.25, 1650], ['La Konta', 0, 1490], ['Auslauf', 0, 1245]],
] as const;
for (const [n, base] of [LAUBERHORN_BASE, STREIF_BASE, STELVIO_BASE].entries()) test(`${COURSES[n]!.id}: key sections lie at their real altitude on the surveyed line`, () => {
  const t = new Track(COURSES[n]!);
  const alt = (name: string, at: number): number => {
    const k = t.def.sections.findIndex((s) => s.name === name);
    return t.sampleAt(t.starts[k]! + at * t.def.sections[k]!.length).y + base;
  };
  for (const [name, at, real] of PLACES[n]!) {
    assert.ok(Math.abs(alt(name, at) - real) < 14, `${name}: ${alt(name, at).toFixed(0)} statt ${real} m`);
  }
  const zu = t.samples.filter((p) => Math.abs(p.curv) > 1 / 30);
  assert.equal(zu.length, 0, 'no bend tighter than 30 m');
});

for (const def of COURSES) test(`${def.id}: the piste is groomed – never uphill, only long rolls away from the jumps`, () => {
  const track = new Track(def);
  const jumps = def.sections.flatMap((s, k) => (s.jump ? [track.starts[k]! + s.jump.at * s.length] : []));
  for (let s = 20; s < track.finish; s += 4) {
    const bend = Math.abs(track.sampleAt(s + 6).grad - track.sampleAt(s - 6).grad) / 12;
    assert.ok(track.sampleAt(s).grad > 0, `uphill at ${s} m`);
    if (jumps.every((j) => s < j - 30 || s > j + 110)) assert.ok(bend < 0.012, `bump at ${s} m: ${bend.toFixed(4)} per m`);
    assert.ok(Math.abs(track.sampleAt(s).bank) < 0.18);
  }
});
