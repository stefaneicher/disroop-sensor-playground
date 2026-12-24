/**
 * Phone sensors to MotionFrame: the browser's deviceorientation / devicemotion values in the same axes as the Thingy
 * (X right, Y forward / top edge, Z out of the screen; world Z up). Pure math, the events are read by the pad page.
 */
import type { MotionFrame } from './motion.ts';
import { axisAngle, conj, mul, normalize, rotate, type Quat, type Vec3 } from './quat.ts';

const RAD = Math.PI / 180;
const G = 9.81;

export interface PhoneReading {
  t: number; // Unix ms
  /** deviceorientation in degrees. */
  alpha: number;
  beta: number;
  gamma: number;
  /** devicemotion.rotationRate in °/s (alpha about Z, beta about X, gamma about Y). */
  rate: { alpha: number; beta: number; gamma: number };
  /** devicemotion.accelerationIncludingGravity in m/s². */
  accel: Vec3;
  /** screen.orientation.angle: 0 upright, 90 turned to the left, 270 turned to the right. */
  screenAngle: number;
  button: boolean;
}

/** Orientation device -> world from the W3C angles (intrinsic Z-X'-Y''). */
export function orientation(alpha: number, beta: number, gamma: number): Quat {
  return mul(mul(axisAngle([0, 0, 1], alpha * RAD), axisAngle([1, 0, 0], beta * RAD)), axisAngle([0, 1, 0], gamma * RAD));
}

export function phoneFrame(r: PhoneReading): MotionFrame {
  const device = orientation(r.alpha, r.beta, r.gamma);
  // axes follow the picture on the screen: "right" stays right when the phone is held sideways
  const turn = axisAngle([0, 0, 1], r.screenAngle * RAD);
  let accel: Vec3 = [r.accel[0] / G, r.accel[1] / G, r.accel[2] / G];
  // iOS reports the acceleration with the opposite sign: compare with where up is
  const up = rotate(conj(device), [0, 0, 1]);
  if (accel[0] * up[0] + accel[1] * up[1] + accel[2] * up[2] < -0.5) accel = [-accel[0], -accel[1], -accel[2]];
  return {
    t: r.t,
    q: normalize(mul(device, conj(turn))),
    gyro: rotate(turn, [r.rate.beta, r.rate.gamma, r.rate.alpha]),
    accel: rotate(turn, accel),
    button: r.button,
  };
}

/** A frame from touch instead of sensors: `steer` -1..1 becomes a tilt that gives full lock in every game. */
export function touchFrame(t: number, steer: number, button: boolean): MotionFrame {
  const q = axisAngle([0, 1, 0], Math.max(-1, Math.min(1, steer)) * 34 * RAD);
  return { t, q, gyro: [0, 0, 0], accel: rotate(conj(q), [0, 0, 1]), button };
}
