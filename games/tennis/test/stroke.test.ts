import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { contactGrip, FOLLOW, FOREARM, HEAD, strokeGrip, UPPER_ARM, type Grip, type StrokeKind } from '../src/gfx/stroke.ts';

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const shoulder = v(0.2, 1.42, -0.02);
const balls: [StrokeKind, THREE.Vector3][] = [
  ['forehand', v(0.82, 1, -0.42)], ['forehand', v(0.7, 0.6, 0)], ['forehand', v(0.9, 1.4, -0.6)],
  ['backhand', v(-0.58, 1, -0.42)], ['backhand', v(-0.6, 0.7, -0.2)], ['serve', v(0.22, 2.45, -0.28)],
];
const rest: Grip = { w: v(0.25, 1.1, -0.35), a: v(0, 0.3, -1).normalize(), n: v(1, 0, 0) };

test('the middle of the strings meets the ball, the arm is long enough, the strings face the court', () => {
  for (const [kind, ball] of balls) {
    const g = contactGrip(kind, ball, shoulder);
    assert.ok(g.w.clone().addScaledVector(g.a, HEAD).distanceTo(ball) < 1e-6, kind);
    assert.ok(g.w.distanceTo(shoulder) <= UPPER_ARM + FOREARM, `${kind} ${ball.toArray()}: wrist ${g.w.distanceTo(shoulder).toFixed(2)} m from the shoulder`);
    assert.ok(Math.abs(g.a.dot(g.n)) < 1e-6 && g.n.z < -0.6, `${kind}: strings look ${g.n.toArray().map((x) => x.toFixed(2))}`);
  }
});

test('the racket passes through the contact without a jump and moves forward through the ball', () => {
  for (const [kind, ball] of balls) {
    const head = (forward: number | null, since: number) => {
      const g = strokeGrip(kind, false, { back: 1, forward, since }, ball, shoulder, rest, null);
      return g.w.clone().addScaledVector(g.a, HEAD);
    };
    const before = head(0.999, -0.0001);
    const after = head(1, 0.0001);
    assert.ok(before.distanceTo(after) < 0.03, `${kind}: jump of ${before.distanceTo(after).toFixed(3)} m`);
    assert.ok(head(0.9, -0.012).z > ball.z, `${kind}: comes from behind the ball`);
    assert.ok(head(1, 0.03).z < ball.z, `${kind}: goes on towards the net`);
    assert.ok(head(1, FOLLOW).distanceTo(ball) > 0.4, `${kind}: follow-through`);
  }
});
