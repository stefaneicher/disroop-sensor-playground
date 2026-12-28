/**
 * The football match without any graphics: seven against seven, formation play, passes and shots with a real ball flight,
 * a keeper who has to reach the ball, slides, fouls, free kicks and penalties. Deterministic for a given seed.
 * x = length (team 0 attacks +x), z = width; a player looks towards (sin face, cos face).
 */
import { mulberry32, type Rng } from '../../../tennis/src/core/rng.ts';
import { BOX_L, BOX_W, BR, crossing, flight, GD, GH, GW, HL, HW, loft, passSpeed, passTime, SPOT, type Ball } from './pitch.ts';
import type { Club, PlayerInfo, Role } from './teams.ts';

export const Act = { none: 0, kick: 1, head: 2, slide: 3, dive: 4, throwIn: 5, hold: 6, fall: 7, cheer: 8 } as const;
export type ActId = (typeof Act)[keyof typeof Act];
export type Team = 0 | 1;

/** What the hidden half second before the contact is going to be. */
type Plan =
  | { kind: 'pass'; mate: Player; high: boolean }
  | { kind: 'shot'; power: number; z: number }
  | { kind: 'away'; dx: number; dz: number; speed: number; vy: number };

export interface Player {
  readonly team: Team;
  readonly idx: number;
  readonly info: PlayerInfo;
  readonly role: Role;
  x: number;
  z: number;
  vx: number;
  vz: number;
  face: number;
  /** Running cycle in full strides. */
  ph: number;
  act: ActId;
  /** Seconds since the action's moment (contact with the ball); negative before it. */
  t: number;
  /** Target of the action: ball contact (kick, header) or where the hands go (dive), world coordinates. */
  ax: number;
  ay: number;
  az: number;
  /** 0 .. 1 */
  stamina: number;
  /** Cannot play the ball again for this long. */
  cd: number;
  think: number;
  run: number;
  runZ: number;
  plan: Plan | null;
  touched: boolean;
  /** Dive to +z or -z. */
  side: 1 | -1;
  sprinting: boolean;
}

export type RestartKind = 'kickoff' | 'throw' | 'corner' | 'goalkick' | 'free' | 'penalty';
export interface Restart {
  kind: RestartKind;
  team: Team;
  x: number;
  z: number;
  taker: Player;
  t: number;
  /** The taker stands ready; seconds since then. */
  ready: number;
}

export type MatchEvent =
  | { type: 'kick'; speed: number; who: Player; shot: boolean }
  | { type: 'bounce'; speed: number }
  | { type: 'post' }
  | { type: 'net'; x: number; y: number; z: number; speed: number }
  | { type: 'goal'; team: Team; who: Player | null; own: boolean; minute: number }
  | { type: 'save'; who: Player; held: boolean }
  | { type: 'miss'; team: Team }
  | { type: 'tackle'; who: Player }
  | { type: 'foul'; who: Player; on: Player; penalty: boolean }
  | { type: 'restart'; kind: RestartKind; team: Team }
  | { type: 'whistle'; n: number }
  | { type: 'half' }
  | { type: 'end' };

export type Phase = 'play' | 'goal' | 'half' | 'end';
export interface Input {
  x: number;
  z: number;
  sprint: boolean;
}
/** One human: what they press and which player they steer. */
export interface Seat {
  readonly input: Input;
  ctrl: Player | null;
  /** Shot power being charged, null = not charging. */
  charge: number | null;
  /** Seconds until the computer may choose another player. */
  switchCd: number;
}
export type Level = 'junior' | 'profi' | 'legende';
/** aim: help with the shot; opp: strength of the opponent; pace: how fast it runs; protect: how easily our ball gets lost. */
export const LEVELS: Record<Level, { aim: number; opp: number; pace: number; protect: number }> = {
  junior: { aim: 0.95, opp: -0.3, pace: 0.8, protect: 0.15 },
  profi: { aim: 0.65, opp: -0.12, pace: 0.93, protect: 0.5 },
  legende: { aim: 0.3, opp: 0.08, pace: 1, protect: 1 },
};
export interface Stats { shots: number; onTarget: number; saves: number; passes: number; corners: number; fouls: number; ball: number }
export interface MatchOptions {
  clubs: [Club, Club];
  seed: number;
  /** null: both sides are played by the computer. */
  level: Level | null;
  /** Two humans, one per team. */
  versus?: boolean;
  /** Seconds per half. */
  half?: number;
  /** A draw goes on until the next goal. */
  final?: boolean;
}

const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
const dist = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.hypot(a.x - b.x, a.z - b.z);
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
export const JOG = 5.1;
export const SPRINT = 7.7;
/** Seconds from the decision to the contact. */
const WIND = { pass: 0.11, shot: 0.17, head: 0.16 };
export const SLIDE_S = 0.55;
const SLIDE_UP = 1.15;
const DIVE_S = 1.5;
const FALL_S = 1.9;
const RESTART_NEAR = 6;

export class Match {
  readonly teams: [Player[], Player[]];
  readonly players: Player[];
  readonly ref = { x: 0, z: 8, vx: 0, vz: 0, face: 0, ph: 0 };
  readonly ball: Ball = { x: 0, y: BR, z: 0, vx: 0, vy: 0, vz: 0, curve: 0 };
  readonly clubs: [Club, Club];
  readonly level: Level | null;
  readonly halfS: number;
  owner: Player | null = null;
  last: Player | null = null;
  shooter: Player | null = null;
  /** Seconds since the last shot left the foot. */
  shotAge = 99;
  restart: Restart | null = null;
  phase: Phase = 'play';
  /** Seconds in this phase. */
  t = 0;
  clock = 0;
  half: 1 | 2 | 3 = 1;
  score: [number, number] = [0, 0];
  scorers: { team: Team; name: string; minute: number }[] = [];
  readonly stats: [Stats, Stats];
  /** The humans by team; null = the computer plays. */
  readonly seats: [Seat | null, Seat | null];
  scorer: Player | null = null;
  private goalTeam: Team = 0;
  private readonly r: Rng;
  private readonly final: boolean;
  private readonly firstKick: Team;
  private events: MatchEvent[] = [];
  private brain = 0;
  private chasers: Player[] = [];
  private shotPath: { t: number; y: number; z: number } | null = null;
  private readonly order: Player[];

  constructor(o: MatchOptions) {
    this.r = mulberry32(o.seed);
    this.clubs = o.clubs;
    this.level = o.level;
    this.halfS = o.half ?? 150;
    this.final = o.final ?? false;
    const side = (team: Team): Player[] => o.clubs[team].squad.map((info, idx) => ({
      team, idx, info, role: info.role, x: 0, z: 0, vx: 0, vz: 0, face: team ? -Math.PI / 2 : Math.PI / 2, ph: this.r(), act: Act.none, t: 0, ax: 0, ay: 0, az: 0,
      stamina: 1, cd: 0, think: this.r() * 0.3, run: 0, runZ: 0, plan: null, touched: false, side: 1, sprinting: false,
    }));
    this.teams = [side(0), side(1)];
    this.players = [...this.teams[0], ...this.teams[1]];
    this.order = [...this.players];
    const zero = (): Stats => ({ shots: 0, onTarget: 0, saves: 0, passes: 0, corners: 0, fouls: 0, ball: 0 });
    this.stats = [zero(), zero()];
    this.firstKick = this.r() < 0.5 ? 0 : 1;
    const seat = (t: Team): Seat => ({ input: { x: 0, z: 0, sprint: false }, ctrl: this.teams[t][6]!, charge: null, switchCd: 0 });
    this.seats = [o.level ? seat(0) : null, o.level && o.versus ? seat(1) : null];
    this.setRestart('kickoff', this.firstKick, 0, 0);
  }

  /** What the first human does; without one the computer's match has an empty seat. */
  get input(): Input { return this.seats[0]?.input ?? { x: 0, z: 0, sprint: false }; }
  get ctrl(): Player | null { return this.seats[0]?.ctrl ?? null; }
  get charge(): number | null { return this.seats[0]?.charge ?? null; }
  set charge(v: number | null) { if (this.seats[0]) this.seats[0].charge = v; }

  // ---- helpers ----------------------------------------------------------------------

