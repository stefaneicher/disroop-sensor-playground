/**
 * Human range of motion for the procedural humanoid (Euler XYZ in radians, figure frame: +x right, -z forward,
 * limbs hang along -y). Values follow common clinical ranges (AAOS / Neutral-Null-Methode), slightly reduced at the
 * extremes so poses stay plausible. Right side is given; left mirrors y and z.
 *
 * Sign conventions in this rig:
 *  - shoulder/hip x > 0: limb swings forward (flexion), x < 0 backwards (extension)
 *  - right shoulder/hip z > 0: limb moves outward (abduction), z < 0 across the body (adduction)
 *  - elbow x > 0: forearm bends forward (flexion); the elbow is a hinge, y is forearm pronation/supination
 *  - knee x < 0: lower leg bends backwards (flexion); the knee is a hinge
 *  - ankle x > 0: toes up (dorsiflexion), x < 0: toes down (plantar flexion)
 */
export type Range = readonly [min: number, max: number];
export type Limits = readonly [x: Range, y: Range, z: Range];

const deg = (d: number) => (d * Math.PI) / 180;
const r = (a: number, b: number): Range => [deg(a), deg(b)];
const NONE: Range = [0, 0];

/** Right-side / central limits. */
const RIGHT: Record<string, Limits> = {
  spine: [r(-45, 30), r(-70, 70), r(-30, 30)],
  neck: [r(-50, 60), r(-80, 80), r(-40, 40)],
  // flexion up to 170° (overhead), extension 50°; humeral rotation ±80°; abduction 170°, adduction across 40°
  shoulder: [r(-50, 170), r(-80, 80), r(-40, 170)],
  // hinge: 0° (straight, no hyperextension) .. 145°; pronation/supination ±80° in the forearm
  elbow: [r(0, 145), r(-80, 80), NONE],
  // flexion/extension ±70°, small twist, radial 20° / ulnar 30° deviation
  wrist: [r(-70, 70), r(-10, 10), r(-20, 30)],
  hip: [r(-25, 120), r(-40, 40), r(-25, 45)],
  knee: [r(-140, 0), NONE, NONE],
  ankle: [r(-50, 25), r(-15, 15), r(-15, 15)],
};

const neg = (v: number) => 0 - v; // 0 - 0 is +0, unlike -0
const mirror = ([x, y, z]: Limits): Limits => [x, [neg(y[1]), neg(y[0])], [neg(z[1]), neg(z[0])]];

export const LIMITS: Record<string, Limits> = {
  spine: RIGHT.spine!,
  neck: RIGHT.neck!,
  shoulderR: RIGHT.shoulder!, shoulderL: mirror(RIGHT.shoulder!),
  elbowR: RIGHT.elbow!, elbowL: mirror(RIGHT.elbow!),
  wristR: RIGHT.wrist!, wristL: mirror(RIGHT.wrist!),
  hipR: RIGHT.hip!, hipL: mirror(RIGHT.hip!),
  kneeR: RIGHT.knee!, kneeL: mirror(RIGHT.knee!),
  ankleR: RIGHT.ankle!, ankleL: mirror(RIGHT.ankle!),
};

const clamp = (v: number, [lo, hi]: Range) => Math.min(hi, Math.max(lo, v));

/** Clamps an Euler triple in place to the joint's range; unknown joints are left untouched. */
export function clampJoint(joint: string, e: [number, number, number]): [number, number, number] {
  const l = LIMITS[joint];
  if (!l) return e;
  e[0] = clamp(e[0], l[0]);
  e[1] = clamp(e[1], l[1]);
  e[2] = clamp(e[2], l[2]);
  return e;
}

/** Live racket arm: natural elbow bend (rad) and where the arm may point (shoulder-parent frame, unit vector). */
export const LIVE_ELBOW_BEND = deg(25);
/** Humeral rotation the shoulder takes; the rest of the twist goes to forearm pronation/supination. */
export const SHOULDER_TWIST = deg(80);
export const FOREARM_TWIST = deg(80);

/**
 * Keeps the upper-arm direction inside the reachable cone of a right shoulder: not more than ~45° behind the body
 * (z <= 0.7) and not further across the chest than ~45° past the midline (x >= -0.7). Mutates and returns d.
 */
export function clampArmDirection(d: { x: number; y: number; z: number }, side: 1 | -1 = 1): { x: number; y: number; z: number } {
  const MAX_BACK = 0.7;
  const MAX_ACROSS = 0.7;
  let n = Math.hypot(d.x, d.y, d.z) || 1;
  d.x /= n; d.y /= n; d.z /= n;
  // Pin the violating component to its bound and rescale the other two to keep unit length. If they are ~0
  // (arm straight back / straight across), let the arm hang down instead.
  const pin = (get: () => number, set: (v: number) => void, bound: number, others: ['x' | 'y' | 'z', 'x' | 'y' | 'z']) => {
    if (get() <= bound) return;
    set(bound);
    const [a, b] = others;
    const rest = Math.hypot(d[a], d[b]);
    const want = Math.sqrt(1 - bound * bound);
    if (rest < 1e-6) { d[a] = 0; d[b] = 0; d.y = -want; return; }
    d[a] *= want / rest;
    d[b] *= want / rest;
  };
  pin(() => d.z, (v) => { d.z = v; }, MAX_BACK, ['x', 'y']);
  pin(() => -side * d.x, (v) => { d.x = -side * v; }, MAX_ACROSS, ['y', 'z']);
  pin(() => d.z, (v) => { d.z = v; }, MAX_BACK, ['x', 'y']); // the second pin may have raised z again
  n = Math.hypot(d.x, d.y, d.z) || 1;
  d.x /= n; d.y /= n; d.z /= n;
  return d;
}
