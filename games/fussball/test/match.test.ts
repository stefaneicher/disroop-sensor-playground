import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Act, Match, type MatchEvent } from '../src/core/match.ts';
import { BR, crossing, flight, GH, GW, HL, HW, loft, passSpeed, type Ball } from '../src/core/pitch.ts';
import { CLUBS } from '../src/core/teams.ts';

const DT = 1 / 60;
const match = (seed: number, o: Partial<ConstructorParameters<typeof Match>[0]> = {}): Match => new Match({ clubs: [CLUBS[0]!, CLUBS[2]!], seed, level: null, ...o });
function play(m: Match, seconds: number, each?: (e: MatchEvent[]) => void): void {
  for (let i = 0; i < seconds * 60 && m.phase !== 'end'; i++) {
    const e = m.step(DT);
    each?.(e);
    if (m.phase === 'goal' && m.t > 1) m.kickoff();
  }
}
/** Empty pitch in front of the player: everybody else stands far away. */
function alone(m: Match): void {
  m.restart = null;
  for (const p of m.players) Object.assign(p, { x: -30 + p.idx, z: p.team ? -20 : 20, vx: 0, vz: 0, act: Act.none });
}

test('Pass kommt an, Flanke trifft Weite und Höhe', () => {
  for (const d of [8, 16, 26]) {
    const b: Ball = { x: 0, y: BR, z: 0, vx: passSpeed(d), vy: 0, vz: 0, curve: 0 };
    let t = 0;
    while (b.x < d && t < 5) {
      flight(b, DT);
      t += DT;
    }
    assert.ok(t < 4 && b.vx > 2, `${d} m`);
  }
  for (const [d, h, v] of [[20, 1.7, 14], [12, 1, 24], [28, 0.6, 16]] as const) {
    const b: Ball = { x: 0, y: BR, z: 0, vx: v, vy: loft(d, h, v), vz: 0, curve: 0 };
    const c = crossing(b, d, 5)!;
    assert.ok(Math.abs(c.y - h) < 0.35, `${d} m: ${c.y.toFixed(2)} statt ${h}`);
  }
});

test('ganze Partien: Ball und Spieler bleiben auf dem Platz, Ergebnisse sind realistisch', () => {
  let [goals, shots, saves] = [0, 0, 0];
  const kinds = new Set<string>();
  for (let seed = 1; seed <= 10; seed++) {
    const m = match(seed);
    let still = 0;
    play(m, 420, (events) => {
      for (const e of events) if (e.type === 'restart') kinds.add(e.kind);
      for (const p of m.players) assert.ok(Math.abs(p.x) <= HL + 3 && Math.abs(p.z) <= HW + 2.5 && Number.isFinite(p.face));
      assert.ok(Number.isFinite(m.ball.x + m.ball.y + m.ball.z) && m.ball.y >= BR - 0.001);
      still = m.restart ? still + 1 : 0;
      assert.ok(still < 60 * 12, `Standardsituation ${m.restart?.kind} wird ausgeführt`);
    });
    assert.equal(m.phase, 'end');
    assert.equal(m.scorers.length, m.score[0] + m.score[1]);
    goals += m.score[0] + m.score[1];
    shots += m.stats[0].shots + m.stats[1].shots;
    saves += m.stats[0].saves + m.stats[1].saves;
  }
  assert.ok(goals > 12 && goals < 60, `${goals} Tore in 10 Partien`);
  assert.ok(shots > 80 && saves > 30, `${shots} Schüsse, ${saves} Paraden`);
  for (const k of ['kickoff', 'throw', 'corner', 'goalkick', 'free']) assert.ok(kinds.has(k), k);
});

test('gleiche Zahl, gleiche Partie; beide Seiten sind gleich stark', () => {
  const [a, b] = [match(7), match(7)];
  play(a, 60);
  play(b, 60);
  assert.deepEqual([a.ball, a.score], [b.ball, b.score]);
  const goals = [0, 0];
  for (let seed = 1; seed <= 40; seed++) {
    const m = match(seed, { clubs: [CLUBS[0]!, CLUBS[0]!] });
    play(m, 420);
    goals[0]! += m.score[0];
    goals[1]! += m.score[1];
  }
  assert.ok(Math.min(goals[0]!, goals[1]!) / Math.max(goals[0]!, goals[1]!) > 0.6, goals.join(':'));
});

