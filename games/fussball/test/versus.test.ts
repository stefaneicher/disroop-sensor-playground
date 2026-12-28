import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Act, Match, type MatchEvent } from '../src/core/match.ts';
import { Mirror, pack, packEvent, readEvent } from '../src/core/mirror.ts';
import { HL } from '../src/core/pitch.ts';
import { CLUBS } from '../src/core/teams.ts';

const DT = 1 / 60;
const make = (seed: number): Match => new Match({ clubs: [CLUBS[0]!, CLUBS[2]!], seed, level: 'profi', versus: true, half: 60 });
/** Empty pitch around the player of `team`, who has the ball. */
function alone(m: Match, team: 0 | 1, x: number): void {
  m.restart = null;
  m.players.forEach((p, i) => Object.assign(p, { x: (i % 7) * 2 - 6, z: p.team ? -20 : 20, vx: 0, vz: 0, act: Act.none, cd: 0 }));
  const c = m.seats[team]!.ctrl!;
  Object.assign(c, { x, z: 0 });
  Object.assign(m.ball, { x: x + (team ? -0.4 : 0.4), y: 0.11, z: 0, vx: 0, vy: 0, vz: 0 });
  m.owner = m.last = c;
}

test('zwei Menschen: jeder steuert, passt und schiesst nur mit dem eigenen Team', () => {
  const m = make(3);
  alone(m, 1, 0);
  const c = m.seats[1]!.ctrl!;
  Object.assign(m.seats[1]!.input, { x: -1, z: 0, sprint: true });
  Object.assign(m.seats[0]!.input, { x: 1, z: 0, sprint: true });
  for (let i = 0; i < 30; i++) m.step(DT);
  assert.ok(c.vx < -5, `Gast läuft nach links: ${c.vx.toFixed(1)}`);
  assert.equal(m.modeOf(1), 'attack');
  assert.equal(m.modeOf(0), 'defend');
  m.releaseShot(0.6, 0); // not his ball
  assert.equal(m.stats[0].shots + m.stats[1].shots, 0);
  alone(m, 1, -HL + 14);
  m.pressShot(1);
  for (let i = 0; i < 20; i++) m.step(DT);
  assert.ok(m.seats[1]!.charge! > 0.3 && m.seats[0]!.charge === null);
  m.releaseShot(null, 1);
  for (let i = 0; i < 20; i++) m.step(DT);
  assert.equal(m.stats[1].shots, 1);
  assert.ok(m.ball.vx < -8);
});

test('gleich starke Teams: über viele Partien gewinnt keine Seite fast immer', () => {
  let [a, b] = [0, 0];
  for (let seed = 1; seed <= 12; seed++) {
    const m = make(seed);
    for (let i = 0; i < 200 * 60 && m.phase !== 'end'; i++) {
      for (const t of [0, 1] as const) {
        const [s, d] = [m.seats[t]!, m.dir(t)];
        const c = s.ctrl!;
        const to = m.owner === c ? { x: d * HL - c.x, z: -c.z } : { x: m.ball.x - c.x, z: m.ball.z - c.z };
        const l = Math.hypot(to.x, to.z) || 1;
        Object.assign(s.input, { x: to.x / l, z: to.z / l, sprint: true });
        if (m.owner === c && (d * HL - c.x) * d < 17) m.releaseShot(0.5, t);
        else if (m.restart?.taker === c && m.restart.ready > 0.3) m.pressPass(t);
      }
      m.step(DT);
      if (m.phase === 'goal' && m.t > 1) m.kickoff();
    }
    assert.equal(m.phase, 'end');
    a += m.score[0];
    b += m.score[1];
  }
  assert.ok(a + b > 6 && a > (a + b) * 0.25 && b > (a + b) * 0.25, `${a} : ${b}`);
});

test('der Gast sieht dasselbe Spiel, auch mit Laufzeit', () => {
  const host = make(7);
  const guest = new Mirror(make(99));
  const line: { text: string; events: string[] }[] = [];
  const counts = { host: 0, guest: 0 };
  let [worst, sum, n, jump] = [0, 0, 0, 0];
  let last = guest.match.players.map((p) => [p.x, p.z]);
  for (let i = 0; i < 150 * 60 && host.phase !== 'end'; i++) {
    Object.assign(host.seats[1]!.input, { x: Math.sin(i / 90), z: Math.cos(i / 70), sprint: i % 300 < 100 });
    if (i % 200 === 0) host.pressPass(1);
    const events = host.step(DT);
    if (host.phase === 'goal' && host.t > 1) host.kickoff();
    counts.host += events.length;
    line.push({ text: pack(host), events: events.map((e) => JSON.stringify(packEvent(e))) });
    const got = line[i - 4];
    if (got) {
      if (i % 2 === 0) guest.take(got.text, 4 * DT);
      for (const e of got.events) if (readEvent(guest.match, JSON.parse(e))) counts.guest++;
    }
    guest.step(DT);
    if (i < 10) continue;
    const moved = guest.match.players.map((p) => [p.x, p.z]);
    if (host.t > 0.5 && host.phase === 'play' && !(host.restart?.kind === 'kickoff')) {
      moved.forEach(([x, z], k) => (jump = Math.max(jump, Math.hypot(x! - last[k]![0]!, z! - last[k]![1]!))));
      host.players.forEach((p, k) => {
        const d = Math.hypot(p.x - moved[k]![0]!, p.z - moved[k]![1]!);
        worst = Math.max(worst, d);
        sum += d;
        n++;
      });
    }
    last = moved;
    assert.ok(line[i]!.text.length < 700 && !line[i]!.text.startsWith('{'));
  }
  assert.ok(sum / n < 0.1, `im Mittel ${(sum / n).toFixed(3)} m daneben, höchstens ${worst.toFixed(2)}`);
  assert.ok(jump < 0.5, `grösster Sprung ${jump.toFixed(2)} m`);
  assert.ok(counts.guest > 20 && counts.guest >= counts.host - 10, `${counts.guest} von ${counts.host}`);
  assert.deepEqual(guest.match.score, host.score);
  assert.equal(at(guest.match), at(host));
});
const at = (m: Match): number => m.seats[1]!.ctrl!.idx;

test('Unsinn vom anderen Gerät wird verworfen', () => {
  const g = new Mirror(make(1));
  const x = g.match.players[3]!.x;
  for (const t of ['', '%%%', 'AAAA', btoa('x'.repeat(5000))]) g.take(t, 0);
  assert.equal(g.match.players[3]!.x, x);
  for (const e of [null, 1, {}, { type: 'kick', who: 77, speed: 3 }, { type: 'net', x: 1e9 }, { type: 'foul', who: 1 }] as unknown[]) assert.equal(readEvent(g.match, e), null);
});
