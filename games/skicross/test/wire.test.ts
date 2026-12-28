import { test } from 'node:test';
import assert from 'node:assert/strict';
import { autopilot } from '../../ski/src/physics.ts';
import { Track } from '../../ski/src/track.ts';
import { SKICROSS } from '../src/course.ts';
import { Race } from '../src/race.ts';
import { BOT, LOCAL, pack, RIVAL, swap, unpack, waiting } from '../src/wire.ts';

const track = new Track(SKICROSS);
const DT = 1 / 60;
const LINE = [BOT, LOCAL, BOT + 1, BOT + 2, RIVAL, BOT + 3, BOT + 4, BOT + 5];

function side(host: boolean): Race {
  const race = new Race(track);
  for (const id of LINE) race.add(host ? id : swap(id), `F${id}`, id >= BOT);
  race.line();
  for (const r of race.riders) if (host ? r.id === RIVAL : r.id !== LOCAL) r.remote = waiting(r);
  return race;
}

/** Two devices with `delay` seconds between them; `cut` ends the connection at that time. */
function play(delay: number, cut = Infinity) {
  const [host, guest] = [side(true), side(false)];
  const post: { at: number; to: Race; text: string }[] = [];
  let gap = 0;
  let longest = 0;
  let t = 0;
  for (let i = 0; t < 120 && !(host.done() && guest.done()); i++, t = i * DT) {
    while (post.length && post[0]!.at <= t) {
      const { to, text } = post.shift()!;
      for (const [id, m] of unpack(text)!.riders) {
        const r = to.riders.find((x) => x.id === id)!;
        assert.ok(r.remote, `reports only racers of its own, not ${id}`);
        m.age = delay;
        r.remote = m;
      }
    }
    for (const [race, skill] of [[host, 0.97], [guest, 0.93]] as const) {
      const me = race.riders.find((r) => r.id === LOCAL)!;
      me.input = { ...autopilot(race.world, me.state, skill), jump: false };
      race.step(DT);
    }
    if (i % 3 === 0 && t < cut) {
      for (const [from, to] of [[host, guest], [guest, host]] as const) {
        const text = pack(from, 1);
        longest = Math.max(longest, text.length);
        post.push({ at: t + delay, to, text });
      }
    }
    if (t > 3 && t < cut) for (const r of host.riders) if (!r.place) gap = Math.max(gap, Math.abs(r.state.s - guest.riders.find((x) => x.id === swap(r.id))!.state.s));
  }
  return { host, guest, gap, longest, t };
}

test('two devices see the same race and the same places', () => {
  for (const delay of [0.03, 0.15]) {
    const { host, guest, gap, longest } = play(delay);
    assert.ok(host.done() && guest.done(), 'both races end');
    assert.ok(longest < 1000, `${longest} bytes, the relay takes 1024`);
    const places = (r: Race, flip: boolean) => r.order().map((x) => (flip ? swap(x.id) : x.id));
    assert.deepEqual(places(guest, true), places(host, false));
    assert.ok(gap < 10, `${gap.toFixed(1)} m apart at ${delay} s`);
  }
});

test('connection gone: the computer drives on and both races end', () => {
  const { host, guest } = play(0.05, 20);
  assert.ok(host.done() && guest.done());
});

test('strange messages are refused', () => {
  for (const bad of ['', '[]', 'null', '{"n":1}', '{"n":1,"r":[[1]]}', '{"n":1,"r":[[100,1e9,0,0,0,0,0,0,0,0,0,0,0]]}', '{"n":1,"r":[[100,"5",0,0,0,0,0,0,0,0,0,0,0]]}']) assert.equal(unpack(bad), null, bad);
});
