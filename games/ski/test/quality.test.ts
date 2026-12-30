import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Quality } from '../src/quality.ts';

const run = (q: Quality, fps: number, seconds: number) => {
  for (let i = 0; i < seconds * fps; i++) q.frame(1 / fps);
};

test('quality: a fast device keeps full resolution and all effects', () => {
  const q = new Quality(1.5, true);
  run(q, 60, 30);
  assert.deepEqual([q.scale, q.effects], [1.5, true]);
});

test('quality: a slow device loses resolution first, then the effects, and never drops below 65 %', () => {
  const q = new Quality(1, true);
  run(q, 30, 5);
  assert.ok(q.scale < 1 && q.effects);
  run(q, 30, 20);
  assert.deepEqual([q.scale, q.effects], [0.65, false]);
});

test('quality: resolution returns when there is time, the effects stay off', () => {
  const q = new Quality(1, true);
  run(q, 30, 25);
  run(q, 60, 30);
  assert.deepEqual([q.scale, q.effects], [1, false]);
});
