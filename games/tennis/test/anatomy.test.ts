import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clampArmDirection, clampJoint, LIMITS } from '../src/gfx/anatomy.ts';

const deg = (d: number) => (d * Math.PI) / 180;

test('elbow and knee are hinges without hyperextension', () => {
  assert.deepEqual(clampJoint('elbowR', [-0.4, 0, 0.5]), [0, 0, 0]);
  assert.ok(Math.abs(clampJoint('elbowR', [3, 0, 0])[0] - deg(145)) < 1e-9);
  assert.deepEqual(clampJoint('kneeL', [0.3, 0.2, -0.2]), [0, 0, 0]);
  assert.ok(Math.abs(clampJoint('kneeR', [-3, 0, 0])[0] + deg(140)) < 1e-9);
});

test('left side mirrors the right in y and z', () => {
  const r = LIMITS.shoulderR!;
  const l = LIMITS.shoulderL!;
  assert.deepEqual(l[0], r[0]);
  assert.deepEqual(l[2], [-r[2][1], -r[2][0]]);
  assert.deepEqual(l[1], [-r[1][1], -r[1][0]]);
});

test('unknown joints are left untouched; ranges are well-formed', () => {
  assert.deepEqual(clampJoint('tail', [9, 9, 9]), [9, 9, 9]);
  for (const [name, axes] of Object.entries(LIMITS)) for (const [lo, hi] of axes) assert.ok(lo <= hi, name);
});

test('the upper arm cannot point far behind the back or across the chest', () => {
  const back = clampArmDirection({ x: 0, y: 0, z: 1 });
  assert.ok(back.z <= 0.7 + 1e-6);
  assert.ok(Math.abs(Math.hypot(back.x, back.y, back.z) - 1) < 1e-9);
  const across = clampArmDirection({ x: -1, y: 0, z: 0 });
  assert.ok(across.x >= -0.7 - 1e-6);
  const fine = clampArmDirection({ x: 0, y: 0, z: -1 });
  assert.deepEqual([fine.x, fine.y, fine.z], [0, 0, -1]);
});