  dir(t: Team): 1 | -1 { return t === 0 ? 1 : -1; }
  minute(): number { return Math.min(this.half === 3 ? 120 : 90, Math.max(1, Math.ceil((this.clock / (2 * this.halfS)) * 90))); }
  keeper(t: Team): Player { return this.teams[t][0]!; }
  private foes(p: Player): Player[] { return this.teams[p.team ? 0 : 1]; }
  private rnd(a: number, b: number): number { return a + (b - a) * this.r(); }
  /** Roughly normal, -1 .. 1. */
  private err(): number { return (this.r() + this.r() + this.r()) / 1.5 - 1; }
  /** Against each other nobody gets a better team. */
  private get versus(): boolean { return this.seats[1] !== null; }
  skill(t: Team): number { return this.versus ? 0.9 : clamp(this.clubs[t].skill + (t === 1 && this.level ? LEVELS[this.level].opp : 0), 0.55, 1.25); }
  private human(p: Player): boolean { return this.seats[p.team]?.ctrl === p; }
  private emit(e: MatchEvent): void { this.events.push(e); }
  /** On the ground or in the middle of something: cannot be steered. */
  busy(p: Player): boolean {
    return p.act === Act.slide || p.act === Act.dive || p.act === Act.fall || ((p.act === Act.kick || p.act === Act.head) && p.t < 0.12);
  }
  private near(p: Player): [Player, number] {
    let best = this.foes(p)[0]!;
    let bd = 1e9;
    for (const o of this.foes(p)) {
      const d = dist(o, p);
      if (d < bd) [best, bd] = [o, d];
    }
    return [best, bd];
  }
  /** Distance of the closest opponent to the line from a to b. */
  private lane(a: { x: number; z: number }, b: { x: number; z: number }, team: Team, goalie = true): number {
    const [dx, dz] = [b.x - a.x, b.z - a.z];
    const l2 = dx * dx + dz * dz || 1;
    let m = 99;
    for (const o of this.teams[team ? 0 : 1]) {
      if (!goalie && o.role === 'G') continue;
      const k = clamp(((o.x - a.x) * dx + (o.z - a.z) * dz) / l2, 0, 1);
      m = Math.min(m, Math.hypot(a.x + dx * k - o.x, a.z + dz * k - o.z));
    }
    return m;
  }
  inBox(x: number, z: number, team: Team): boolean {
    return x * -this.dir(team) > HL - BOX_L && Math.abs(z) < BOX_W;
  }

  // ---- movement ---------------------------------------------------------------------

  private accel(p: Player, vx: number, vz: number, dt: number, max = 11): void {
    const [dx, dz] = [vx - p.vx, vz - p.vz];
    const d = Math.hypot(dx, dz);
    const k = d > max * dt ? (max * dt) / d : 1;
    p.vx += dx * k;
    p.vz += dz * k;
  }
  private go(p: Player, x: number, z: number, speed: number, dt: number, stop = 0.3): void {
    const [dx, dz] = [x - p.x, z - p.z];
    const d = Math.hypot(dx, dz);
    const s = d > stop ? Math.min(speed, d * 2.6) : 0;
    p.sprinting = s > 6;
    this.accel(p, d ? (dx / d) * s : 0, d ? (dz / d) * s : 0, dt);
  }
  private top(p: Player): number {
    return (p.team === 1 && this.level && !this.versus ? LEVELS[this.level].pace : 1) * (SPRINT + (p.role === 'S' ? 0.3 : 0)) * (0.86 + 0.14 * this.skill(p.team)) * (0.8 + 0.2 * Math.min(1, p.stamina * 2.5));
  }

  // ---- kicking ----------------------------------------------------------------------

  /** The ball can be played by this player now or in the next moment. */
  canPlay(p: Player): boolean {
    if (this.owner === p) return true;
    if (this.owner || p.cd > 0) return false;
    const b = this.ball;
    const d = Math.hypot(b.x + b.vx * 0.12 - p.x, b.z + b.vz * 0.12 - p.z);
    return d < 1.5 && b.y < 2.35;
  }
  private begin(p: Player, plan: Plan): void {
    if (this.busy(p)) return;
    const b = this.ball;
    const high = !this.owner && b.y > 1.15;
    p.plan = plan;
    p.act = high ? Act.head : Act.kick;
    p.t = -(high ? WIND.head : plan.kind === 'shot' ? WIND.shot : WIND.pass);
    p.ax = b.x;
    p.ay = b.y;
    p.az = b.z;
    const to = plan.kind === 'pass' ? [plan.mate.x - p.x, plan.mate.z - p.z] : plan.kind === 'shot' ? [this.dir(p.team) * HL - p.x, plan.z - p.z] : [plan.dx, plan.dz];
    p.face = Math.atan2(to[0]!, to[1]!);
  }
  /** The moment of contact. */
  private strike(p: Player): void {
    const plan = p.plan;
    p.plan = null;
    const b = this.ball;
    const head = p.act === Act.head;
    if (!plan || this.phase !== 'play' || (this.owner && this.owner !== p) || Math.hypot(b.x - p.x, b.z - p.z) > 1.35 || b.y > 2.5) return; // too late: hits the air
    const restart = this.restart;
    p.ax = b.x;
    p.ay = b.y;
    p.az = b.z;
    this.owner = null;
    this.last = p;
    this.shooter = null;
    this.shotPath = null;
    b.curve = 0;
    p.cd = 0.35;
    const sk = this.skill(p.team);
    const tired = 1 + 0.4 * (1 - p.stamina);
    if (plan.kind === 'pass') {
      const m = plan.mate;
      let d = Math.hypot(m.x - b.x, m.z - b.z);
      const t = plan.high ? d / 12 : passTime(d);
      const [tx, tz] = [clamp(m.x + m.vx * t * 0.85, -HL + 1, HL - 1), clamp(m.z + m.vz * t * 0.85, -HW + 0.8, HW - 0.8)];
      d = Math.hypot(tx - b.x, tz - b.z) || 1;
      const a = Math.atan2(tx - b.x, tz - b.z) + (this.err() * 0.11 * tired) / sk;
      const v = plan.high ? clamp(5 + d * 0.5, 9, 18) : head ? Math.min(13, passSpeed(d)) : passSpeed(d);
      b.vx = Math.sin(a) * v;
      b.vz = Math.cos(a) * v;
      b.vy = plan.high ? loft(d, 0.6, v) : d > 18 ? 1.4 : 0.35;
      this.stats[p.team].passes++;
    } else if (plan.kind === 'shot') {
      const gx = this.dir(p.team) * (HL + 0.3);
      const d = Math.hypot(gx - b.x, plan.z - b.z);
      const v = (head ? 11 + 4 * plan.power : 15 + 13.5 * plan.power) * (p.role === 'S' ? 1.04 : 1);
      const press = this.near(p)[1] < 1.6 ? 1.35 : 1;
      const spread = ((head ? 0.13 : 0.06 + 0.1 * plan.power) * press * tired) / sk;
      const flat = Math.atan2(gx - b.x, plan.z - b.z) + this.err() * spread;
      const h = Math.max(BR, 0.15 + 1.45 * plan.power * plan.power + this.err() * d * spread * 0.75);
      // a little spin away from the keeper; the direction makes up for it
      const spin = head ? 0 : (this.err() * 0.35) * (d > 12 ? 1 : 0.4);
      const a = flat - (spin * d) / (2 * v);
      b.vx = Math.sin(a) * v;
      b.vz = Math.cos(a) * v;
      b.vy = b.y > h + 0.3 ? ((h - b.y) / d) * v + (4.9 * d) / v : loft(d, h, v);
      b.curve = spin;
      this.shooter = p;
      this.shotAge = 0;
      this.stats[p.team].shots++;
      const goal = crossing(b, this.dir(p.team) * HL, 3);
      if (goal && Math.abs(goal.z) < GW && goal.y < GH) this.stats[p.team].onTarget++;
    } else {
      const l = Math.hypot(plan.dx, plan.dz) || 1;
      b.vx = (plan.dx / l) * plan.speed;
      b.vz = (plan.dz / l) * plan.speed;
      b.vy = plan.vy;
    }
    b.y = Math.max(b.y, BR + 0.01);
    if (restart) this.restart = null;
    this.emit({ type: 'kick', speed: Math.hypot(b.vx, b.vy, b.vz), who: p, shot: plan.kind === 'shot' });
  }

