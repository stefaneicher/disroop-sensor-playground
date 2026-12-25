import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePad, PhoneRoom, relayUrl } from '../room.ts';

test('relay address: fixed or the server of the page', () => {
  assert.equal(relayUrl({ url: 'wss://relay.example/' }, 'https://a.example/x/'), 'wss://relay.example');
  assert.equal(relayUrl({ url: 'self' }, 'https://a.example/x/'), 'wss://a.example');
  assert.equal(relayUrl({ url: 'self' }, 'http://localhost:8070/x/'), 'ws://localhost:8070');
});

test('broken messages are ignored', () => {
  for (const s of ['', '{', 'null', '3', '{"type":"x"}', '{"type":"room"}', '{"type":"calibrate"}', '{"type":"calibrate","frame":{}}']) assert.equal(parsePad(s), null, s);
});

test('the screen returns to its room after a drop, but not after the relay ended it', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const made: { url: string; onmessage: (e: { data: string }) => void; onclose: (e: { code: number }) => void }[] = [];
  class Fake {
    static OPEN = 1;
    url: string;
    constructor(url: string) {
      this.url = url;
      made.push(this as never);
    }
  }
  t.mock.property(globalThis, 'WebSocket' as never, Fake as never);
  const room = new PhoneRoom({ url: 'ws://r', pad: 'http://p/' }, { frame() {}, calibrate() {}, tap() {}, change() {} }, 'tennis');
  made[0]!.onmessage({ data: '{"type":"room","code":"K7Q2","key":"abc","pad":false}' });
  assert.equal(room.padUrl, 'http://p/#K7Q2-tennis');
  made[0]!.onclose({ code: 1006 });
  t.mock.timers.tick(500);
  assert.equal(made[1]!.url, 'ws://r/api/room?code=K7Q2&key=abc');
  made[1]!.onclose({ code: 4404 });
  t.mock.timers.tick(60000);
  assert.equal(made.length, 2);
  assert.ok(room.ended);
  room.open();
  assert.equal(made[2]!.url, 'ws://r/api/room');
});
