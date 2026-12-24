import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseFrame } from '../motion.ts';
import { phoneFrame, touchFrame, type PhoneReading } from '../phone.ts';
import { pitchDeg, rollDeg, rotate } from '../quat.ts';

const flat: PhoneReading = { t: 1, alpha: 0, beta: 0, gamma: 0, rate: { alpha: 0, beta: 0, gamma: 0 }, accel: [0, 0, 9.81], screenAngle: 0, button: false };
const near = (a: number, b: number, m = '') => assert.ok(Math.abs(a - b) < 1e-6, `${m}: ${a} statt ${b}`);

test('a phone lying flat reads like the Thingy: no tilt, 1 g up, valid frame', () => {
  const f = phoneFrame(flat);
  near(rollDeg(f.q), 0);
  near(pitchDeg(f.q), 0);
  near(f.accel[2], 1);
  assert.ok(parseFrame(JSON.stringify(f)));
});

test('right edge down is positive roll, top edge up is positive pitch', () => {
  near(rollDeg(phoneFrame({ ...flat, gamma: 20 }).q), 20, 'roll');
  near(pitchDeg(phoneFrame({ ...flat, beta: 15 }).q), 15, 'pitch');
});

test('held sideways, the axes follow the screen', () => {
  // turned left: the right edge of the picture is the bottom edge of the phone, so top edge up = picture right side down
  near(rollDeg(phoneFrame({ ...flat, beta: 25, screenAngle: 90 }).q), 25, 'turned left');
  near(rollDeg(phoneFrame({ ...flat, beta: 25, screenAngle: 270 }).q), -25, 'turned right');
});

test('held sideways, tipping the top of the picture away is nose down', () => {
  near(pitchDeg(phoneFrame({ ...flat, gamma: 30, screenAngle: 90 }).q), -30, 'turned left: right edge of the phone down');
  near(pitchDeg(phoneFrame({ ...flat, gamma: -30, screenAngle: 270 }).q), -30, 'turned right: left edge down');
});

test('touch steering gives a clear tilt to the right side', () => {
  assert.ok(rollDeg(touchFrame(1, 1, false).q) > 32 && rollDeg(touchFrame(1, -1, false).q) < -32);
  assert.ok(touchFrame(1, 0, true).button);
});

test('turning about the vertical stays vertical in every screen orientation (forehand / backhand)', () => {
  for (const screenAngle of [0, 90, 180, 270]) {
    const f = phoneFrame({ ...flat, alpha: 70, beta: 40, gamma: 10, screenAngle });
    const g = phoneFrame({ ...flat, alpha: 70, beta: 40, gamma: 10, screenAngle: 0, rate: { alpha: 100, beta: 200, gamma: -300 } });
    const h = phoneFrame({ ...flat, alpha: 70, beta: 40, gamma: 10, screenAngle, rate: { alpha: 100, beta: 200, gamma: -300 } });
    const a = rotate(g.q, g.gyro);
    const b = rotate(h.q, h.gyro);
    for (let i = 0; i < 3; i++) near(b[i]!, a[i]!, `world gyro ${screenAngle}`);
    near(Math.hypot(...f.q), 1);
  }
});

test('iOS reports gravity with the opposite sign', () => {
  near(phoneFrame({ ...flat, accel: [0, 0, -9.81] }).accel[2], 1);
});