  /** Team mates in passing distance, best first; `pref` = wanted direction. */
  options(p: Player, pref: { x: number; z: number } | null): { mate: Player; d: number; safe: number; s: number }[] {
    const out = [];
    const d = this.dir(p.team);
    for (const m of this.teams[p.team]) {
      if (m === p || m.role === 'G' || m.act === Act.fall) continue;
      const far = dist(m, p);
      if (far < 3.5 || far > 32) continue;
      const lead = { x: m.x + m.vx * passTime(far) * 0.8, z: m.z + m.vz * passTime(far) * 0.8 };
      const safe = this.lane(p, lead, p.team);
      const open = Math.min(...this.foes(p).map((o) => dist(o, lead)));
      let s = (lead.x - p.x) * d * 0.3 + Math.min(open, 7) * 0.9 + Math.min(safe, 3) * 1.8 - far * 0.07;
      if (pref) s += (((lead.x - p.x) * pref.x + (lead.z - p.z) * pref.z) / (Math.hypot(lead.x - p.x, lead.z - p.z) || 1)) * 14;
      out.push({ mate: m, d: far, safe, s });
    }
    return out.sort((a, b) => b.s - a.s);
  }
  private pass(p: Player, o: { mate: Player; d: number; safe: number }, high = false): void {
    this.begin(p, { kind: 'pass', mate: o.mate, high: high || (o.safe < 0.9 && o.d > 12) });
  }

  // ---- commands of the humans -----------------------------------------------------------

  private aim(team: Team): { x: number; z: number } | null {
    const i = this.seats[team]?.input;
    const l = i ? Math.hypot(i.x, i.z) : 0;
    return i && l > 0.2 ? { x: i.x / l, z: i.z / l } : null;
  }
  private mayKick(team: Team): boolean {
    const c = this.seats[team]?.ctrl;
    if (!c || this.phase !== 'play') return false;
    return this.restart ? this.restart.taker === c && this.restart.ready > 0 : this.canPlay(c);
  }
  /** With the ball (or just before it): 'attack', else 'defend'. */
  modeOf(team: Team): 'attack' | 'defend' { return this.mayKick(team) || this.owner?.team === team || (this.restart?.team === team) ? 'attack' : 'defend'; }
  get mode(): 'attack' | 'defend' { return this.modeOf(0); }

  /** Pass; without the ball a tackle. */
  pressPass(team: Team = 0): void {
    const c = this.seats[team]?.ctrl;
    if (!c || this.phase !== 'play' || this.busy(c)) return;
    if (this.mayKick(team)) {
      const pref = this.aim(team) ?? { x: Math.sin(c.face), z: Math.cos(c.face) };
      if (this.restart) return this.take(this.restart, pref, null);
      const o = this.options(c, pref)[0];
      if (o) this.pass(c, o);
      else this.begin(c, { kind: 'away', dx: pref.x, dz: pref.z, speed: 12, vy: 0.4 });
    } else if (!this.restart && this.owner?.team !== team) this.tackle(c);
  }
  /** Shot button down; without the ball: other player. */
  pressShot(team: Team = 0): void {
    const s = this.seats[team];
    if (!s || this.phase !== 'play') return;
    if (this.mayKick(team)) s.charge = 0;
    else if (!this.restart && this.owner?.team !== team) this.switchTo(team);
  }
  releaseShot(power: number | null = null, team: Team = 0): void {
    const s = this.seats[team];
    if (!s) return;
    const force = power ?? s.charge;
    s.charge = null;
    const c = s.ctrl;
    if (force === null || !c || !this.mayKick(team) || this.busy(c)) return;
    const p = clamp(force, 0.15, 1);
    if (this.restart) return this.take(this.restart, this.aim(team), p);
    this.shoot(c, p, this.aim(team));
  }
  /** Shot towards the wanted direction; the help pulls it between the posts. */
  private shoot(p: Player, power: number, want: { x: number; z: number } | null): void {
    const gx = this.dir(p.team) * HL;
    const to = want ?? { x: Math.sin(p.face), z: Math.cos(p.face) };
    const ahead = to.x * this.dir(p.team);
    if (ahead < 0.25 && !(want === null) && Math.abs(gx - p.x) > 12) {
      this.begin(p, { kind: 'away', dx: to.x, dz: to.z, speed: 12 + 12 * power, vy: 2 + 5 * power }); // a long ball or clearance
      return;
    }
    const raw = ahead > 0.25 ? p.z + (to.z / to.x) * (gx - p.x) : Math.sign(to.z) * (GW - 0.5);
    const help = this.level ? LEVELS[this.level].aim : 0.8;
    const inside = clamp(raw, -(GW - 0.45), GW - 0.45);
    this.begin(p, { kind: 'shot', power, z: raw + (inside - raw) * help });
  }
  switchTo(team: Team = 0): void {
    const s = this.seats[team];
    if (!s) return;
    const next = this.teams[team].filter((p) => p.role !== 'G' && p !== s.ctrl && p.act !== Act.fall).sort((a, b) => this.need(a) - this.need(b))[0];
    if (next) s.ctrl = next;
    s.switchCd = 0.8;
  }
  /** How well placed a defender is: close to the ball, better between ball and own goal. */
  private need(p: Player): number {
    return dist(p, this.ball) + ((p.x - this.ball.x) * this.dir(p.team) > 0 ? 3 : 0) + (p.act === Act.slide ? 5 : 0);
  }
  private tackle(p: Player): void {
    if (this.busy(p)) return;
    const b = this.ball;
    const d = Math.hypot(b.x - p.x, b.z - p.z);
    const a = d < 5 ? Math.atan2(b.x + b.vx * 0.2 - p.x, b.z + b.vz * 0.2 - p.z) : p.face;
    if (d < 1.35 && this.owner) { // standing tackle
      p.act = Act.kick;
      p.t = -0.07;
      p.plan = null;
      p.face = a;
      p.ax = b.x;
      p.ay = BR;
      p.az = b.z;
      if (this.r() < 0.72) this.steal(p, this.owner);
      return;
    }
    const v = Math.max(6.5, Math.hypot(p.vx, p.vz) + 0.8);
    p.act = Act.slide;
    p.t = 0;
    p.face = a;
    p.touched = false;
    p.vx = Math.sin(a) * v;
    p.vz = Math.cos(a) * v;
  }
  private steal(p: Player, from: Player): void {
    from.cd = 0.9;
    this.shooter = null;
    if (from.act === Act.kick && from.t < 0) from.plan = null;
    if (this.r() < 0.55) this.gain(p);
    else {
      this.owner = null;
      this.last = p;
      p.cd = 0.15;
      const a = p.face + this.rnd(-0.9, 0.9);
      Object.assign(this.ball, { vx: Math.sin(a) * 6.5, vz: Math.cos(a) * 6.5, vy: 0.8, curve: 0 });
    }
    this.emit({ type: 'tackle', who: p });
  }
  private gain(p: Player): void {
    this.owner = this.last = p;
    this.shooter = null;
    this.shotPath = null;
    p.think = this.rnd(0.15, 0.4);
    const s = this.seats[p.team];
    if (s && p.role !== 'G') s.ctrl = p;
  }

  // ---- the computer -------------------------------------------------------------------

