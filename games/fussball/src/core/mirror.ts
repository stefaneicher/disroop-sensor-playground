/** One match on two devices: the host computes it, the guest shows it. Both see the same picture, the guest plays team 1. */
import { Act, type Match, type MatchEvent, type Phase, type Player, type RestartKind, type Team } from './match.ts';
import { BR, flight } from './pitch.ts';

const PHASES: Phase[] = ['play', 'goal', 'half', 'end'];
const KINDS: RestartKind[] = ['kickoff', 'throw', 'corner', 'goalkick', 'free', 'penalty'];
const HEAD = 24;
const PER = 11;
const SIZE = HEAD + 14 * PER + 5;
const num = (v: unknown, max = 1e6): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= max;

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const at = (p: Player | null): number => (p ? p.team * 7 + p.idx : -1);

/** Everything the guest needs, as 16-bit numbers in base64: about 500 characters, the relay takes 1024. */
export function pack(m: Match): string {
  const v = new Int16Array(SIZE);
  const [b, r, s] = [m.ball, m.restart, m.seats[1]];
  v.set([
    PHASES.indexOf(m.phase), Math.min(3e4, m.t * 100), Math.floor(m.clock), (m.clock % 1) * 1e4, m.half, m.score[0], m.score[1], at(m.owner), at(m.last),
    at(m.seats[0]?.ctrl ?? null), at(s?.ctrl ?? null), s && s.charge !== null ? s.charge * 1000 : -1, s?.ctrl ? s.ctrl.stamina * 1000 : 0,
    r ? KINDS.indexOf(r.kind) : -1, r ? r.team : 0, r ? at(r.taker) : -1, r && r.ready > 0 ? 1 : 0, at(m.scorer),
    b.x * 500, b.y * 500, b.z * 500, b.vx * 500, b.vy * 500, b.vz * 500,
  ]);
  m.players.forEach((p, i) => v.set([p.x * 500, p.z * 500, p.vx * 500, p.vz * 500, wrap(p.face) * 1e4, (p.ph % 100) * 300, (p.act * 2 + (p.side > 0 ? 1 : 0)) * 4 + (p.sprinting ? 1 : 0), Math.max(-30, Math.min(30, p.t)) * 1000, p.ax * 500, p.ay * 500, p.az * 500], HEAD + i * PER));
  const q = m.ref;
  v.set([q.x * 500, q.z * 500, q.vx * 500, q.vz * 500, wrap(q.face) * 1e4], HEAD + 14 * PER);
  let s8 = '';
  for (const x of new Uint8Array(v.buffer)) s8 += String.fromCharCode(x);
  return btoa(s8);
}

function open(text: string): Int16Array | null {
  if (text.length > 1000) return null;
  try {
    const s = atob(text);
    if (s.length !== SIZE * 2) return null;
    return new Int16Array(Uint8Array.from(s, (c) => c.charCodeAt(0)).buffer);
  } catch {
    return null;
  }
}

/** Writes the reports of the host into a match that never computes anything itself. */
export class Mirror {
  readonly match: Match;
  private first = true;
  /** How far the picture is off the last report; fades away instead of jumping. */
  private readonly off = Array.from({ length: 14 }, () => ({ x: 0, z: 0, face: 0 }));
  private readonly ballOff = { x: 0, y: 0, z: 0 };
  private age = 0;

  constructor(match: Match) {
    this.match = match;
  }

  take(text: string, latency: number): void {
    const v = open(text);
    if (!v) return;
    const m = this.match;
    const n = (i: number): number => v[i]!;
    const who = (i: number): Player | null => m.players[n(i)] ?? null;
    const phase = PHASES[n(0)];
    if (!phase) return;
    const before = m.players.map((p) => ({ x: p.x, z: p.z, face: p.face }));
    const ball = { x: m.ball.x, y: m.ball.y, z: m.ball.z };
    m.phase = phase;
    m.t = n(1) / 100;
    m.clock = n(2) + n(3) / 1e4;
    m.half = n(4) === 3 ? 3 : n(4) === 2 ? 2 : 1;
    m.score = [n(5), n(6)];
    m.owner = who(7);
    m.last = who(8);
    const [home, me] = m.seats;
    if (home) home.ctrl = who(9);
    if (me) {
      me.ctrl = who(10);
      me.charge = n(11) < 0 ? null : n(11) / 1000;
      if (me.ctrl) me.ctrl.stamina = n(12) / 1000;
    }
    const kind = KINDS[n(13)];
    const taker = who(15);
    m.restart = kind && taker ? { kind, team: n(14) ? 1 : 0, x: n(18) / 500, z: n(20) / 500, taker, t: 1, ready: n(16) } : null;
    m.scorer = who(17);
    Object.assign(m.ball, { x: n(18) / 500, y: n(19) / 500, z: n(20) / 500, vx: n(21) / 500, vy: n(22) / 500, vz: n(23) / 500, curve: 0 });
    m.players.forEach((p, i) => {
      const o = HEAD + i * PER;
      const a = n(o + 6);
      const act = a >> 3;
      const ph = n(o + 5) / 300;
      Object.assign(p, {
        x: n(o) / 500, z: n(o + 1) / 500, vx: n(o + 2) / 500, vz: n(o + 3) / 500, face: n(o + 4) / 1e4, act: act <= Act.cheer ? act : Act.none, side: a & 4 ? 1 : -1, sprinting: (a & 1) === 1,
        t: n(o + 7) / 1000, ax: n(o + 8) / 500, ay: n(o + 9) / 500, az: n(o + 10) / 500,
        // the stride goes on evenly
        ph: this.first || Math.abs(ph - (p.ph % 100)) > 0.4 ? ph : p.ph,
      });
    });
    const q = HEAD + 14 * PER;
    Object.assign(m.ref, { x: n(q) / 500, z: n(q + 1) / 500, vx: n(q + 2) / 500, vz: n(q + 3) / 500, face: n(q + 4) / 1e4 });
    this.age = 0;
    this.move(Math.min(0.15, latency));
    m.players.forEach((p, i) => {
      const [o, b] = [this.off[i]!, before[i]!];
      const far = this.first || Math.hypot(b.x - p.x, b.z - p.z) > 3;
      Object.assign(o, far ? { x: 0, z: 0, face: 0 } : { x: b.x - p.x, z: b.z - p.z, face: wrap(b.face - p.face) });
    });
    const far = this.first || Math.hypot(ball.x - m.ball.x, ball.z - m.ball.z) > 4;
    Object.assign(this.ballOff, far ? { x: 0, y: 0, z: 0 } : { x: ball.x - m.ball.x, y: ball.y - m.ball.y, z: ball.z - m.ball.z });
    this.shift(1);
    this.first = false;
  }

