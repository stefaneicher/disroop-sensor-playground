import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Track } from '../../ski/src/track.ts';
import { SKICROSS } from '../src/course.ts';
import { PACK, Race } from '../src/race.ts';

const track = new Track(SKICROSS);
const DT = 1 / 60;

function run(n: number, each?: (race: Race) => void): { race: Race; counts: Record<string, number>; first: number } {
  const race = new Race(track);
  for (let i = 1; i <= n; i++) race.add(i, `F${i}`, true);
  race.line();
  const counts: Record<string, number> = {};
  let first = 0;
  for (let i = 0; i < 60 * 150 && !race.done(); i++) {
    for (const e of race.step(DT)) {
      counts[e.type] = (counts[e.type] ?? 0) + 1;
      if (e.type === 'finish') first ||= race.t;
    }
    each?.(race);
  }
  return { race, counts, first };
}

test('course: about a kilometre downhill, no dead spots', () => {
  assert.ok(track.finish > 1000 && track.finish < 1200, `${track.finish} m`);
  const sm = track.samples;
  assert.ok(sm[0]!.y - sm.at(-1)!.y > 250);
  // over 60 m it always goes down, whatever the rollers do
  for (let i = 0; i + 30 < sm.length; i++) assert.ok(sm[i]!.y - sm[i + 30]!.y > 1, `flat at ${sm[i]!.s} m`);
});

test('20 racers all finish, with contact but without a pile of crashes', () => {
  const { race, counts, first } = run(20);
  assert.ok(race.done(), 'somebody never arrived');
  assert.deepEqual(race.riders.map((r) => r.place).sort((a, b) => a - b), Array.from({ length: 20 }, (_, i) => i + 1));
  assert.ok(first > 40 && first < 80, `winner after ${first.toFixed(1)} s`);
  assert.ok((counts.bump ?? 0) > 3, 'no contact at all');
  assert.ok((counts.crash ?? 0) + (counts.net ?? 0) < 20, JSON.stringify(counts));
});

test('nobody drops out of the picture: the pack stays together', () => {
  let worst = 0;
  const { race } = run(6, (r) => {
    r.riders[0]!.input = { steer: 0, tuck: 0, jump: false };
    r.riders[0]!.bot = false; // a phone nobody holds
    const racing = r.riders.filter((x) => !x.place);
    const lead = Math.max(...racing.map((x) => x.state.s));
    if (lead < track.finish - 30) worst = Math.max(worst, ...racing.map((x) => lead - x.state.s));
  });
  assert.ok(worst <= PACK + 2, `${worst.toFixed(0)} m behind`);
  assert.ok(race.done(true) || race.riders[0]!.place === 0);
});

test('two on the same spot push each other apart', () => {
  const race = new Race(track);
  const [a, b] = [race.add(1, 'A'), race.add(2, 'B')];
  race.line();
  for (const r of [a, b]) Object.assign(r.state, { s: 200, d: 0, v: 15, y: track.sampleAt(200).y });
  for (let i = 0; i < 30; i++) race.step(DT);
  assert.ok(Math.abs(a.state.d - b.state.d) > 0.6);
});

test('the bend help carries people through, but nobody wins without steering', () => {
  const race = new Race(track);
  for (let i = 0; i < 8; i++) race.add(i, `F${i}`, i !== 3);
  race.line();
  const me = race.riders[3]!;
  let nets = 0;
  while (!race.done(true) && race.t < 150) {
    me.input.tuck = 1;
    for (const e of race.step(DT)) if (e.rider === me && (e.type === 'net' || e.type === 'crash')) nets++;
  }
  assert.ok(me.place > 4, `place ${me.place}`);
  assert.ok(nets <= 3, `${nets} times in the net`);
});