  private formation(p: Player): { x: number; z: number } {
    const d = this.dir(p.team);
    const b = this.ball;
    const ours = this.owner?.team === p.team || (!!this.restart && this.restart.team === p.team);
    const push = this.owner ? (ours ? 0.24 : -0.16) : 0;
    let x = d * (p.info.u * HL * 0.6 + push * HL) + b.x * 0.52;
    let z = p.info.v * HW * (ours ? 0.98 : 0.74);
    z += (b.z - z) * (ours ? 0.2 : 0.36);
    if (p.role === 'D') x = d * Math.min(x * d, 11);
    if (p.role === 'S') x = d * Math.max(x * d, ours ? 0 : -9);
    if (p.run > 0) {
      x = d * Math.min(HL - 5, Math.max(x * d, b.x * d + 10));
      z = p.runZ;
    }
    return { x: clamp(x, -HL + 2, HL - 2), z: clamp(z, -HW + 1.2, HW - 1.2) };
  }
  /** Goal side of the opponent this player looks after. */
  private marking(p: Player): { x: number; z: number } | null {
    if (p.role === 'S') return null;
    const f = this.formation(p);
    let best: Player | null = null;
    let bd = 9;
    for (const o of this.foes(p)) {
      if (o.role === 'G' || o === this.owner) continue;
      const d = dist(o, f);
      if (d < bd) [best, bd] = [o, d];
    }
    if (!best) return null;
    const [gx, gz] = [-this.dir(p.team) * HL - best.x, -best.z];
    const l = Math.hypot(gx, gz) || 1;
    return { x: best.x + (gx / l) * 1.5, z: best.z + (gz / l) * 1.5 };
  }
  /** Where a player running at `speed` meets the ball. */
  private meet(p: Player, speed: number): { x: number; z: number } {
    const o = this.owner;
    const c = { ...this.ball };
    for (let t = 0; t < 3; t += 0.1) {
      const at = o ? { x: o.x + o.vx * t, z: o.z + o.vz * t } : c;
      if ((o || c.y < 1.6) && dist(at, p) <= speed * t + 0.4) return { x: clamp(at.x, -HL - 1, HL + 1), z: clamp(at.z, -HW - 1, HW + 1) };
      if (!o) for (let i = 0; i < 4; i++) flight(c, 0.025);
    }
    return { x: clamp(c.x, -HL, HL), z: clamp(c.z, -HW, HW) };
  }
  private plan(): void {
    this.chasers = [];
    for (const t of [0, 1] as const) {
      if (this.owner?.team === t) continue;
      const list = this.teams[t].filter((p) => p.role !== 'G' && p.act !== Act.fall).sort((a, b) => this.need(a) - this.need(b));
      const free = list.filter((p) => !this.human(p));
      const danger = !!this.owner && this.ball.x * this.dir(t) < -8;
      const n = (danger ? 2 : 1) - (list[0] && this.human(list[0]) ? 1 : 0);
      this.chasers.push(...free.slice(0, n));
    }
    for (const t of [0, 1] as const) {
      const s = this.seats[t];
      if (!s?.ctrl || this.restart || this.owner?.team === t || s.switchCd > 0) continue;
      const best = this.teams[t].filter((p) => p.role !== 'G' && p.act !== Act.fall).sort((a, b) => this.need(a) - this.need(b))[0]!;
      if (best !== s.ctrl && !this.busy(s.ctrl) && this.need(best) < this.need(s.ctrl) - 3) s.ctrl = best;
    }
  }
  private field(p: Player, dt: number): void {
    const sk = this.skill(p.team);
    const o = this.owner;
    const top = this.top(p);
    if (o === p) return this.dribble(p, dt, sk);
    const chase = this.chasers.includes(p);
    let to: { x: number; z: number };
    if (chase) to = this.meet(p, top * 0.92);
    else if (o && o.team !== p.team) to = this.marking(p) ?? this.formation(p);
    else {
      to = this.formation(p);
      // runs into space
      if (o && p.role !== 'D' && p.run <= 0 && this.r() < dt * 0.3) {
        p.run = this.rnd(1.6, 3);
        p.runZ = clamp(p.z + this.rnd(-9, 9), -HW + 3, HW - 3);
      }
    }
    p.run -= dt;
    this.go(p, to.x, to.z, chase || p.run > 0 || dist(p, to) > 9 ? top * (chase ? 1 : 0.92) : JOG, dt, chase ? 0.05 : 0.5);
    const b = this.ball;
    const d = Math.hypot(b.x - p.x, b.z - p.z);
    // a loose ball comes: shoot or head first time, or clear it
    if (!o && chase && this.canPlay(p) && !this.restart && !this.busy(p)) {
      const goal = Math.hypot(this.dir(p.team) * HL - p.x, p.z);
      if (goal < 13 && Math.abs(p.z) < 9 && this.last?.team === p.team && this.last !== p) this.shotOf(p, sk);
      else if (b.y > 1.2 && this.inBox(p.x, p.z, p.team)) this.begin(p, { kind: 'away', dx: this.dir(p.team), dz: p.z > 0 ? 0.6 : -0.6, speed: 13, vy: 5 });
    }
    if (o && o.team !== p.team && o.role !== 'G' && p.cd <= 0 && !this.restart && !this.busy(p)) {
      const protect = this.level && this.human(o) ? LEVELS[this.level].protect : 1;
      // the body between opponent and ball protects it
      const shield = Math.hypot(b.x - p.x, b.z - p.z) > dist(o, p) + 0.25 ? 0.4 : 1;
      if (d < 1.25 && this.r() < dt * 0.8 * sk * protect * shield) {
        p.act = Act.kick;
        p.t = -0.07;
        p.plan = null;
        Object.assign(p, { ax: b.x, ay: BR, az: b.z, face: Math.atan2(b.x - p.x, b.z - p.z) });
        this.steal(p, o);
      } else if (d > 1.4 && d < 2.8 && chase && this.r() < dt * 0.3 * protect && Math.hypot(o.vx, o.vz) > 4) this.tackle(p);
    }
  }
  private shotOf(p: Player, sk: number): void {
    const k = this.keeper(p.team ? 0 : 1);
    const side = Math.abs(k.z) > 0.35 ? -Math.sign(k.z) : this.r() < 0.5 ? -1 : 1;
    this.begin(p, { kind: 'shot', power: this.rnd(0.35, 0.85), z: side * (GW - this.rnd(0.35, 0.9) / sk) });
  }
  private dribble(p: Player, dt: number, sk: number): void {
    const d = this.dir(p.team);
    const gx = d * HL;
    const goal = Math.hypot(gx - p.x, p.z);
    const [o, od] = this.near(p);
    if ((p.think -= dt) <= 0 && !this.busy(p)) {
      p.think = this.rnd(0.22, 0.42) / sk;
      const open = this.lane(p, { x: gx, z: 0 }, p.team, false);
      const angle = Math.abs(p.z) / Math.max(1, HL - p.x * d);
      if (goal < 23 && angle < 1.4 && (open > 0.55 || goal < 10) && this.r() < 1.15 - goal / 26) return this.shotOf(p, sk);
      const best = this.options(p, null)[0];
      if (best) {
        const forward = (best.mate.x - p.x) * d;
        const cross = Math.abs(p.z) > 11 && p.x * d > HL - 13;
        if (cross && this.inBox(best.mate.x, best.mate.z, p.team ? 0 : 1)) return this.pass(p, best, true);
        if ((od < 2.8 && best.safe > 0.8 && this.r() < 0.7) || (forward > 6 && best.safe > 1.4 && this.r() < 0.4) || this.r() < 0.06) return this.pass(p, best);
      }
    }
    // the free direction that brings us closest to the goal
    let [bx, bz, bs]: number[] = [d, 0, -1e9];
    for (let i = -4; i <= 4; i++) {
      const a = Math.atan2(gx - p.x, -p.z * 0.6) + i * 0.32;
      const at = { x: p.x + Math.sin(a) * 4.5, z: p.z + Math.cos(a) * 4.5 };
      let s = -Math.abs(i) * 0.45;
      for (const q of this.foes(p)) if (q.role !== 'G') s -= 3.2 / (0.6 + dist(q, at)) + (q === o ? 2 / (0.6 + dist(q, { x: (p.x + at.x) / 2, z: (p.z + at.z) / 2 })) : 0);
      if (Math.abs(at.z) > HW - 0.8 || Math.abs(at.x) > HL - 0.5) s -= 6;
      if (s > bs!) [bx, bz, bs] = [Math.sin(a), Math.cos(a), s];
    }
    const v = od < 7 ? this.top(p) * 0.86 : JOG;
    p.sprinting = v > 6;
    this.accel(p, bx! * v, bz! * v, dt, 9);
  }

