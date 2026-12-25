import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MotionController } from '../controller.ts';
import { axisAngle } from '../quat.ts';
import type { MotionFrame } from '../motion.ts';

const frame = (t: number, extra: Partial<MotionFrame> = {}): MotionFrame => ({ t, q: [1, 0, 0, 0], gyro: [0, 0, 0], accel: [0, 0, 1], button: false, ...extra });

test('button: short press on release, long press once while held', () => {
  const c = new MotionController();
  assert.equal(c.feed(frame(0, { button: true })).button, null);
  assert.equal(c.feed(frame(300)).button, 'short');
  c.feed(frame(1000, { button: true }));
  assert.equal(c.feed(frame(1500, { button: true })).button, null);
  assert.equal(c.feed(frame(1900, { button: true })).button, 'long');
  assert.equal(c.feed(frame(2500, { button: true })).button, null);
  assert.equal(c.feed(frame(2600)).button, null);
});

test('swings are reported with their age relative to the newest frame', () => {
  const c = new MotionController();
  const out = [];
  for (let t = 0; t <= 500; t += 10) {
    const rate = t <= 300 ? 900 * Math.sin((Math.PI * t) / 300) : 0;
    out.push(...c.feed(frame(t, { gyro: [0, 0, rate] })).swings);
  }
  assert.equal(out.length, 1);
  assert.equal(out[0]!.side, 'forehand');
  assert.ok(out[0]!.ageMs > 100 && out[0]!.ageMs < 250, `age ${out[0]!.ageMs}`);
});

test('steering follows calibrated tilt and pauses during a swing', () => {
  const c = new MotionController();
  const tilt = axisAngle([0, 1, 0], (25 * Math.PI) / 180);
  c.feed(frame(0, { q: tilt }));
  assert.ok(c.steer() > 0.6);
  c.calibrate();
  assert.equal(c.steer(), 0);
  c.feed(frame(10, { q: tilt, gyro: [0, 0, 800] }));
  assert.equal(c.steer(), 0);
});

test('racket orientation is relative to the calibrated pose in three.js axes', () => {
  const c = new MotionController();
  assert.equal(c.racket(), null);
  const q = axisAngle([0, 0, 1], 0.5);
  c.feed(frame(0, { q }));
  c.calibrate();
  const r = c.racket()!;
  assert.ok(Math.abs(r[0] - 1) < 1e-9);
});

test('a phone with 60 values a second is enough for the swing: speed within 6 %, contact within 12 ms', () => {
  // forward swings from calm to hard, the sensor clock starts anywhere between two values and jitters by 3 ms
  for (const hz of [100, 60]) {
    for (const [peak, ms] of [[500, 320], [900, 240], [1400, 180]] as const) {
      for (let phase = 0; phase < 1; phase += 0.1) {
        const c = new MotionController();
        const out = [];
        for (let i = 0; i < hz; i++) {
          const t = Math.round(((i + phase) * 1000) / hz + ((i * 7) % 5) * 0.75);
          const rate = t < ms ? peak * Math.sin((Math.PI * t) / ms) : 0;
          out.push(...c.feed(frame(t, { gyro: [0, 0, rate] })).swings.map((s) => ({ ...s, at: s.t })));
        }
        assert.equal(out.length, 1, `${hz} Hz, ${peak} °/s`);
        const best = 60 + ((peak - 350) * 100) / 850;
        assert.ok(Math.abs(out[0]!.speedKmh / Math.min(180, best) - 1) < 0.06, `${hz} Hz: ${out[0]!.speedKmh} statt ${best} km/h`);
        assert.ok(Math.abs(out[0]!.at - ms / 2) <= 12, `${hz} Hz: Treffpunkt ${out[0]!.at} statt ${ms / 2} ms`);
      }
    }
  }
});

test('changing the controller: a clock far in the past does not block swings', () => {
  const c = new MotionController();
  const swing = (t0: number): number => {
    let n = 0;
    for (let t = 0; t <= 500; t += 16) n += c.feed(frame(t0 + t, { gyro: [0, 0, t <= 300 ? 900 * Math.sin((Math.PI * t) / 300) : 0] })).swings.length;
    return n;
  };
  assert.equal(swing(1_000_000), 1);
  assert.equal(swing(900_000), 1);
});
