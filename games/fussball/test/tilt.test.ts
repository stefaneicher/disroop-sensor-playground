import assert from 'node:assert/strict';
import { test } from 'node:test';
import { axisAngle } from '../../../input/quat.ts';
import { tilt } from '../src/core/tilt.ts';

const deg = (d: number): number => (d * Math.PI) / 180;

test('Handy als Tablett: rechts, nach vorne, ruhig, Sprint', () => {
  const right = tilt(axisAngle([0, 1, 0], deg(14)));
  assert.ok(right.x > 0.5 && Math.abs(right.z) < 0.01 && !right.sprint);
  const forward = tilt(axisAngle([1, 0, 0], deg(-30)));
  assert.ok(forward.z < -0.99 && forward.sprint, 'vordere Kante nach unten = nach oben im Bild');
  assert.deepEqual(tilt(axisAngle([1, 0, 0], deg(3))), { x: 0, z: 0, sprint: false });
});
