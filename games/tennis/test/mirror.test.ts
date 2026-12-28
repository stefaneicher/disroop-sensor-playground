import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Autopilot, Game, YOU, type GameEvent } from '../src/core/game.ts';
import { Mirror, pack, readEvent, readSwing, turned } from '../src/core/mirror.ts';

const DT = 1 / 60;

/** Host and guest with a line that takes `way` steps in each direction; two autopilots play, one on each device. */
function play(way: number, seconds: number): { host: Game; guest: Mirror; worst: number; hits: number; guestHits: number; points: number; size: number } {
  const host = new Game({ names: { player: YOU, cpu: 'Zoë' }, seed: 4, gamesPerSet: 2 });
  const guest = new Mirror({ player: YOU, cpu: 'Anna' }, 2);
  const [here, there] = [new Autopilot(5), new Autopilot(6)];
  const down: { text: string; events: string[] }[] = [];
  const up: string[][] = [];
  const out = { host, guest, worst: 0, hits: 0, guestHits: 0, points: 0, size: 0 };
  for (let i = 0; i < seconds / DT && host.phase !== 'over'; i++) {
    const swings = (i >= way ? up[i - way]! : []).flatMap((s) => readSwing(JSON.parse(s) as Record<string, unknown>, host.t) ?? []);
    const events = host.update(DT, { steer: 0, swings: here.swings(host, DT), serve: false, rival: { steer: 0, swings, serve: false } });
    down.push({ text: pack(host), events: events.map((e) => JSON.stringify(turned(e))) });
    out.size = Math.max(out.size, down[i]!.text.length);
    if (i >= way) {
      guest.take(down[i - way]!.text, way * DT);
      for (const e of down[i - way]!.events.map((x) => readEvent(JSON.parse(x)))) {
        assert.ok(e);
        guest.event(e);
        if (e.type === 'hit') e.who === 'player' ? out.guestHits++ : out.hits++;
        if (e.type === 'point') out.points++;
      }
    }
    guest.step(DT);
    up.push(there.swings(guest.game, DT).map((s) => JSON.stringify({ t: s.t, lead: s.lead ?? 0, kmh: s.speedKmh, side: s.side, kind: s.kind })));
    if (host.phase === 'rally' && guest.game.phase === 'rally') out.worst = Math.max(out.worst, Math.abs(-host.player.x - guest.game.cpu.x));
  }
  return out;
}

test('Match über zwei Geräte: beide schlagen den Ball, auch mit 100 ms Laufzeit', () => {
  for (const way of [1, 3, 6]) {
    const r = play(way, 400);
    assert.ok(r.hits > 10 && r.guestHits > 10, `${way}: ${r.hits} und ${r.guestHits} Schläge`);
    assert.ok(r.points >= 8, `${way}: ${r.points} Punkte`);
    assert.ok(r.worst < 1.2, `${way}: Figuren ${r.worst.toFixed(2)} m daneben`);
    assert.ok(r.size < 900, `${r.size} Zeichen`);
  }
});

test('der Gast sieht das Match von seiner Seite', () => {
  const host = new Game({ names: { player: YOU, cpu: 'Zoë' }, seed: 1, gamesPerSet: 2, firstServer: 'cpu' });
  const guest = new Mirror({ player: YOU, cpu: 'Anna' }, 2);
  host.score.points = [3, 1];
  guest.take(pack(host), 0);
  guest.step(DT);
  const g = guest.game;
  assert.equal(g.server, 'player');
  assert.deepEqual(g.score.points, [1, 3]);
  assert.ok(g.ball.p[2] > 10 && g.player.z > 10 && g.cpu.z < -10);
  assert.deepEqual(turned({ type: 'point', winner: 'player', reason: 'Aus' }), { type: 'point', winner: 'cpu', reason: 'Aus' });
  guest.event({ type: 'point', winner: 'player', reason: 'Aus' });
  assert.equal(g.message, 'Aus: Punkt für dich');
  guest.event({ type: 'match', winner: 'cpu' });
  assert.equal(g.message, 'Anna gewinnt!');
});

test('Unsinn vom anderen Gerät wird verworfen', () => {
  const m = new Mirror({ player: YOU, cpu: 'x' }, 2);
  for (const t of ['', '[]', 'null', '[1,9,0,[],[],null,null,null,[]]', '{"a":1}']) m.take(t, 0);
  assert.equal(m.game.t, 0);
  assert.equal(readSwing({ t: 5, kmh: 1e9, side: 'forehand', kind: 'slice' }, 5), null);
  assert.equal(readSwing({ t: 1, kmh: 100, side: 'forehand', kind: 'slice' }, 5), null);
  assert.equal(readSwing({ t: 5, kmh: 100, side: '<b>', kind: 'slice' }, 5), null);
  for (const e of [null, 3, {}, { type: 'hit', who: 'x' }, { type: 'point' }] as unknown[]) assert.equal(readEvent(e), null);
  assert.deepEqual(readEvent({ type: 'point', winner: 'cpu', reason: '<img>' }), { type: 'point', winner: 'cpu', reason: 'Punkt' } satisfies GameEvent);
});
