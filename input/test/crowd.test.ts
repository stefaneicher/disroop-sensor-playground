import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanName, Crowd, parseCrowd } from '../crowd.ts';
import { TiltSteer, tuckFromPitch } from '../steer.ts';

test('messages of many phones: number of the sender, values within range', () => {
  assert.deepEqual(parseCrowd('{"s":0.5,"k":0,"from":3}'), { type: 'steer', from: 3, steer: 0.5, tuck: 0 });
  assert.deepEqual(parseCrowd('{"s":-9,"k":9,"from":3}'), { type: 'steer', from: 3, steer: -1, tuck: 1 });
  assert.deepEqual(parseCrowd('{"type":"room","code":"K7Q2","key":"a","pad":false,"pads":[1,4]}'), { type: 'room', code: 'K7Q2', key: 'a', pads: [1, 4] });
  for (const s of ['', '{', 'null', '3', '{"s":1,"k":1}', '{"s":"1","k":1,"from":2}', '{"type":"tap"}', '{"type":"tap","from":-1}', '{"type":"x","from":1}']) assert.equal(parseCrowd(s), null, s);
});

test('nicknames are one short line', () => {
  assert.equal(cleanName('  Zoë\n\u202e  B  '), 'Zoë B');
  assert.equal(cleanName('x'.repeat(50)).length, 12);
  assert.equal([...cleanName('🎿'.repeat(50))].length, 12);
  assert.equal(cleanName(7), '');
});

test('an old relay without numbered phones is recognised, a new one gets addressed messages', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const made: { url: string; sent: string[]; readyState: number; onmessage: (e: { data: string }) => void; onclose: (e: { code: number }) => void }[] = [];
  class Fake {
    static OPEN = 1;
    readyState = 1;
    sent: string[] = [];
    url: string;
    constructor(url: string) {
      this.url = url;
      made.push(this as never);
    }
    send(m: string): void { this.sent.push(m); }
    close(): void { (this as never as { onclose: (e: { code: number }) => void }).onclose({ code: 1000 }); }
  }
  t.mock.property(globalThis, 'WebSocket' as never, Fake as never);
  const on = { pad() {}, hello() {}, tap() {}, steer() {}, change() {} };
  const old = new Crowd({ url: 'ws://r', pad: 'http://p/' }, on, 'skicross');
  assert.equal(made[0]!.url, 'ws://r/api/room?max=20');
  made[0]!.onmessage({ data: '{"type":"room","code":"K7Q2","key":"abc","pad":false}' });
  t.mock.timers.tick(20000);
  assert.ok(old.outdated);
  assert.equal(made.length, 1, 'does not keep trying');

  const crowd = new Crowd({ url: 'ws://r', pad: 'http://p/' }, on, 'skicross');
  const ws = made[1]!;
  ws.onmessage({ data: '{"type":"room","code":"AB23","key":"k","pad":true,"pads":[2]}' });
  assert.equal(crowd.padUrl, 'http://p/#AB23-skicross');
  crowd.tell(2, { type: 'you', big: 'Los' });
  assert.equal(ws.sent.at(-1), '{"to":2,"type":"you","big":"Los"}');
  ws.onclose({ code: 1006 });
  t.mock.timers.tick(500);
  assert.equal(made[2]!.url, 'ws://r/api/room?max=20&code=AB23&key=k');
});

test('steering: dead zone, full lock, tuck', () => {
  const s = new TiltSteer();
  for (let i = 0; i < 60; i++) s.update(2, 1 / 60);
  assert.equal(Math.abs(s.update(2, 1 / 60)), 0);
  for (let i = 0; i < 60; i++) s.update(-40, 1 / 60);
  assert.ok(s.update(-40, 1 / 60) < -0.99);
  assert.equal(tuckFromPitch(0), 0);
  assert.equal(tuckFromPitch(-30), 1);
});

test('ganze Bewegungen, Neutralstellung und Laufzeit behalten die Nummer des Handys', () => {
  const f = { t: 1, q: [1, 0, 0, 0], gyro: [0, 0, 0], accel: [0, 0, 1], button: false };
  const m = parseCrowd(JSON.stringify({ ...f, from: 2 }));
  assert.ok(m?.type === 'frame' && m.from === 2 && m.frame.accel[2] === 1);
  assert.equal(parseCrowd(JSON.stringify(f)), null);
  assert.equal(parseCrowd(JSON.stringify({ type: 'calibrate', frame: f, from: 1 }))?.type, 'calibrate');
  assert.equal(parseCrowd('{"type":"calibrate","frame":{"q":1},"from":1}'), null);
  assert.deepEqual(parseCrowd('{"type":"pong","n":4,"from":1}'), { type: 'pong', from: 1, n: 4 });
});
