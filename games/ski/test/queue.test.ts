import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DayTimes, LOST_S, Queue, RUN_S, TURN_S } from '../src/queue.ts';

test('einer nach dem anderen, nur wer dran ist startet', () => {
  const q = new Queue();
  q.join(1, 'Anna');
  q.join(2, 'Beat');
  assert.equal(q.tap(2), false);
  assert.equal(q.tap(1), true);
  assert.equal(q.racer?.name, 'Anna');
  assert.equal(q.tap(2), false, 'Piste belegt');
  q.end();
  assert.equal(q.tap(2), true);
});

test('wer nicht tippt, rückt ans Ende; allein drängt niemand', () => {
  const q = new Queue();
  q.join(1, 'Anna');
  assert.equal(q.step(TURN_S + 1), null);
  q.join(2, 'Beat');
  assert.equal(q.step(TURN_S + 1), 'next');
  assert.deepEqual(q.waiting.map((g) => g.id), [2, 1]);
});

test('verlorenes Handy: kurze Frist, dann ist die Piste frei', () => {
  const q = new Queue();
  q.join(1, 'Anna');
  q.tap(1);
  q.leave(1);
  assert.equal(q.step(LOST_S - 1), null);
  q.join(1, 'Anna');
  assert.equal(q.step(LOST_S), null, 'rechtzeitig zurück');
  q.leave(1);
  assert.equal(q.step(LOST_S + 0.1), 'abort');
});

test('niemand blockiert den Stand', () => {
  const q = new Queue();
  q.join(1, 'Anna');
  q.tap(1);
  assert.equal(q.step(RUN_S + 1), 'abort');
});

test('doppelt anmelden ändert nur den Namen, wer geht macht Platz', () => {
  const q = new Queue();
  q.join(1, 'Anna');
  q.join(2, '');
  q.join(1, 'Ann');
  assert.deepEqual(q.waiting, [{ id: 1, name: 'Ann' }, { id: 2, name: 'Handy 2' }]);
  q.leave(1);
  assert.equal(q.tap(2), true);
});

test('Tagesbestzeiten: eine Zeit je Name, schnellste zuerst', () => {
  const d = new DayTimes('test');
  assert.equal(d.add('Anna', 150), 1);
  assert.equal(d.add('Beat', 140), 1);
  assert.equal(d.add('anna', 160), 2);
  assert.deepEqual(d.top(), [{ name: 'Beat', time: 140 }, { name: 'Anna', time: 150 }]);
  assert.equal(d.add('Anna', 130), 1);
});
