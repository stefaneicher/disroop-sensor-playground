/** One match on two devices: the host computes it, the guest sees it from the other side of the net. Everything on the wire is as the guest sees it. */
import { other, type Who } from './court.ts';
import { Game, pointMessage, type GameEvent, type GameSwing, type Phase, type Pos, type StrokeInfo } from './game.ts';
import { DT, step, type Ball, type V3 } from './physics.ts';

const PHASES: Phase[] = ['serve', 'rally', 'point', 'over'];
const KINDS = ['forehand', 'backhand', 'serve'] as const;
const REASONS = ['Netz', 'Aus', 'Gewinnschlag', 'Verpasst', 'Punkt', 'Doppelfehler', 'Fehler'];
const r3 = (v: number): number => Math.round(v * 1000) / 1000;
const flip = (p: V3): V3 => [r3(-p[0]), r3(p[1]), r3(-p[2])];
const num = (v: unknown, max = 1e6): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= max;

const packStroke = (s: StrokeInfo | null): unknown => s && [KINDS.indexOf(s.kind), s.slice ? 1 : 0, r3(s.t), s.from === null ? null : r3(s.from), ...flip(s.p)];
function readStroke(v: unknown): StrokeInfo | null {
  if (!Array.isArray(v) || v.length !== 7) return null;
  const [k, slice, t, from, x, y, z] = v as unknown[];
  const kind = KINDS[k as number];
  if (!kind || !num(t) || !(from === null || num(from)) || !num(x, 60) || !num(y, 60) || !num(z, 60)) return null;
  return { kind, slice: slice === 1, t, p: [x, y, z], from };
}

/** The match for the guest, below the 1 KB of the relay. */
export function pack(g: Game): string {
  const s = g.score;
  const b = g.ball;
  return JSON.stringify([
    r3(g.t), PHASES.indexOf(g.phase), r3(g.tossT), [...flip(b.p), ...flip(b.v), r3(b.spin)],
    [-g.cpu.x, -g.cpu.z, -g.player.x, -g.player.z].map(r3), packStroke(g.strokes.cpu), packStroke(g.strokes.player),
    g.expect ? [g.expect.who === 'cpu' ? 1 : 0, g.expect.side === 'forehand' ? 1 : 0, r3(g.expect.t)] : null,
    [s.points[1], s.points[0], s.games[1], s.games[0], s.sets[1], s.sets[0], s.gamesPlayed, s.firstServer === 'cpu' ? 1 : 0, s.tiebreak ? 1 : 0, s.winner ? (s.winner === 'cpu' ? 1 : 2) : 0],
  ]);
}

/** Events for the guest: near and far side swapped. */
export function turned(e: GameEvent): GameEvent {
  if ('who' in e) return { ...e, who: other(e.who) };
  if ('winner' in e) return { ...e, winner: other(e.winner) };
  return e.type === 'bounce' ? { type: 'bounce', p: flip(e.p) } : e;
}

export function readEvent(v: unknown): GameEvent | null {
  if (typeof v !== 'object' || v === null) return null;
  const o = v as Record<string, unknown>;
  const who = (x: unknown): x is Who => x === 'player' || x === 'cpu';
  const timing = (['früh', 'perfekt', 'spät'] as const).find((t) => t === o.timing);
  switch (o.type) {
    case 'hit': {
      const kind = (['forehand', 'backhand', 'slice'] as const).find((k) => k === o.kind);
      return who(o.who) && kind && num(o.speedKmh, 400) ? { type: 'hit', who: o.who, speedKmh: Math.round(o.speedKmh), kind, serve: o.serve === true, ...(timing && { timing }) } : null;
    }
    case 'whiff': return who(o.who) && (timing || o.timing === 'weit') ? { type: 'whiff', who: o.who, timing: timing ?? 'weit' } : null;
    case 'toss': return who(o.who) ? { type: 'toss', who: o.who } : null;
    case 'bounce': return { type: 'bounce', p: [0, 0, 0] };
    case 'net': return { type: 'net' };
    case 'fault': return { type: 'fault', double: o.double === true, reason: REASONS.find((r) => r === o.reason) ?? 'Fehler' };
    case 'point': return who(o.winner) ? { type: 'point', winner: o.winner, reason: REASONS.find((r) => r === o.reason) ?? 'Punkt' } : null;
    case 'game': case 'set': case 'match': return who(o.winner) ? { type: o.type, winner: o.winner } : null;
    default: return null;
  }
}

/** A swing of the guest. Its time is the one the guest saw, so the way through the network does not spoil the timing. */
export function readSwing(m: Record<string, unknown>, now: number): GameSwing | null {
  const side = (['forehand', 'backhand'] as const).find((s) => s === m.side);
  const kind = (['forehand', 'backhand', 'slice'] as const).find((s) => s === m.kind);
  if (!side || !kind || !num(m.t) || !num(m.kmh, 250) || m.t < now - 0.6 || m.t > now + 0.3) return null;
  const lead = num(m.lead, 0.3) && m.lead > 0 ? m.lead : 0;
  return { t: m.t, speedKmh: Math.max(0, m.kmh), side, kind, ...(lead && { lead }) };
}

