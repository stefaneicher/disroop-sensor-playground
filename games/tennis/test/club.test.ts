import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Club, LOST_S, READY_S } from '../src/core/club.ts';

const club = (n: number): Club => {
  const c = new Club();
  ['Anna', 'Beat', 'Cleo', 'Dino'].slice(0, n).forEach((name, i) => c.join(i + 1, name));
  return c;
};
const ids = (c: Club): number[] => c.list.map((m) => m.id);

test('das Match beginnt, wenn beide getippt haben', () => {
  const c = club(3);
  assert.equal(c.tap(3), false, 'wartet noch');
  assert.equal(c.tap(1), false);
  assert.equal(c.tap(2), true);
  assert.equal(c.playing, true);
});

test('wer gewinnt bleibt, die nächste Person kommt', () => {
  const c = club(3);
  c.tap(1);
  c.tap(2);
  c.end(1);
  assert.deepEqual(ids(c), [2, 3, 1]);
  assert.ok(c.list.every((m) => !m.ready));
});

test('zu zweit spielen dieselben nochmals', () => {
  const c = club(2);
  c.tap(1);
  c.tap(2);
  c.end(0);
  assert.deepEqual(ids(c), [1, 2]);
});

test('verlorenes Handy: kurze Frist, danach ist der Platz frei', () => {
  const c = club(3);
  c.tap(1);
  c.tap(2);
  c.leave(1);
  assert.equal(c.step(LOST_S - 1), null);
  c.join(1, 'Anna');
  assert.equal(c.step(LOST_S), null, 'rechtzeitig zurück');
  c.leave(1);
  assert.equal(c.step(LOST_S + 0.1), 'abort');
  c.end(null);
  assert.deepEqual(ids(c), [2, 3]);
});

test('wer nicht tippt, macht Platz; ohne Wartende drängt niemand', () => {
  const two = club(2);
  assert.equal(two.step(READY_S + 1), null);
  const c = club(4);
  c.tap(1);
  assert.equal(c.step(READY_S + 1), 'next');
  assert.deepEqual(ids(c), [1, 3, 4, 2]);
  assert.equal(c.list[0]!.ready, true);
});