test('Mensch: Pass zum Mitspieler in Zeigerichtung, Schuss auf das Tor', () => {
  const m = match(1, { level: 'profi' });
  alone(m);
  const me = m.ctrl!;
  const mate = m.teams[0].find((p) => p !== me && p.role !== 'G')!;
  Object.assign(me, { x: 10, z: 0 });
  Object.assign(mate, { x: 10, z: -10 });
  Object.assign(m.ball, { x: 10.4, y: BR, z: 0 });
  m.owner = me;
  Object.assign(m.input, { x: 0, z: -1 });
  m.pressPass();
  let kicked: MatchEvent | undefined;
  play(m, 0.4, (e) => (kicked ??= e.find((x) => x.type === 'kick')));
  assert.ok(kicked, 'der Fuss trifft den Ball');
  assert.ok(m.ball.vz < -5 && Math.abs(m.ball.vx) < 4, 'Richtung Mitspieler');

  let on = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const s = match(seed, { level: 'junior' });
    alone(s);
    const p = s.ctrl!;
    Object.assign(p, { x: HL - 13, z: 3, face: Math.PI / 2 });
    Object.assign(s.ball, { x: HL - 12.6, y: BR, z: 3 });
    s.owner = p;
    Object.assign(s.input, { x: 1, z: 0 });
    s.pressShot();
    play(s, 0.45);
    s.releaseShot();
    play(s, 0.3);
    on += s.stats[0].onTarget;
  }
  assert.ok(on >= 13, `${on} von 20 Schüssen auf das Tor`);
});

test('Torwart hält, was er erreichen kann, aus der Nähe ist der Winkel drin', () => {
  let [middle, corner] = [0, 0];
  for (let seed = 1; seed <= 20; seed++) {
    for (const [z, h, d] of [[0.6, 0.8, 14], [2.2, 1.6, 9]] as const) {
      const m = match(seed);
      alone(m);
      const k = m.keeper(1);
      Object.assign(k, { x: HL - 1.5, z: 0, face: -Math.PI / 2 });
      Object.assign(m.ball, { x: HL - d, y: BR, z: 0, vx: 27, vy: loft(d, h, 27), vz: (z / d) * 27, curve: 0 });
      m.shooter = m.last = m.teams[0][6]!;
      m.shotAge = 0;
      play(m, 0.8);
      if (z < 1) middle += m.score[0];
      else corner += m.score[0];
    }
  }
  assert.ok(middle <= 3, `Mitte: ${middle} von 20 Toren`);
  assert.ok(corner >= 10, `Ecke: ${corner} von 20 Toren`);
});

test('Tor nur mit ganzem Ball über der Linie, Pfosten hält auf', () => {
  const m = match(3);
  alone(m);
  Object.assign(m.keeper(1), { x: 0, z: 15 });
  Object.assign(m.ball, { x: HL - 2, y: BR, z: GW + 0.06, vx: 20, vy: 0, vz: 0, curve: 0 });
  const seen: string[] = [];
  play(m, 0.3, (e) => seen.push(...e.map((x) => x.type)));
  assert.ok(seen.includes('post') && !seen.includes('goal'));
  Object.assign(m.ball, { x: HL - 2, y: GH - 0.5, z: 0, vx: 20, vy: 0, vz: 0, curve: 0 });
  play(m, 0.2, (e) => seen.push(...e.map((x) => x.type)));
  assert.ok(seen.includes('goal'));
});

test('nach dem Tor bleibt der Ball im Netz', () => {
  let goals = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const m = match(seed);
    for (let i = 0; i < 60 * 300 && m.phase !== 'goal' && m.phase !== 'end'; i++) m.step(DT);
    if (m.phase !== 'goal') continue;
    goals++;
    for (let i = 0; i < 150; i++) m.step(DT);
    assert.ok(Math.abs(m.ball.x) > HL - 1 && Math.abs(m.ball.z) < GW, `Partie ${seed}: Ball bei ${m.ball.x.toFixed(1)}/${m.ball.z.toFixed(1)}`);
  }
  assert.ok(goals > 5);
});

test('Grätsche in den Mann ist ein Foul, im Strafraum gibt es Elfmeter', () => {
  for (const [x, kind] of [[0, 'free'], [-(HL - 5), 'penalty']] as const) {
    const m = match(2, { level: 'profi' });
    alone(m);
    const me = m.ctrl!;
    const foe = m.teams[1][6]!;
    Object.assign(me, { x: x - 2, z: 0 });
    Object.assign(foe, { x, z: 0 });
    Object.assign(m.ball, { x: x + 1.6, y: BR, z: 0 });
    m.last = foe;
    me.act = Act.slide;
    Object.assign(me, { t: 0, face: Math.PI / 2, vx: 7, vz: 0 });
    const seen: string[] = [];
    m.step(DT);
    for (let i = 0; i < 30; i++) seen.push(...m.step(DT).flatMap((e) => (e.type === 'restart' ? [e.kind] : [e.type])));
    assert.ok(seen.includes('foul') && seen.includes(kind), `${kind}: ${seen.join(' ')}`);
  }
});

test('Final: unentschieden geht weiter bis zum nächsten Tor', () => {
  let extra = 0;
  for (let seed = 1; seed <= 25; seed++) {
    const m = match(seed, { final: true, half: 40 });
    play(m, 900);
    assert.equal(m.phase, 'end');
    assert.notEqual(m.score[0], m.score[1]);
    if (m.half === 3) extra++;
  }
  assert.ok(extra > 0);
});