/** Shows the match of the host. The ball flies on by itself between two reports: same physics, no jerks. */
export class Mirror {
  readonly game: Game;
  private at = -1; // time of the last report
  private ball: Ball = { p: [0, 1, 0], v: [0, 0, 0], spin: 0 };
  private readonly spot: Record<Who, Pos & { vx: number; vz: number }> = { player: { x: 0, z: 0, vx: 0, vz: 0 }, cpu: { x: 0, z: 0, vx: 0, vz: 0 } };

  constructor(names: Record<Who, string>, gamesPerSet: number) {
    this.game = new Game({ names, gamesPerSet });
  }

  /** latency: how long the report was on its way. */
  take(text: string, latency: number): void {
    let m: unknown;
    try {
      m = JSON.parse(text);
    } catch {
      return;
    }
    if (!Array.isArray(m) || m.length !== 9) return;
    const [t, phase, toss, b, pos, mine, theirs, expect, sc] = m as unknown[];
    const all = (v: unknown, n: number, max: number): v is number[] => Array.isArray(v) && v.length === n && v.every((x) => num(x, max));
    if (!num(t) || !PHASES[phase as number] || !num(toss) || !all(b, 7, 1000) || !all(pos, 4, 60) || !all(sc, 10, 1000) || t < this.at) return;
    const g = this.game;
    const gap = t - this.at;
    const first = this.at < 0;
    this.at = t;
    if (first || Math.abs(t + latency - g.t) > 0.3) g.t = t + latency;
    else g.t += (t + latency - g.t) * 0.1; // the way is not always equally long
    g.phase = PHASES[phase as number]!;
    g.tossT = toss;
    this.ball = { p: [b[0]!, b[1]!, b[2]!], v: [b[3]!, b[4]!, b[5]!], spin: b[6]! };
    for (const [i, who] of (['player', 'cpu'] as const).entries()) {
      const s = this.spot[who];
      const [x, z] = [pos[2 * i]!, pos[2 * i + 1]!];
      const jump = first || gap <= 0 || gap > 0.5 || Math.hypot(x - s.x, z - s.z) > 1;
      Object.assign(s, { x, z, vx: jump ? 0 : (x - s.x) / gap, vz: jump ? 0 : (z - s.z) / gap });
      if (first || Math.hypot(x - g[who].x, z - g[who].z) > 2) g[who] = { x, z };
    }
    g.strokes.player = readStroke(mine);
    g.strokes.cpu = readStroke(theirs);
    g.expect = all(expect, 3, 1e6) ? { who: expect[0] ? 'player' : 'cpu', side: expect[1] ? 'forehand' : 'backhand', t: expect[2]!, p: [0, 1, 0] } : null;
    const [a, c, d, e, f, h, played, first1, tie, won] = sc as [number, number, number, number, number, number, number, number, number, number];
    Object.assign(g.score, { points: [a, c], games: [d, e], sets: [f, h], gamesPlayed: played, firstServer: first1 ? 'player' : 'cpu', tiebreak: tie === 1, winner: won ? (won === 1 ? 'player' : 'cpu') : null });
  }

  event(e: GameEvent): void {
    const g = this.game;
    if (e.type === 'point') g.message = pointMessage(g.names, e.winner, e.reason ?? '', false);
    else if (e.type === 'match') g.message = pointMessage(g.names, e.winner, '', true);
    else if (e.type === 'fault' && !e.double) g.message = `${e.reason} – zweiter Aufschlag`;
  }

  step(dt: number): void {
    if (this.at < 0) return;
    const g = this.game;
    g.t = Math.min(g.t + dt, this.at + 0.4); // nothing new: do not run away
    let ahead = Math.max(0, g.t - this.at);
    // a swing is on its way to the ball: it does not fly through the racket while the hit is still in the network
    for (const s of [g.strokes.player, g.strokes.cpu]) if (s && s.from !== null && s.t >= this.at) ahead = Math.min(ahead, s.t - this.at);
    const b: Ball = { p: [...this.ball.p], v: [...this.ball.v], spin: this.ball.spin };
    if (g.phase !== 'serve' || g.tossT >= 0) for (let left = ahead; left > 1e-9; left -= DT) step(b, Math.min(DT, left));
    g.ball = b;
    const k = 1 - Math.exp(-dt * 18);
    for (const who of ['player', 'cpu'] as const) {
      const s = this.spot[who];
      const on = Math.min(0.15, Math.max(0, g.t - this.at));
      g[who] = { x: g[who].x + (s.x + s.vx * on - g[who].x) * k, z: g[who].z + (s.z + s.vz * on - g[who].z) * k };
    }
  }
}