  /** Everybody keeps running, the ball keeps flying. */
  private move(dt: number): void {
    const m = this.match;
    m.t += dt;
    if (m.phase === 'play') m.clock += dt;
    for (const p of m.players) {
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      p.t += dt;
      const v = Math.hypot(p.vx, p.vz);
      p.ph += (v * dt) / (1 + 0.42 * v);
    }
    const q = m.ref;
    q.x += q.vx * dt;
    q.z += q.vz * dt;
    const v = Math.hypot(q.vx, q.vz);
    q.ph += (v * dt) / (1 + 0.42 * v);
    const b = m.ball;
    if (m.owner) {
      b.x += m.owner.vx * dt;
      b.z += m.owner.vz * dt;
    } else if (!m.restart) flight(b, dt);
  }
  private shift(k: number): void {
    const m = this.match;
    m.players.forEach((p, i) => {
      const o = this.off[i]!;
      p.x += o.x * k;
      p.z += o.z * k;
      p.face += o.face * k;
    });
    const [b, o] = [m.ball, this.ballOff];
    b.x += o.x * k;
    b.y = Math.max(BR, b.y + o.y * k);
    b.z += o.z * k;
  }

  step(dt: number): void {
    if (this.first || (this.age += dt) > 0.4) return; // nothing new: stand still instead of running away
    this.shift(-1);
    this.move(dt);
    const k = Math.exp(-dt * 14);
    for (const o of this.off) Object.assign(o, { x: o.x * k, z: o.z * k, face: o.face * k });
    for (const key of ['x', 'y', 'z'] as const) this.ballOff[key] *= k;
    this.shift(1);
  }
}

/** Events with players as numbers. */
export function packEvent(e: MatchEvent): Record<string, unknown> {
  const o: Record<string, unknown> = { ...e };
  if ('who' in e) o.who = at(e.who);
  if ('on' in e) o.on = at(e.on);
  return o;
}
export function readEvent(m: Match, v: unknown): MatchEvent | null {
  if (typeof v !== 'object' || v === null) return null;
  const o = v as Record<string, unknown>;
  const who = m.players[o.who as number] ?? null;
  const on = m.players[o.on as number] ?? null;
  const team: Team = o.team === 1 ? 1 : 0;
  switch (o.type) {
    case 'kick': return who && num(o.speed, 100) ? { type: 'kick', speed: o.speed, who, shot: o.shot === true } : null;
    case 'bounce': return num(o.speed, 100) ? { type: 'bounce', speed: o.speed } : null;
    case 'post': return { type: 'post' };
    case 'net': return num(o.x, 60) && num(o.y, 60) && num(o.z, 60) && num(o.speed, 100) ? { type: 'net', x: o.x, y: o.y, z: o.z, speed: o.speed } : null;
    case 'goal': return num(o.minute, 200) ? { type: 'goal', team, who, own: !who, minute: Math.round(o.minute) } : null;
    case 'save': return who && { type: 'save', who, held: o.held === true };
    case 'miss': return { type: 'miss', team };
    case 'tackle': return who && { type: 'tackle', who };
    case 'foul': return who && on && { type: 'foul', who, on, penalty: o.penalty === true };
    case 'restart': {
      const kind = KINDS.find((k) => k === o.kind);
      return kind ? { type: 'restart', kind, team } : null;
    }
    case 'whistle': return num(o.n, 5) ? { type: 'whistle', n: Math.max(1, Math.round(o.n)) } : null;
    case 'half': return { type: 'half' };
    case 'end': return { type: 'end' };
    default: return null;
  }
}