  private goalie(p: Player, dt: number): void {
    const d = this.dir(p.team);
    const gx = -d * HL;
    const b = this.ball;
    const sk = this.skill(p.team);
    if (this.owner === p) {
      this.accel(p, 0, 0, dt);
      p.face += wrap((d > 0 ? Math.PI / 2 : -Math.PI / 2) - p.face) * Math.min(1, dt * 5);
      if (p.act === Act.hold && p.t > 1.5) {
        const o = this.options(p, null).filter((x) => x.safe > 1.6)[0];
        if (o) this.pass(p, o, o.d > 20);
        else this.begin(p, { kind: 'away', dx: d, dz: this.rnd(-0.4, 0.4), speed: 19, vy: 9 });
      }
      return;
    }
    if (p.act === Act.dive) return;
    const coming = !this.owner && !this.restart && b.vx * -d > 3;
    if (coming) {
      const c = crossing(b, p.x, 1.4) ?? this.shotPath;
      // sees the shot, needs a moment, then goes
      if (c && Math.abs(c.z) < GW + 0.8 && c.y < GH + 0.5) {
        const dz = c.z - p.z;
        const react = (this.shooter ? 0.25 : 0.05) / sk;
        if (this.shotAge > react) {
          if (Math.abs(dz) < 0.5 + c.t * 2.2 && c.y < 2.2) this.go(p, p.x, c.z, 4.2, dt, 0.05);
          else if (c.t < 0.62) {
            p.act = Act.dive;
            p.t = 0;
            p.touched = false;
            const far = clamp(dz, -2.75, 2.75);
            p.side = far < 0 ? -1 : 1;
            Object.assign(p, { ax: p.x, ay: clamp(c.y, 0.15, 2.4), az: p.z + far });
            // the jump covers what the arms do not
            p.vz = (Math.sign(far) * Math.max(0, Math.abs(far) - 1.25)) / Math.max(0.24, c.t);
            p.vz = clamp(p.vz, -3.3 * sk, 3.3 * sk);
            p.vx = 0;
            p.face = d > 0 ? Math.PI / 2 : -Math.PI / 2;
          }
        } else this.accel(p, 0, 0, dt);
        return;
      }
    }
    const far = Math.hypot(b.x - gx, b.z);
    // a loose ball in the box: be there first
    if (!this.owner && !this.restart && this.inBox(b.x, b.z, p.team) && b.y < 2) {
      const m = this.meet(p, 6.3);
      const mine = dist(p, m) / 6.3;
      const theirs = Math.min(...this.foes(p).map((o) => dist(o, m) / 7));
      if (mine < theirs - 0.1) return this.go(p, m.x, m.z, 6.5, dt, 0.05);
    }
    // one against one: come out and make the goal small
    const alone = this.owner && this.owner.team !== p.team && far < 13;
    const out = alone ? clamp(far * 0.3, 1.2, 3.8) : clamp(far * 0.11, 0.7, 3.5);
    const a = Math.atan2(b.z, (b.x - gx) * d);
    this.go(p, gx + d * Math.cos(a) * out, clamp(Math.sin(a) * out * 1.15, -GW, GW), 4.6, dt, 0.08);
  }
  /** Hands, body or legs of the keeper reach the ball. */
  private save(p: Player): void {
    const b = this.ball;
    if (this.owner || this.restart || p.cd > 0 || p.act === Act.fall || !this.inBox(b.x, b.z, p.team)) return;
    const s = p.side;
    let reach: number;
    if (p.act === Act.dive) {
      if (p.t > 0.75) return;
      const k = Math.min(1, p.t / 0.3); // arms and body stretch
      const [hz, hy] = [p.z + s * (0.35 + 0.85 * k), 0.95 + (p.ay - 0.95) * k];
      const u = clamp(((b.z - p.z) * (hz - p.z) + (b.y - 0.85) * (hy - 0.85)) / ((hz - p.z) ** 2 + (hy - 0.85) ** 2), 0, 1);
      reach = Math.hypot(b.z - (p.z + (hz - p.z) * u), b.y - (0.85 + (hy - 0.85) * u));
    } else reach = Math.max(0, Math.abs(b.z - p.z) - 0.42) + Math.max(0, b.y - 2.35);
    if (Math.abs(b.x - p.x) > 0.55 || reach > 0.24) return;
    const v = Math.hypot(b.vx, b.vy, b.vz);
    if (v < 2 && p.act === Act.dive) return;
    const shot = this.shooter && this.shooter.team !== p.team && this.shotAge < 4;
    const held = v < 13 || (reach < 0.12 && v < 21 && this.r() < 0.55 * this.skill(p.team));
    if (shot) this.stats[p.team].saves++;
    if (shot) this.emit({ type: 'save', who: p, held });
    this.shooter = null;
    this.shotPath = null;
    this.last = p;
    if (held) {
      this.owner = p;
      if (p.act !== Act.dive) {
        p.act = Act.hold;
        p.t = 0;
      }
      return;
    }
    p.cd = 0.5;
    const d = this.dir(p.team);
    b.vx = d * v * this.rnd(-0.3, 0.25);
    b.vz = (Math.sign(b.z - p.z) || s) * v * this.rnd(0.25, 0.5);
    b.vy = this.rnd(1, 4.5);
    b.curve = 0;
  }

  // ---- restarts -------------------------------------------------------------------------

