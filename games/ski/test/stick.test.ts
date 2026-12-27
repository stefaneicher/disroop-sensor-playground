import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COURSES } from '../src/courses.ts';
import { autopilot, startSkier, stepSkier, type SkiInput, type World } from '../src/physics.ts';
import { Stick, type StickKeys } from '../src/stick.ts';
import { Track } from '../src/track.ts';

const NONE: StickKeys = { left: false, right: false, up: false, down: false };
const hold = (s: Stick, k: Partial<StickKeys>, seconds: number): void => {
  for (let t = 0; t < seconds; t += 1 / 60) s.update({ ...NONE, ...k }, 1 / 60);
};

test('keys: a tap steers a little, holding steers fully, letting go returns to the middle', () => {
  const s = new Stick();
  hold(s, { left: true }, 0.1);
  assert.ok(s.steer < -0.2 && s.steer > -0.5, `${s.steer}`);
  hold(s, { left: true }, 1);
  assert.ok(s.steer < -0.95);
  hold(s, {}, 0.6);
  assert.equal(s.steer, 0);
});

test('circle: down is the tuck, up the brake, sideways neither', () => {
  const s = new Stick();
  s.drag({ x: 0, y: 1 });
  hold(s, {}, 0.4);
  assert.deepEqual([s.tuck, s.brake], [1, 0]);
  s.drag({ x: 0, y: -1 });
  hold(s, {}, 0.4);
  assert.deepEqual([s.tuck, s.brake], [0, 1]);
  s.drag({ x: 0.97, y: 0.2 });
  hold(s, {}, 0.4);
  assert.deepEqual([s.tuck, s.brake], [0, 0]);
  assert.ok(s.steer > 0.95);
  s.drag({ x: Math.SQRT1_2, y: Math.SQRT1_2 });
  hold(s, {}, 0.4);
  assert.ok(s.tuck === 1 && s.steer > 0.85, 'steer and tuck together');
});

function ride(w: World, input: SkiInput) {
  const k = startSkier(w.track);
  while (!k.finished && k.t < 500) stepSkier(w, k, input, 1 / 60);
  return k;
}

for (const def of COURSES) test(`${def.id}: the bend help forgives letting go, but does not race by itself`, () => {
  const track = new Track(def);
  const w: World = { track, gates: track.gates() };
  const plain = ride(w, { steer: 0, tuck: 1, jump: false });
  const helped = ride(w, { steer: 0, tuck: 1, jump: false, help: 1 });
  assert.ok(helped.crashes < plain.crashes / 2, `${helped.crashes} vs ${plain.crashes}`);
  assert.ok(helped.t + helped.penalty > def.goldTime * 1.1, `no gold medal for free: ${helped.t + helped.penalty}`);
});

test('the brake takes off speed, and a slow skier does not stick to the net', () => {
  const track = new Track(COURSES[0]!);
  const w: World = { track, gates: track.gates() };
  const k = startSkier(track);
  while (k.s < 1500) stepSkier(w, k, autopilot(w, k), 1 / 60);
  const v = k.v;
  for (let i = 0; i < 120; i++) stepSkier(w, k, { steer: 0, tuck: 0, jump: false, brake: 1, help: 1 }, 1 / 60);
  assert.ok(k.v < v - 8, `${v} -> ${k.v}`);
  // the net narrows on the Lauberhorn: this ride once touched it 7500 times
  const slow = ride(w, { steer: 0, tuck: 0, jump: false, help: 1 });
  assert.ok(slow.finished && slow.crashes < 40, `${slow.crashes} touches`);
});
