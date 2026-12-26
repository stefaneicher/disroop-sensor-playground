/**
 * Path of the racket during a stroke, in the figure's frame (+x right, -z forward, feet at the origin).
 * The contact is not a fixed pose: it is computed from the ball, so the middle of the strings meets it exactly.
 * Pure geometry, no scene objects.
 */
import * as THREE from 'three';

export type StrokeKind = 'forehand' | 'backhand' | 'serve';

/** Racket held in the hand: wrist position, direction wrist -> racket head, normal of the strings. */
export interface Grip {
  w: THREE.Vector3;
  a: THREE.Vector3;
  n: THREE.Vector3;
}

export const HEAD = 0.56; // m from the wrist to the middle of the strings
export const UPPER_ARM = 0.28;
export const FOREARM = 0.26;
const ARM = (UPPER_ARM + FOREARM) * 0.985;

const v = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const grip = (w: [number, number, number], a: [number, number, number], n: [number, number, number]): Grip => ({ w: v(...w), a: v(...a).normalize(), n: v(...n).normalize() });

interface Keys {
  /** Racket taken back, waiting. */
  back: Grip;
  /** Preferred racket direction at contact and just before it (head lags behind the hand). */
  hit: THREE.Vector3;
  lag: THREE.Vector3;
  /** Way of the hand through the contact zone. */
  drive: THREE.Vector3;
  after: THREE.Vector3;
  finish: Grip;
}

const KEYS: Record<StrokeKind, Keys> = {
  // semi-open forehand: racket up and back, drops below the ball, brushes up, wraps over the left shoulder
  forehand: {
    back: grip([0.5, 1.22, 0.3], [0.42, 0.74, 0.52], [-0.5, 0.1, -0.85]),
    hit: v(0.93, -0.12, -0.1), lag: v(0.6, -0.42, 0.68), drive: v(-0.1, 0.2, -0.27), after: v(0.3, 0.42, -0.86),
    finish: grip([-0.16, 1.44, -0.24], [-0.45, 0.1, 0.89], [-0.8, 0.2, -0.4]),
  },
  // two-handed backhand: from the left hip through the ball over the right shoulder
  backhand: {
    back: grip([-0.3, 1.05, -0.06], [-0.55, 0.45, 0.7], [0.6, 0.1, -0.8]),
    hit: v(-0.94, -0.14, -0.12), lag: v(-0.66, -0.42, 0.62), drive: v(0.1, 0.2, -0.24), after: v(-0.3, 0.42, -0.86),
    finish: grip([0.26, 1.42, -0.26], [0.5, 0.2, 0.84], [0.8, 0.2, -0.4]),
  },
  // serve: trophy position, racket drops behind the back, full stretch, down past the left leg
  serve: {
    back: grip([0.42, 1.5, 0.12], [-0.12, 0.92, 0.38], [0.3, 0.2, -0.9]),
    hit: v(0.05, 0.98, -0.12), lag: v(0.3, -0.6, 0.74), drive: v(-0.02, 0.2, -0.16), after: v(-0.15, 0.35, -0.92),
    finish: grip([-0.24, 0.92, -0.42], [-0.35, -0.82, 0.3], [0.5, 0.1, -0.85]),
  },
};

const FACE = v(0, 0.07, -1); // the strings look at the opponent's court

/** Racket position in which the middle of the strings is at `ball`, reachable from the shoulder `s`. */
export function contactGrip(kind: StrokeKind, ball: THREE.Vector3, s: THREE.Vector3): Grip {
  const pref = KEYS[kind].hit;
  const reach = ball.clone().sub(s).normalize();
  const a = pref.clone();
  const w = v(0, 0, 0);
  for (let k = 0; k <= 1.0001; k += 0.05) { // turn the racket towards the ball until the arm is long enough
    a.copy(pref).lerp(reach, k).normalize();
    w.copy(ball).addScaledVector(a, -HEAD);
    const d = w.distanceTo(s);
    if (d <= ARM && d >= 0.16) break;
  }
  const n = FACE.clone().addScaledVector(a, -FACE.dot(a)).normalize();
  return { w, a, n };
}

const bez = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, k: number): THREE.Vector3 =>
  a.clone().multiplyScalar((1 - k) ** 2).addScaledVector(b, 2 * k * (1 - k)).addScaledVector(c, k * k);
const mix = (p: Grip, q: Grip, k: number): Grip => ({ w: p.w.clone().lerp(q.w, k), a: p.a.clone().lerp(q.a, k).normalize(), n: p.n.clone().lerp(q.n, k).normalize() });

export const FOLLOW = 0.34; // s from contact to the end of the follow-through

export interface StrokeTime {
  /** 0..1 racket taken back (before the forward swing). */
  back: number;
  /** 0..1 forward swing, 1 = contact; null while waiting. */
  forward: number | null;
  /** Seconds since contact, < 0 before. */
  since: number;
}

/** Racket at a moment of the stroke. `rest` = racket of the ready position, `from` = where the forward swing started. */
export function strokeGrip(kind: StrokeKind, slice: boolean, time: StrokeTime, ball: THREE.Vector3, shoulder: THREE.Vector3, rest: Grip, from: Grip | null): Grip {
  const K = KEYS[kind];
  if (time.forward === null) return mix(rest, K.back, time.back);
  const c = contactGrip(kind, ball, shoulder);
  const drive = slice && kind !== 'serve' ? v(K.drive.x * 0.4, -0.12, -0.32) : K.drive; // slice: high to low
  if (time.since < 0) {
    const u = 0.45 * time.forward + 0.55 * time.forward ** 2; // moves at once and accelerates into the ball
    const start = from ?? K.back;
    return { w: bez(start.w, c.w.clone().sub(drive), c.w, u), a: bez(start.a, K.lag, c.a, u).normalize(), n: bez(start.n, c.n, c.n, u).normalize() };
  }
  const u = Math.min(1, time.since / FOLLOW);
  const k = 1 - (1 - u) ** 2.2; // fast out of the contact, then runs out
  const end = slice && kind !== 'serve' ? { w: c.w.clone().add(v(0, 0.05, -0.3)), a: v(c.a.x * 0.6, 0.45, -0.7).normalize(), n: v(0, 0.75, -0.65) } : K.finish;
  return { w: bez(c.w, c.w.clone().add(drive), end.w, k), a: bez(c.a, K.after, end.a, k).normalize(), n: bez(c.n, c.n, end.n, k).normalize() };
}