  private setRestart(kind: RestartKind, team: Team, x: number, z: number): void {
    const own = this.teams[team];
    const from = (p: Player): number => Math.hypot(p.x - x, p.z - z) + (p.act === Act.fall ? 8 : 0);
    const taker = kind === 'goalkick' ? own[0]! : kind === 'kickoff' || kind === 'penalty' ? own[6]! : own.filter((p) => p.role !== 'G').sort((a, b) => from(a) - from(b))[0]!;
    this.restart = { kind, team, x, z, taker, t: 0, ready: 0 };
    this.owner = null;
    this.shooter = null;
    this.shotPath = null;
    for (const s of this.seats) if (s) s.charge = null;
    for (const p of this.players) {
      p.plan = null;
      p.run = 0;
    }
    if (kind === 'corner') this.stats[team].corners++;
    if (kind === 'kickoff') {
      Object.assign(this.ball, { x: 0, y: BR, z: 0, vx: 0, vy: 0, vz: 0, curve: 0 });
      for (const p of this.players) {
        const d = this.dir(p.team);
        p.x = p === taker ? -d * 0.75 : d * Math.min(p.role === 'S' ? -6.5 : -2, p.info.u * HL * 0.92);
        p.z = p === taker ? 0 : p.info.v * HW * 0.8 + (p.role === 'S' ? 2 : 0);
        Object.assign(p, { vx: 0, vz: 0, act: Act.none, t: 0, cd: 0, face: d > 0 ? Math.PI / 2 : -Math.PI / 2 });
      }
    }
    const seat = this.seats[team];
    if (seat && taker.role !== 'G') seat.ctrl = taker;
    this.emit({ type: 'restart', kind, team });
  }
  private spot(r: Restart): { x: number; z: number } {
    const d = this.dir(r.team);
    if (r.kind === 'throw') return { x: r.x, z: r.z + Math.sign(r.z) * 0.3 };
    if (r.kind === 'corner') return { x: r.x + Math.sign(r.x) * 0.45, z: r.z + Math.sign(r.z) * 0.6 };
    return { x: r.x - d * (r.kind === 'penalty' ? 1.1 : 0.75), z: r.z };
  }
  /** Where everybody else goes while the ball rests. */
  private waiting(p: Player, r: Restart): { x: number; z: number } {
    const d = this.dir(r.team);
    const to = this.formation(p);
    if (r.kind === 'penalty') return { x: d * Math.min(HL - BOX_L - 1 - (p.idx % 3), Math.max(to.x * d, 8)), z: clamp(p.info.v * 14 + (p.team ? 1.4 : -1.4), -12, 12) };
    if (r.kind === 'corner' && p.role !== 'G' && !(p.team === r.team && p.role === 'D' && p.idx === 1)) {
      const near = Math.sign(r.z);
      const at = { x: d * (HL - 3.2 - ((p.idx * 1.9) % 5.5)), z: near * (((p.idx * 2.3) % 7) - 3) };
      return p.team === r.team ? at : { x: at.x + d * 0.9, z: at.z * 0.9 };
    }
    if (r.kind === 'free' && p.team !== r.team && p.idx >= 3 && p.idx <= 5 && Math.hypot(d * HL - r.x, r.z) < 24) {
      const [gx, gz] = [d * HL - r.x, -r.z]; // the wall
      const l = Math.hypot(gx, gz);
      const s = (p.idx - 4) * 0.62;
      return { x: r.x + (gx / l) * RESTART_NEAR - (gz / l) * s, z: r.z + (gz / l) * RESTART_NEAR + (gx / l) * s };
    }
    if (r.kind === 'throw' && p.team === r.team && Math.abs(p.info.u - (r.x * d) / HL) < 0.6) return { x: (to.x + r.x) / 2, z: (to.z + r.z) / 2 };
    const far = Math.hypot(to.x - r.x, to.z - r.z) || 1;
    if (p.team !== r.team && far < RESTART_NEAR) return { x: r.x + ((to.x - r.x) / far) * RESTART_NEAR, z: r.z + ((to.z - r.z) / far) * RESTART_NEAR };
    return to;
  }
  private stepRestart(r: Restart, dt: number): void {
    r.t += dt;
    const p = r.taker;
    if (r.t > 0.8 || r.kind === 'kickoff') Object.assign(this.ball, { x: r.x, y: BR, z: r.z, vx: 0, vy: 0, vz: 0, curve: 0 });
    if (p.act === Act.kick || (p.act === Act.throwIn && p.t >= 0)) return; // the ball is about to leave
    const s = this.spot(r);
    const there = dist(p, s) < 0.22 && r.t > 1;
    if (r.ready <= 0 && !there && r.t < 9) {
      if (p.act !== Act.fall) this.go(p, s.x, s.z, 6.2, dt, 0.08);
      return;
    }
    if (r.ready <= 0) {
      p.x = s.x;
      p.z = s.z;
      p.vx = p.vz = 0;
      if (r.kind === 'kickoff' || r.kind === 'penalty' || r.kind === 'free') this.emit({ type: 'whistle', n: 1 });
    }
    r.ready += dt;
    this.accel(p, 0, 0, dt, 30);
    const d = this.dir(r.team);
    const look = this.human(p) ? this.aim(p.team) : null;
    const face = look ? Math.atan2(look.x, look.z) : r.kind === 'throw' ? (r.z > 0 ? Math.PI : 0) : r.kind === 'corner' ? Math.atan2(d * (HL - 6) - p.x, -p.z) : d > 0 ? Math.PI / 2 : -Math.PI / 2;
    p.face += wrap(face - p.face) * Math.min(1, dt * 8);
    if (r.kind === 'throw') {
      p.act = Act.throwIn;
      p.t = -0.3;
      Object.assign(this.ball, { x: p.x + Math.sin(p.face) * -0.1, y: 2.02, z: p.z + Math.cos(p.face) * -0.1 });
    }
    const human = this.human(p);
    if (r.ready > (human ? 8 : r.kind === 'penalty' ? 1.6 : 0.9)) this.take(r, null, null);
  }
  /** Plays the resting ball. */
  private take(r: Restart, pref: { x: number; z: number } | null, power: number | null): void {
    const p = r.taker;
    const d = this.dir(r.team);
    const goal = Math.hypot(d * HL - r.x, r.z);
    if (r.kind === 'throw') {
      const o = this.options(p, pref).filter((x) => x.d < 17)[0];
      const to = o ? { x: o.mate.x + o.mate.vx * 0.5, z: o.mate.z + o.mate.vz * 0.5 } : { x: p.x + d * 6, z: p.z - Math.sign(p.z) * 5 };
      const [dx, dz] = [to.x - p.x, to.z - p.z];
      const l = Math.hypot(dx, dz) || 1;
      const v = clamp(4 + l * 0.6, 6, 12);
      p.act = Act.throwIn;
      p.t = 0;
      p.face = Math.atan2(dx, dz);
      this.restart = null;
      this.last = p;
      p.cd = 0.7;
      Object.assign(this.ball, { x: p.x + (dx / l) * 0.3, y: 2, z: p.z + (dz / l) * 0.3, vx: (dx / l) * v, vz: (dz / l) * v, vy: 1.6, curve: 0 });
      return;
    }
    if (r.kind === 'penalty') return this.begin(p, { kind: 'shot', power: power ?? this.rnd(0.4, 0.75), z: pref ? clamp(pref.z * 2.6, -(GW - 0.35), GW - 0.35) : (this.r() < 0.5 ? -1 : 1) * this.rnd(1.2, GW - 0.3) });
    if (r.kind === 'corner') {
      const mates = this.teams[r.team].filter((m) => m !== p && this.inBox(m.x, m.z, r.team ? 0 : 1));
      const mate = mates[Math.floor(this.r() * mates.length)];
      if (mate && power === null) return this.begin(p, { kind: 'pass', mate, high: true });
      const to = { x: d * (HL - 5) - p.x, z: this.rnd(-2, 2) - p.z };
      const l = Math.hypot(to.x, to.z);
      const v = 13 + 7 * (power ?? 0.4);
      return this.begin(p, { kind: 'away', dx: to.x, dz: to.z, speed: v, vy: loft(l, 1.7, v) });
    }
    if (r.kind === 'free' && goal < 21 && (power !== null || pref === null)) {
      if (power !== null) return this.shoot(p, power, pref);
      return this.begin(p, { kind: 'shot', power: this.rnd(0.6, 0.9), z: (this.r() < 0.5 ? -1 : 1) * (GW - 0.6) });
    }
    if (power !== null) return this.shoot(p, power, pref);
    const list = this.options(p, pref);
    const o = r.kind === 'goalkick' ? list.filter((x) => x.safe > 1.5)[0] : list[0];
    if (o) return this.pass(p, o, r.kind === 'goalkick' && o.d > 14);
    this.begin(p, { kind: 'away', dx: d, dz: this.rnd(-0.3, 0.3), speed: 18, vy: 8 });
  }

  // ---- rules ------------------------------------------------------------------------------

