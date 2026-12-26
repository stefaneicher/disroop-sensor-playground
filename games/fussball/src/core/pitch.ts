/** Measures of the small-sided pitch (m) and the flight of the ball. x = length (home attacks +x), z = width, y = up. */
export const HL = 34; // half length
export const HW = 22; // half width
export const GW = 2.5; // half width of the goal
export const GH = 2.1;
export const GD = 1.6; // depth of the goal
export const BR = 0.11; // ball radius
export const BOX_L = 9; // penalty area
export const BOX_W = 10; // half its width
export const SPOT = 7.5; // penalty mark

const G = 9.81;
const DRAG = 0.0125; // 1/m, quadratic air drag of a football
const ROLL = 2.6; // m/s² rolling resistance on short grass
const GRASS = 0.018; // 1/m, the faster the more the grass brakes
const ARRIVE = 5; // m/s a pass still has at the team mate

export interface Ball {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Side spin: acceleration to the left of the flight per m/s. */
  curve: number;
}

/** One step of the free ball: gravity, drag, spin, bounce, rolling. Returns the speed of a bounce, else 0. */
export function flight(b: Ball, dt: number): number {
  const v = Math.hypot(b.vx, b.vy, b.vz);
  const onGround = b.y <= BR + 0.005 && Math.abs(b.vy) < 0.4;
  if (onGround) {
    const h = Math.hypot(b.vx, b.vz);
    const k = h > 0 ? Math.max(0, h - (ROLL + GRASS * h * h) * dt) / h : 0;
    b.vx *= k;
    b.vz *= k;
    b.vy = 0;
    b.y = BR;
  } else {
    const k = DRAG * v * dt;
    b.vx -= b.vx * k;
    b.vy -= b.vy * k + G * dt;
    b.vz -= b.vz * k;
    if (b.curve) {
      const [vx, vz] = [b.vx, b.vz];
      b.vx += vz * b.curve * dt;
      b.vz -= vx * b.curve * dt;
    }
  }
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  b.z += b.vz * dt;
  if (b.y >= BR || b.vy >= 0) return 0;
  const hit = -b.vy;
  b.y = BR;
  b.vy = hit > 0.9 ? hit * 0.58 : 0;
  b.vx *= 0.86;
  b.vz *= 0.86;
  b.curve *= 0.5;
  return hit;
}

/** Speed of a flat pass over d metres that still arrives with some pace. */
export const passSpeed = (d: number): number => Math.min(24, Math.sqrt((ARRIVE * ARRIVE + ROLL / GRASS) * Math.exp(2 * GRASS * d) - ROLL / GRASS));
/** Time a rolling ball needs for d metres. */
export const passTime = (d: number): number => (2 * d) / (passSpeed(d) + ARRIVE);

/** Upward speed so that a ball kicked with horizontal speed v is at height h after d metres. */
export function loft(d: number, h: number, v: number): number {
  let lo = -1;
  let hi = 16;
  for (let i = 0; i < 14; i++) {
    const vy = (lo + hi) / 2;
    const b: Ball = { x: 0, y: BR, z: 0, vx: v, vy, vz: 0, curve: 0 };
    for (let n = 0; n < 200 && b.x < d; n++) {
      flight(b, 0.02);
      if (b.y <= BR && vy > 0.4) break;
    }
    if (b.x < d - 0.4 || b.y < h) lo = vy;
    else hi = vy;
  }
  return (lo + hi) / 2;
}

/** Where a free ball comes through the plane x = px: null if it does not within `max` seconds. */
export function crossing(b: Ball, px: number, max: number): { t: number; y: number; z: number } | null {
  const c = { ...b };
  const from = Math.sign(px - c.x);
  if (from === 0 || Math.sign(c.vx) !== from) return null;
  for (let t = 0; t < max; t += 0.02) {
    flight(c, 0.02);
    if (Math.sign(px - c.x) !== from) return { t, y: c.y, z: c.z };
  }
  return null;
}
