/** A tilted phone or sensor as a stick: right side down = to the right, far edge down = up the picture. */
import { pitchDeg, rollDeg, type Quat } from '../../../../input/quat.ts';

const DEAD = 5; // degrees
const FULL = 19;
const FAST = 25;

/** `q`: rotation since the neutral position. */
export function tilt(q: Quat): { x: number; z: number; sprint: boolean } {
  const [r, p] = [rollDeg(q), pitchDeg(q)];
  const deg = Math.hypot(r, p);
  if (deg < DEAD) return { x: 0, z: 0, sprint: false };
  const k = Math.min(1, (deg - DEAD) / (FULL - DEAD)) / deg;
  return { x: r * k, z: p * k, sprint: deg > FAST };
}