  private slides(p: Player): void {
    if (p.act !== Act.slide || p.t > SLIDE_S) return;
    const b = this.ball;
    const [fx, fz] = [p.x + Math.sin(p.face) * 0.75, p.z + Math.cos(p.face) * 0.75];
    if (!p.touched && !this.restart && this.phase === 'play' && b.y < 0.7 && Math.hypot(b.x - fx, b.z - fz) < 0.72 && this.owner?.role !== 'G') {
      p.touched = true;
      const from = this.owner;
      this.owner = null;
      this.last = p;
      this.shooter = null;
      if (from) from.cd = 0.7;
      const a = p.face + this.rnd(-0.5, 0.5);
      Object.assign(b, { vx: Math.sin(a) * 6, vz: Math.cos(a) * 6, vy: 0.8, curve: 0 });
      this.emit({ type: 'tackle', who: p });
    }
    for (const o of this.foes(p)) {
      if (o.act === Act.fall || o.act === Act.dive || dist(o, { x: fx, z: fz }) > 0.55) continue;
      o.act = Act.fall;
      o.t = 0;
      if (this.owner === o) this.owner = null;
      if (p.touched || this.restart || this.phase !== 'play') continue;
      const penalty = this.inBox(o.x, o.z, p.team);
      this.stats[p.team].fouls++;
      this.emit({ type: 'foul', who: p, on: o, penalty });
      this.emit({ type: 'whistle', n: 1 });
      const d = this.dir(o.team);
      if (penalty) this.setRestart('penalty', o.team, d * (HL - SPOT), 0);
      else this.setRestart('free', o.team, clamp(o.x, -HL + 2, HL - 2), clamp(o.z, -HW + 1, HW - 1));
      return;
    }
  }
  /** Keeps the owned ball at the feet: it runs ahead and is touched again every stride. */
  private carry(p: Player, dt: number): void {
    const b = this.ball;
    if (p.role === 'G') {
      const s = p.side;
      const lying = p.act === Act.dive;
      const at = lying ? { x: p.x + Math.sin(p.face) * 0.35, y: Math.max(0.2, 0.9 - p.t * 1.6), z: p.z + s * 0.5 } : { x: p.x + Math.sin(p.face) * 0.34, y: 1.12, z: p.z + Math.cos(p.face) * 0.34 };
      const k = Math.min(1, dt * 14);
      b.x += (at.x - b.x) * k;
      b.y += (at.y - b.y) * k;
      b.z += (at.z - b.z) * k;
      b.vx = b.vy = b.vz = 0;
      return;
    }
    const v = Math.hypot(p.vx, p.vz);
    const saw = Math.abs(Math.sin(p.ph * Math.PI)); // once per stride
    const far = p.act === Act.kick ? 0.5 : 0.36 + Math.min(0.62, v * 0.085) * saw;
    const a = v > 0.8 && p.act !== Act.kick ? Math.atan2(p.vx, p.vz) : p.face;
    const right = -0.1; // the ball lies in front of the kicking foot
    const [tx, tz] = [p.x + Math.sin(a) * far + Math.cos(a) * right, p.z + Math.cos(a) * far - Math.sin(a) * right];
    const k = 1 - Math.exp(-dt * 16);
    const [dx, dz] = [(tx - b.x) * k, (tz - b.z) * k];
    b.vx = dx / dt;
    b.vz = dz / dt;
    b.vy = 0;
    b.x += dx;
    b.z += dz;
    b.y += (BR - b.y) * k;
  }
  private pickup(): void {
    const b = this.ball;
    let best: Player | null = null;
    let bd = 1e9;
    for (const p of this.players) {
      if (p.role === 'G' || p.cd > 0 || this.busy(p) || p.plan) continue;
      const d = Math.hypot(p.x - b.x, p.z - b.z);
      if (d < (this.human(p) ? 0.95 : 0.75) && b.y < 1.5 && d < bd) [best, bd] = [p, d];
    }
    if (!best) return;
    const v = Math.hypot(b.vx - best.vx, b.vy, b.vz - best.vz);
    // first touch: a hard ball jumps off the foot
    if (v < 12 || (v < 24 && best.team === this.last?.team && this.r() < 0.85 * this.skill(best.team)) || this.r() < 0.4 * this.skill(best.team)) return this.gain(best);
    this.last = best;
    best.cd = 0.35;
    b.vx = b.vx * 0.25 + this.rnd(-2.5, 2.5);
    b.vz = b.vz * 0.25 + this.rnd(-2.5, 2.5);
    b.vy = this.rnd(0.5, 2.5);
    b.curve = 0;
    this.shooter = null;
    this.shotPath = null;
  }
  private frame(): void {
    const b = this.ball;
    const R = BR + 0.06;
    for (const sg of [-1, 1]) {
      const gx = sg * HL;
      if (Math.abs(b.x - gx) > 2.2) continue;
      for (const pz of [-GW - 0.06, GW + 0.06]) {
        const [dx, dz] = [b.x - gx, b.z - pz];
        const d = Math.hypot(dx, dz);
        if (b.y > GH + 0.12 || d >= R || d === 0) continue;
        const [nx, nz] = [dx / d, dz / d];
        const vn = b.vx * nx + b.vz * nz;
        if (vn >= 0) continue;
        b.vx -= 1.7 * vn * nx;
        b.vz -= 1.7 * vn * nz;
        b.x = gx + nx * R;
        b.z = pz + nz * R;
        this.emit({ type: 'post' });
      }
      const [dx, dy] = [b.x - gx, b.y - GH - 0.06];
      const d = Math.hypot(dx, dy);
      if (Math.abs(b.z) < GW + 0.1 && d < R && d > 0) {
        const [nx, ny] = [dx / d, dy / d];
        const vn = b.vx * nx + b.vy * ny;
        if (vn < 0) {
          b.vx -= 1.7 * vn * nx;
          b.vy -= 1.7 * vn * ny;
          b.x = gx + nx * R;
          b.y = GH + 0.06 + ny * R;
          this.emit({ type: 'post' });
        }
      }
    }
  }
  /** Ball in the goal: the net catches it. */
  private netting(): void {
    const b = this.ball;
    const sg = Math.sign(b.x);
    const deep = Math.abs(b.x) - HL;
    if (deep < 0 || Math.abs(b.z) > GW + 0.3 || b.y > GH + 0.3) return;
    const back = GD - (b.y / GH) * 0.7; // the net falls off to the back
    const v = Math.hypot(b.vx, b.vy, b.vz);
    if (deep > back - BR) {
      if (b.vx * sg > 1.5) this.emit({ type: 'net', x: b.x, y: b.y, z: b.z, speed: v });
      b.x = sg * (HL + back - BR);
      b.vx *= -0.03;
      b.vz *= 0.35;
      b.vy *= 0.4;
    }
    // off the post into the goal and out again: the net keeps a counted goal
    if (this.phase === 'goal' && b.vx * sg < 0 && deep < 0.5) b.vx = 0;
    if (Math.abs(b.z) > GW - BR) {
      if (Math.abs(b.vz) > 2) this.emit({ type: 'net', x: b.x, y: b.y, z: b.z, speed: v });
      b.z = Math.sign(b.z) * (GW - BR);
      b.vz *= -0.1;
    }
    if (b.y > GH - BR) {
      b.y = GH - BR;
      b.vy = Math.min(0, b.vy * -0.1);
    }
  }
  private bounds(): void {
    const b = this.ball;
    if (Math.abs(b.x) > HL + BR) {
      const sg = Math.sign(b.x) as 1 | -1;
      const attack: Team = sg > 0 ? 0 : 1;
      const guard: Team = attack ? 0 : 1;
      if (Math.abs(b.z) < GW && b.y < GH) return this.goal(attack);
      if (this.shooter?.team === attack) this.emit({ type: 'miss', team: attack });
      const side = b.z >= 0 ? 1 : -1;
      if (this.last?.team === guard) this.setRestart('corner', attack, sg * (HL - 0.25), side * (HW - 0.25));
      else this.setRestart('goalkick', guard, sg * (HL - 4.5), side * 3);
    } else if (Math.abs(b.z) > HW + BR) this.setRestart('throw', this.last?.team === 0 ? 1 : 0, clamp(b.x, -HL + 1, HL - 1), Math.sign(b.z) * HW);
  }
  private goal(team: Team): void {
    this.score[team]++;
    this.owner = null; // dribbled over the line: the ball stays in the net
    this.phase = 'goal';
    this.t = 0;
    this.goalTeam = team;
    const who = this.shooter?.team === team ? this.shooter : this.last?.team === team ? this.last : null;
    this.scorer = who;
    const minute = this.minute();
    this.scorers.push({ team, name: who ? who.info.name : 'Eigentor', minute });
    this.emit({ type: 'goal', team, who, own: !who, minute });
    this.emit({ type: 'whistle', n: 1 });
  }
  /** After the goal (and its replay): back to the middle. */
  kickoff(): void {
    if (this.phase !== 'goal') return;
    if (this.half === 3) return this.finish();
    this.phase = 'play';
    this.t = 0;
    this.scorer = null;
    this.setRestart('kickoff', this.goalTeam ? 0 : 1, 0, 0);
  }
  private finish(): void {
    this.phase = 'end';
    this.t = 0;
    this.restart = null;
    this.owner = null;
    this.emit({ type: 'whistle', n: 3 });
    this.emit({ type: 'end' });
  }
  private time(dt: number): void {
    this.clock += dt;
    const quiet = this.shotAge > 1.5 && this.restart?.kind !== 'penalty';
    if (!quiet) return;
    if (this.half === 1 && this.clock >= this.halfS) {
      this.clock = this.halfS;
      this.phase = 'half';
      this.t = 0;
      this.owner = null;
      this.emit({ type: 'whistle', n: 2 });
      this.emit({ type: 'half' });
    } else if (this.half === 2 && this.clock >= 2 * this.halfS) {
      if (this.final && this.score[0] === this.score[1]) {
        this.half = 3;
        this.setRestart('kickoff', this.firstKick, 0, 0);
      } else this.finish();
    }
  }

  // ---- one step -------------------------------------------------------------------------

  private person(p: Player, dt: number): void {
    const seat = this.seats[p.team]!;
    const i = seat.input;
    const m = Math.min(1, Math.hypot(i.x, i.z));
    const sprint = i.sprint && p.stamina > 0.03;
    let v = (sprint ? this.top(p) : JOG + 0.7) * m;
    if (this.owner === p) v *= seat.charge !== null ? 0.72 : 0.92;
    p.sprinting = sprint && m > 0.5;
    const l = Math.max(m, 1e-3);
    this.accel(p, (i.x / l) * v, (i.z / l) * v, dt, 13);
  }
  private celebrate(p: Player, dt: number): void {
    const s = this.scorer ?? this.teams[this.goalTeam][6]!;
    const corner = { x: this.dir(this.goalTeam) * (HL - 4), z: (s.z >= 0 ? 1 : -1) * (HW - 3) };
    if (p.team !== this.goalTeam || p.role === 'G') return this.go(p, p.x * 0.98, p.z * 0.98, 1.2, dt);
    const a = (p.idx / 7) * Math.PI * 2;
    const to = p === s ? corner : { x: s.x + Math.sin(a) * 1.3, z: s.z + Math.cos(a) * 1.3 };
    this.go(p, to.x, to.z, p === s ? 6.8 : 6.4, dt, 0.4);
    if (p.act === Act.none && (p === s ? this.t > 0.5 : dist(p, s) < 4)) {
      p.act = Act.cheer;
      p.t = 0;
    }
  }
  private actions(p: Player, dt: number): void {
    const before = p.t;
    p.t += dt;
    if (p.act === Act.kick || p.act === Act.head) {
      if (before < 0 && p.t >= 0) this.strike(p);
      if (p.t > 0.45) p.act = Act.none;
    } else if (p.act === Act.slide) {
      this.slides(p);
      if (p.t < SLIDE_S) {
        p.vx *= 1 - 1.7 * dt;
        p.vz *= 1 - 1.7 * dt;
      } else this.accel(p, 0, 0, dt, 14);
      if (p.t > SLIDE_UP) p.act = Act.none;
    } else if (p.act === Act.dive) {
      if (p.t > 0.5) this.accel(p, 0, 0, dt, 16);
      if (p.t > DIVE_S) {
        p.act = this.owner === p ? Act.hold : Act.none;
        p.t = 0;
      }
    } else if (p.act === Act.fall) {
      this.accel(p, 0, 0, dt, 9);
      if (p.t > FALL_S) p.act = Act.none;
    } else if (p.act === Act.throwIn) {
      if (p.t > 0.45 || (p.t < 0 && this.restart?.taker !== p)) p.act = Act.none;
    } else if (p.act === Act.hold && this.owner !== p) p.act = Act.none;
    else if (p.act === Act.cheer && this.phase !== 'goal' && this.phase !== 'end') p.act = Act.none;
  }

  step(dt: number): MatchEvent[] {
    this.t += dt;
    this.shotAge += dt;
    for (const s of this.seats) if (s) s.switchCd -= dt;
    const b = this.ball;
    if (this.phase === 'play') this.time(dt);
    if (this.phase === 'half' && this.t > 3.5) {
      this.half = 2;
      this.phase = 'play';
      this.t = 0;
      this.setRestart('kickoff', this.firstKick ? 0 : 1, 0, 0);
    }
    if ((this.brain -= dt) <= 0) {
      this.brain = 0.15;
      if (this.phase === 'play') this.plan();
    }
    for (const t of [0, 1] as const) {
      const s = this.seats[t];
      if (s && s.charge !== null) s.charge = this.mayKick(t) ? Math.min(1, s.charge + dt / 0.8) : null;
    }
    const r = this.restart;
    this.order.reverse(); // nobody always moves first
    for (const p of this.order) {
      p.cd = Math.max(0, p.cd - dt);
      this.actions(p, dt);
      const v = Math.hypot(p.vx, p.vz);
      p.stamina = clamp(p.stamina + (v > 6 ? -0.055 : v < 3 ? 0.06 : 0.025) * dt, 0, 1);
      if (this.phase === 'half' || this.phase === 'end') this.accel(p, 0, 0, dt, 4);
      else if (!this.busy(p)) {
        if (this.phase === 'goal') this.celebrate(p, dt);
        else if (this.restart && this.restart === r && r.taker === p) { /* below */ }
        else if (this.restart && p.role === 'G' && this.restart.kind === 'penalty' && this.restart.team !== p.team) this.go(p, -this.dir(p.team) * (HL - 0.15), 0, 4.5, dt, 0.08);
        else if (p.role === 'G') this.goalie(p, dt);
        else if (this.human(p) && !(this.restart && this.restart.kind === 'kickoff')) this.person(p, dt);
        else if (this.restart) {
          if (this.restart.kind === 'kickoff') this.accel(p, 0, 0, dt);
          else {
            const to = this.waiting(p, this.restart);
            this.go(p, to.x, to.z, dist(p, to) > 6 ? 6 : 4, dt, 0.4);
          }
        } else this.field(p, dt);
      }
      p.x = clamp(p.x + p.vx * dt, -HL - 3, HL + 3);
      p.z = clamp(p.z + p.vz * dt, -HW - 2.5, HW + 2.5);
      const speed = Math.hypot(p.vx, p.vz);
      p.ph += (speed * dt) / (1 + 0.42 * speed);
      if (!this.busy(p) && p !== this.restart?.taker && !(p.role === 'G' && this.owner === p)) {
        // slow steps look at the ball, runs look where they go
        const run = speed > 3.4 || (speed > 0.6 && (this.owner === p || this.phase === 'goal'));
        const want = run ? Math.atan2(p.vx, p.vz) : this.phase === 'goal' && p.act === Act.cheer ? p.face : this.owner === p ? p.face : Math.atan2(b.x - p.x, b.z - p.z);
        p.face += wrap(want - p.face) * Math.min(1, dt * (run ? 11 : 5));
      }
    }
    if (this.restart && this.restart === r && this.phase === 'play') this.stepRestart(r, dt);
    this.shove();
    this.referee(dt);

    if (this.owner) this.carry(this.owner, dt);
    else if (!this.restart || (this.restart.t < 0.8 && this.restart.kind !== 'kickoff')) {
      const n = Math.max(1, Math.ceil((Math.hypot(b.vx, b.vy, b.vz) * dt) / 0.12)); // small steps: no ball through post or hands
      for (let i = 0; i < n && !this.owner; i++) {
        const hit = flight(b, dt / n);
        if (hit > 1.5) this.emit({ type: 'bounce', speed: hit });
        this.frame();
        if (this.phase !== 'play' || this.restart) {
          this.netting();
          continue;
        }
        this.save(this.keeper(0));
        this.save(this.keeper(1));
        this.bounds();
      }
      if (this.phase === 'play' && !this.restart && !this.owner) this.pickup();
    }
    if (this.phase === 'play' && this.owner && !this.restart) {
      this.stats[this.owner.team].ball += dt;
      this.bounds();
    }
    const out = this.events;
    this.events = [];
    return out;
  }
  /** Nobody runs through anybody. */
  private shove(): void {
    const l = this.players;
    for (let i = 0; i < l.length; i++) {
      for (let j = i + 1; j < l.length; j++) {
        const [a, b] = [l[i]!, l[j]!];
        const [dx, dz] = [b.x - a.x, b.z - a.z];
        const d = Math.hypot(dx, dz);
        if (d >= 0.62 || d < 1e-4 || a.act === Act.fall || b.act === Act.fall || a.act === Act.slide || b.act === Act.slide) continue;
        const k = (0.62 - d) / 2 / d;
        a.x -= dx * k;
        a.z -= dz * k;
        b.x += dx * k;
        b.z += dz * k;
      }
    }
  }
  private referee(dt: number): void {
    const [q, b] = [this.ref, this.ball];
    const to = { x: clamp(b.x * 0.86, -HL + 6, HL - 6), z: clamp(b.z + (b.z > 0 ? -8 : 8), -HW + 3, HW - 3) };
    const d = dist(q, to);
    const s = d > 2 ? Math.min(6, d * 0.9) : 0;
    const k = Math.min(1, dt * 2.5);
    q.vx += ((d ? (to.x - q.x) / d : 0) * s - q.vx) * k;
    q.vz += ((d ? (to.z - q.z) / d : 0) * s - q.vz) * k;
    q.x += q.vx * dt;
    q.z += q.vz * dt;
    const v = Math.hypot(q.vx, q.vz);
    q.ph += (v * dt) / (1 + 0.42 * v);
    q.face += wrap((v > 3 ? Math.atan2(q.vx, q.vz) : Math.atan2(b.x - q.x, b.z - q.z)) - q.face) * Math.min(1, dt * 5);
  }
}
