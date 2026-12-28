/**
 * Game state machine: serve, rally, point, match. Pure and deterministic: all randomness comes from
 * the seeded rng and all input arrives through update(). Times are game seconds.
 */
import { COURT, inServiceBox, inSingles, other, sideOf, type Who } from './court.ts';
import { CPU, cpuServe, cpuShot, type Difficulty, type ShotPlan } from './cpu.ts';
import { DT, launch, predictPoint, step, type Ball, type V3 } from './physics.ts';
import { mulberry32, type Rng } from './rng.ts';
import { newScore, scorePoint, servingSide, type Score } from './scoring.ts';
import type { Side, Stroke } from '../../../../input/swing.ts';

export const WINDOW = 0.25; // s, hit window around the ball arrival
export const REACH = 1.7; // m, lateral racket reach of the player
export const BASE_Z = 11.4; // players' ready position (|z|)
const RUN = 5.5; // m/s auto-run
const ACCEL = 26; // m/s²: players start and stop like people, not like chess pieces
const SETTLE = 0.28; // s a player finishes the stroke before running back
/** Where the ball is met relative to the body: to the side (forehand / backhand) and in front of it. */
export const CONTACT_SIDE = { forehand: 0.82, backhand: 0.58 } as const;
export const CONTACT_FRONT = 0.42;
/** The racket meets the ball at most this much before / after the ideal moment. */
const EARLY = 0.1;
const LATE = 0.13;
const CPU_SWING = 0.17; // s before contact the cpu starts its forward swing
const STEER = 3.5; // m/s added by tilt steering
const TOSS_DELAY = 1.0; // s until the automatic toss
const TOSS: V3 = [0.42, 5.4, 0.2]; // from the left hand up to the contact point above the right shoulder
const SERVE_WINDOW: [number, number] = [0.3, 0.95]; // s after the toss
const POINT_PAUSE = 1.8;

export interface GameSwing {
  t: number; // game time of the peak
  speedKmh: number;
  side: Side;
  kind: Stroke;
  /** Seconds from the input to the contact: 0 for a sensor swing (t is its peak), > 0 for a tap that starts the swing. */
  lead?: number;
}

/** What a player's racket is doing, for the animation. */
export interface StrokeInfo {
  kind: 'forehand' | 'backhand' | 'serve';
  slice: boolean;
  /** Contact time (game seconds) and point; while preparing this is the expected contact. */
  t: number;
  p: V3;
  /** Start of the forward swing, or null while the racket is only taken back. */
  from: number | null;
}

export interface Input {
  steer: number; // -1..1
  swings: GameSwing[];
  serve: boolean; // toss now (button / space)
  /** The second person in a match for two; its side of the court is the mirrored one. */
  rival?: { steer: number; swings: GameSwing[]; serve: boolean };
}

export type Timing = 'früh' | 'perfekt' | 'spät';

export type GameEvent =
  | { type: 'hit'; who: Who; speedKmh: number; kind: Stroke; timing?: Timing; serve: boolean }
  | { type: 'whiff'; who: Who; timing: Timing | 'weit' }
  | { type: 'toss'; who: Who }
  | { type: 'bounce'; p: V3 }
  | { type: 'net' }
  | { type: 'fault'; double: boolean; reason?: string }
  | { type: 'point'; winner: Who; reason: string }
  | { type: 'game' | 'set' | 'match'; winner: Who };

export type Phase = 'serve' | 'rally' | 'point' | 'over';

interface Expect {
  who: Who;
  p: V3;
  t: number;
  side: Side;
}

export interface Pos {
  x: number;
  z: number;
}

/** Name of the person at this device in a match for two devices. */
export const YOU = 'Du';

export function pointMessage(names: Record<Who, string> | null, winner: Who, reason: string, over: boolean): string {
  const name = names?.[winner] ?? (winner === 'player' ? YOU : 'CPU');
  if (over) return name === YOU ? 'Match gewonnen!' : names ? `${name} gewinnt!` : 'Match verloren';
  return `${reason}: Punkt für ${name === YOU ? 'dich' : name}`;
}

export class Game {
  t = 0;
  phase: Phase = 'serve';
  score: Score;
  ball: Ball = { p: [0, 1, BASE_Z], v: [0, 0, 0], spin: 0 };
  player: Pos = { x: 0, z: BASE_Z };
  cpu: Pos = { x: 0, z: -BASE_Z };
  /** Last stroke of the player for the HUD. */
  lastShot: { speedKmh: number; kind: Stroke; timing: Timing } | null = null;
  message = '';
  difficulty: Difficulty;
  expect: Expect | null = null;
  readonly strokes: Record<Who, StrokeInfo | null> = { player: null, cpu: null };

  private rng: Rng;
  private phaseT = 0;
  private faults = 0;
  /** Time of the toss, -1 = the ball is still in the hand. */
  tossT = -1;
  private inServe = false;
  private lastHitter: Who | null = null;
  private bounces = 0;
  private hitT = 0;
  private readonly pending: Record<Who, { swing: GameSwing; offset: number; at: number } | null> = { player: null, cpu: null };
  /** Names of two people, null against the computer. */
  readonly names: Record<Who, string> | null;
  private readonly vel: Record<Who, { x: number; z: number }> = { player: { x: 0, z: 0 }, cpu: { x: 0, z: 0 } };
  private readonly busyUntil: Record<Who, number> = { player: 0, cpu: 0 };
  private cpuStart = 0;

  constructor(opts: { difficulty?: Difficulty; seed?: number; firstServer?: Who; gamesPerSet?: number; names?: Record<Who, string> } = {}) {
    this.names = opts.names ?? null;
    this.difficulty = opts.difficulty ?? 'mittel';
    this.rng = mulberry32(opts.seed ?? 52);
    this.score = newScore(opts.firstServer ?? 'player', { gamesPerSet: opts.gamesPerSet ?? 6, setsToWin: 1 });
    this.startServe();
  }

  get server(): Who {
    return servingSide(this.score);
  }

  /** Seconds since the toss, or -1 when the ball is still in hand. */
  get tossAge(): number {
    return this.tossT < 0 ? -1 : this.t - this.tossT;
  }

  update(dt: number, input: Input): GameEvent[] {
    const ev: GameEvent[] = [];
    for (let left = dt; left > 1e-9; left -= DT) {
      const h = Math.min(DT, left);
      this.t += h;
      this.tick(h, input, ev);
      input = { ...input, swings: [], serve: false, ...(input.rival && { rival: { ...input.rival, swings: [], serve: false } }) }; // consumed on the first sub-step
    }
    return ev;
  }

  /** What a person does on this side; null = the computer plays it. */
  private human(who: Who, input: Input): NonNullable<Input['rival']> | null {
    return who === 'player' ? input : this.names ? (input.rival ?? { steer: 0, swings: [], serve: false }) : null;
  }

  private tick(h: number, input: Input, ev: GameEvent[]): void {
    switch (this.phase) {
      case 'serve':
        this.serveTick(h, input, ev);
        break;
      case 'rally':
        this.rallyTick(h, input, ev);
        break;
      case 'point':
        this.flyBall(h, ev, false);
        // a tap skips the rest of the pause
        if (this.t - this.phaseT > ([...input.swings, ...(input.rival?.swings ?? [])].some((sw) => sw.lead) ? 0.7 : POINT_PAUSE)) this.startServe();
        break;
      case 'over':
        this.flyBall(h, ev, false);
        break;
    }
  }

  // ---- serve -------------------------------------------------------------

  private startServe(): void {
    this.phase = 'serve';
    this.phaseT = this.t;
    this.tossT = -1;
    this.expect = null;
    this.pending.player = this.pending.cpu = null;
    const deuce = this.score.deuceCourt();
    const s = this.server;
    // player: right = +x; cpu (facing +z): right = -x
    this.player = s === 'player' ? { x: deuce ? 0.8 : -0.8, z: COURT.halfLength + 0.4 } : { x: deuce ? 2.4 : -2.4, z: BASE_Z };
    this.vel.player = { x: 0, z: 0 };
    this.vel.cpu = { x: 0, z: 0 };
    this.strokes.player = this.strokes.cpu = null;
    this.cpu = s === 'cpu' ? { x: deuce ? -0.8 : 0.8, z: -COURT.halfLength - 0.4 } : { x: deuce ? -2.4 : 2.4, z: -BASE_Z };
    this.holdBall();
  }

  private holdBall(): void {
    // in the left hand, in front of the body (the cpu faces +z: mirrored)
    const p = this.server === 'player' ? this.player : this.cpu;
    const f = this.server === 'player' ? 1 : -1;
    this.ball = { p: [p.x - 0.03 * f, 1.0, p.z - 0.4 * f], v: [0, 0, 0], spin: 0 };
  }

  private serveTick(h: number, input: Input, ev: GameEvent[]): void {
    const s = this.server;
    const me = this.human(s, input);
    if (this.tossT < 0) {
      const tap = me?.swings.some((sw) => sw.lead); // a tap before the toss throws the ball
      if (this.t - this.phaseT >= TOSS_DELAY || (me && (me.serve || tap))) {
        this.tossT = this.t;
        const f = s === 'player' ? 1 : -1;
        this.ball.v = [TOSS[0] * f, TOSS[1], TOSS[2] * f];
        this.strokes[s] = { kind: 'serve', slice: false, t: this.t + 0.6, p: this.tossPoint(0.6), from: me ? null : this.t + 0.6 - CPU_SWING };
        ev.push({ type: 'toss', who: s });
      }
      return;
    }
    this.ball.p = [this.ball.p[0] + this.ball.v[0] * h, this.ball.p[1] + this.ball.v[1] * h, this.ball.p[2] + this.ball.v[2] * h];
    this.ball.v = [this.ball.v[0], this.ball.v[1] - 9.81 * h, this.ball.v[2]];
    const age = this.t - this.tossT;
    if (me) {
      for (const sw of me.swings) {
        if (this.pending[s]) continue;
        const a = sw.t + (sw.lead ?? 0) - this.tossT;
        if (a >= SERVE_WINDOW[0] && a <= SERVE_WINDOW[1]) {
          const at = Math.max(this.t, this.tossT + a);
          this.pending[s] = { swing: sw, offset: a, at };
          this.strokes[s] = { kind: 'serve', slice: sw.kind === 'slice', t: at, p: this.tossPoint(at - this.t), from: this.t };
          continue;
        }
        ev.push({ type: 'whiff', who: s, timing: a < SERVE_WINDOW[0] ? 'früh' : 'spät' });
      }
      const hit = this.pending[s];
      if (hit && this.t >= hit.at) {
        this.humanServe(s, hit.swing, hit.offset, ev);
        return;
      }
    } else if (age >= 0.6) {
      const plan = cpuServe(this.rng, CPU[this.difficulty], this.score.deuceCourt());
      this.strike('cpu', plan, true, ev, { speedKmh: Math.round(plan.speed * 3.6), kind: 'forehand' });
      return;
    }
    if (this.ball.p[1] < 0.5 && this.ball.v[1] < 0) {
      // nobody hit the toss: catch it and toss again
      this.phaseT = this.t;
      this.tossT = -1;
      this.holdBall();
    }
  }

  /** Position of the tossed ball s seconds from now. */
  private tossPoint(s: number): V3 {
    const { p, v } = this.ball;
    return [p[0] + v[0] * s, p[1] + v[1] * s - 0.5 * 9.81 * s * s, p[2] + v[2] * s];
  }

  private humanServe(who: Who, sw: GameSwing, age: number, ev: GameEvent[]): void {
    const deuce = this.score.deuceCourt();
    const ideal = 0.6;
    const u = Math.max(-1, Math.min(1, (age - ideal) / 0.35)); // -1 early .. +1 late
    const timing: Timing = Math.abs(u) < 0.35 ? 'perfekt' : u < 0 ? 'früh' : 'spät';
    const sx = deuce ? -1 : 1;
    let x = sx * (2.0 + u * 1.2);
    let z = -4.8 - Math.max(0, sw.speedKmh - 120) / 60;
    if (u < -0.75) z = -COURT.serviceLine - 0.8; // too early: long
    if (u > 0.75) x = sx * (COURT.singlesHalfWidth + 0.5); // too late: wide
    if (sw.kind === 'slice') x += sx * 0.6;
    const speed = Math.max(14, Math.min(48, (sw.speedKmh / 3.6) * 0.95));
    this.lastShot = { speedKmh: sw.speedKmh, kind: sw.kind, timing };
    const f = who === 'player' ? 1 : -1;
    this.strike(who, { target: [x * f, z * f], speed, spin: sw.kind === 'slice' ? -60 : 60 }, true, ev, { speedKmh: sw.speedKmh, kind: sw.kind, timing });
  }

  // ---- rally -------------------------------------------------------------

  private strike(who: Who, plan: ShotPlan, serve: boolean, ev: GameEvent[], info: { speedKmh: number; kind: Stroke; timing?: Timing }): void {
    const from: V3 = [this.ball.p[0], Math.max(0.3, this.ball.p[1]), this.ball.p[2]];
    this.ball = launch(from, plan.target, plan.speed, plan.spin);
    this.lastHitter = who;
    this.bounces = 0;
    this.inServe = serve;
    this.hitT = this.t;
    this.pending.player = this.pending.cpu = null;
    this.phase = 'rally';
    this.cpuStart = this.t + CPU[this.difficulty].reaction;
    const ex: { type: 'hit'; who: Who; speedKmh: number; kind: Stroke; timing?: Timing; serve: boolean } = { type: 'hit', who, speedKmh: info.speedKmh, kind: info.kind, serve };
    if (info.timing) ex.timing = info.timing;
    ev.push(ex);
    this.expect = this.predictHit(other(who));
    this.busyUntil[who] = this.t + SETTLE;
    const s = this.strokes[who];
    if (s) { // the follow-through starts exactly here
      s.t = this.t;
      s.p = from;
    }
    const ex2 = this.expect;
    if (ex2) this.strokes[ex2.who] = { kind: ex2.side, slice: false, t: ex2.t, p: ex2.p, from: null };
  }

  /** Where and when the receiver meets the ball: after its bounce, when it drops to hip height or passes the baseline. */
  private predictHit(who: Who): Expect | null {
    const sign = who === 'player' ? 1 : -1;
    const hit = predictPoint(
      this.ball,
      (c, bounced) =>
        bounced >= 1 && sideOf(c.p[2]) === who && ((c.v[1] < 0 && c.p[1] < 1.0) || sign * c.p[2] > COURT.halfLength + 1.2),
      5,
    );
    if (!hit) return null;
    const right = sign * (hit.p[0] - (who === 'player' ? this.player : this.cpu).x); // ball to the right of the body
    return { who, p: hit.p, t: this.t + hit.t, side: right >= -0.4 ? 'forehand' : 'backhand' };
  }

  private rallyTick(h: number, input: Input, ev: GameEvent[]): void {
    const ex = this.expect;
    for (const who of ['player', 'cpu'] as const) {
      const me = this.human(who, input);
      if (!me) {
        this.moveCpu(h);
        continue;
      }
      this.movePlayer(who, h, me.steer);
      this.takeSwings(who, me.swings, ev);
    }
    if (ex?.who === 'cpu' && !this.names) {
      const s = this.strokes.cpu;
      if (s && s.from === null && this.t >= ex.t - CPU_SWING && Math.abs(this.cpu.x - ex.p[0]) < 2.2) s.from = this.t;
    }
    const pending = ex && this.pending[ex.who];
    if (ex && (pending ? this.t >= pending.at : this.t >= ex.t)) {
      if (pending) {
        if (Math.abs(this.ball.p[0] - this.at(ex.who).x) <= REACH) {
          this.humanHit(ex.who, pending.swing, pending.offset, ev);
          return;
        }
        this.pending[ex.who] = null;
        this.expect = null;
        ev.push({ type: 'whiff', who: ex.who, timing: 'weit' });
        this.flyBall(h, ev, true);
        return;
      }
      if (ex.who === 'cpu' && !this.names && Math.abs(this.cpu.x - ex.p[0]) <= CPU[this.difficulty].reach + 0.4) {
        this.strike('cpu', cpuShot(this.rng, CPU[this.difficulty], this.player.x), false, ev, { speedKmh: 0, kind: ex.side });
        const hit = ev[ev.length - 1];
        if (hit?.type === 'hit') hit.speedKmh = Math.round(Math.hypot(this.ball.v[0], this.ball.v[1], this.ball.v[2]) * 3.6);
        return;
      }
      if (this.t > ex.t + WINDOW) { // missed: the ball runs on
        this.expect = null;
        const s = this.strokes[ex.who];
        if (s && s.from === null) this.strokes[ex.who] = null;
      }
    }
    this.flyBall(h, ev, true);
  }

  private at(who: Who): Pos {
    return who === 'player' ? this.player : this.cpu;
  }

  /** Matches the swings of a person with the ball that is on its way. */
  private takeSwings(who: Who, swings: GameSwing[], ev: GameEvent[]): void {
    const ex = this.expect;
    for (const sw of swings) {
      if (this.pending[who]) continue;
      const lead = sw.lead ?? 0;
      const offset = ex?.who === who ? sw.t + lead - ex.t : -Infinity;
      if (!ex || Math.abs(offset) > WINDOW) {
        // no ball there: the racket still swings, through the air
        this.airSwing(who, sw);
        if (ex?.who === who) ev.push({ type: 'whiff', who, timing: offset < 0 ? 'früh' : 'spät' });
        continue;
      }
      const at = this.contactTime(Math.max(this.t, Math.min(ex.t + LATE, Math.max(ex.t - EARLY, sw.t + lead))), ex);
      this.pending[who] = { swing: sw, offset, at };
      const p = this.ballIn(at - this.t);
      this.strokes[who] = { kind: ex.side, slice: sw.kind === 'slice', t: at, p, from: this.t };
    }
  }

  /** Ball position s seconds from now. */
  private ballIn(s: number): V3 {
    const c: Ball = { p: [...this.ball.p], v: [...this.ball.v], spin: this.ball.spin };
    for (let left = s; left > 1e-9; left -= DT) step(c, Math.min(DT, left));
    return c.p;
  }

  /** Moves the wished contact time towards the ideal one until arm and racket can reach the ball. */
  private contactTime(at: number, ex: Expect): number {
    const spot = this.spotFor(ex);
    const f = ex.who === 'player' ? 1 : -1;
    const me = this.at(ex.who);
    for (let k = 0; k < 40; k++) {
      const p = this.ballIn(at - this.t);
      const run = RUN * (at - this.t); // where the player will stand by then
      const d = Math.hypot(spot.x - me.x, spot.z - me.z);
      const part = d > run ? run / d : 1;
      const x = me.x + (spot.x - me.x) * part + f * (ex.side === 'forehand' ? 0.17 : 0.1);
      const z = me.z + (spot.z - me.z) * part;
      if (Math.hypot(p[0] - x, p[1] - 1.42, p[2] - z) < 1.04) break;
      const next = at + Math.sign(ex.t - at) * Math.min(1 / 120, Math.abs(ex.t - at));
      if (next < this.t || next === at) break;
      at = next;
    }
    return at;
  }

  /** Where the player stands to hit this ball. */
  private spotFor(ex: Expect): Pos {
    const f = ex.who === 'player' ? 1 : -1;
    return {
      x: ex.p[0] - f * (ex.side === 'forehand' ? CONTACT_SIDE.forehand : -CONTACT_SIDE.backhand),
      z: f * Math.max(4, Math.min(COURT.halfLength + 2.5, f * ex.p[2] + CONTACT_FRONT)),
    };
  }

  private airSwing(who: Who, sw: GameSwing): void {
    const f = who === 'player' ? 1 : -1;
    const me = this.at(who);
    const s = this.strokes[who];
    if (s && s.from !== null && this.t < s.t + 0.25) return; // still swinging
    const side = this.expect?.who === who ? this.expect.side : sw.side;
    this.strokes[who] = {
      kind: side, slice: sw.kind === 'slice', t: this.t + 0.12, from: this.t,
      p: [me.x + f * (side === 'forehand' ? CONTACT_SIDE.forehand : -CONTACT_SIDE.backhand), 1, me.z - f * CONTACT_FRONT],
    };
  }

  /** Written for the near side; the far one plays the same shot turned by 180°. */
  private humanHit(who: Who, sw: GameSwing, offset: number, ev: GameEvent[]): void {
    const u = Math.max(-1, Math.min(1, offset / WINDOW)); // -1 early .. +1 late
    const timing: Timing = Math.abs(u) < 0.3 ? 'perfekt' : u < 0 ? 'früh' : 'spät';
    const dir = sw.side === 'forehand' ? 1 : -1; // early forehand pulls cross (left)
    let x = dir * u * 3.6 + (this.rng() - 0.5) * 0.4;
    const power = Math.max(0, Math.min(1, (sw.speedKmh - 60) / 100));
    let z = -(7.6 + 3.0 * power);
    let spin = 150 + 150 * power;
    let speed = (sw.speedKmh / 3.6) * 0.8;
    if (sw.kind === 'slice') {
      spin = -130;
      speed *= 0.8;
      z = -9.0;
    }
    if (Math.abs(u) > 0.8) x = Math.sign(x || dir) * (COURT.singlesHalfWidth + 0.6); // edge of the window: out wide
    if (sw.speedKmh > 150 && sw.kind !== 'slice') z = -COURT.halfLength - 0.6; // overhit: long
    speed = Math.max(10, Math.min(38, speed));
    this.lastShot = { speedKmh: sw.speedKmh, kind: sw.kind, timing };
    const f = who === 'player' ? 1 : -1;
    this.strike(who, { target: [x * f, z * f], speed, spin }, false, ev, { speedKmh: sw.speedKmh, kind: sw.kind, timing });
  }

  /** Runs towards (tx, tz) with limited speed and acceleration. */
  private runTo(who: Who, pos: Pos, tx: number, tz: number, speed: number, h: number, extra = 0): Pos {
    const v = this.vel[who];
    const dx = tx - pos.x;
    const dz = tz - pos.z;
    const d = Math.hypot(dx, dz);
    const want = this.t < this.busyUntil[who] ? 0 : Math.min(speed, Math.sqrt(2 * ACCEL * 0.6 * d)); // brakes in time
    const k = d > 1e-4 ? want / d : 0;
    const ax = dx * k + extra - v.x;
    const az = dz * k - v.z;
    const a = Math.hypot(ax, az);
    const s = a > ACCEL * h ? (ACCEL * h) / a : 1;
    v.x += ax * s;
    v.z += az * s;
    return { x: pos.x + v.x * h, z: pos.z + v.z * h };
  }

  private movePlayer(who: Who, h: number, steer: number): void {
    const f = who === 'player' ? 1 : -1;
    const ex = this.expect?.who === who ? this.expect : null;
    const spot = ex ? this.spotFor(ex) : { x: 0, z: BASE_Z * f };
    const tx = spot.x;
    let tz = spot.z;
    if (ex && this.t > ex.t) tz = f * Math.max(f * tz, f * this.ball.p[2] + 0.2); // late: give ground, keep the ball in reach
    const p = this.runTo(who, this.at(who), tx, tz, RUN, h, steer * STEER * f);
    this[who] = { x: Math.max(-7, Math.min(7, p.x)), z: p.z };
  }

  private moveCpu(h: number): void {
    const p = CPU[this.difficulty];
    if (this.t < this.cpuStart) return;
    const ex = this.expect?.who === 'cpu' ? this.expect : null;
    const tx = ex ? ex.p[0] + (ex.side === 'forehand' ? CONTACT_SIDE.forehand : -CONTACT_SIDE.backhand) : 0;
    const tz = ex ? Math.min(-6, Math.max(-COURT.halfLength - 2.5, ex.p[2] - CONTACT_FRONT)) : -BASE_Z;
    this.cpu = this.runTo('cpu', this.cpu, tx, tz, p.speed, h);
  }

  /** Moves the ball; with judge=true applies the rules on bounces. */
  private flyBall(h: number, ev: GameEvent[], judge: boolean): void {
    for (const e of step(this.ball, h)) {
      if (e.type === 'net') {
        ev.push({ type: 'net' });
        continue;
      }
      ev.push({ type: 'bounce', p: e.p });
      if (!judge || !this.lastHitter) continue;
      this.bounces++;
      const hitter = this.lastHitter;
      const side = sideOf(e.p[2]);
      if (this.bounces === 1) {
        if (this.inServe) {
          if (side === hitter || !inServiceBox(e.p[0], e.p[2], other(hitter), this.score.deuceCourt())) {
            this.fault(ev, side === hitter ? 'Netz' : 'Fehler');
            return;
          }
          this.faults = 0;
          this.inServe = false;
        } else if (side === hitter) {
          this.endPoint(other(hitter), 'Netz', ev);
          return;
        } else if (!inSingles(e.p[0], e.p[2])) {
          this.endPoint(other(hitter), 'Aus', ev);
          return;
        }
      } else {
        this.endPoint(hitter, hitter === 'player' || this.names ? 'Gewinnschlag' : 'Verpasst', ev);
        return;
      }
    }
    if (judge && this.lastHitter && (Math.abs(this.ball.p[2]) > 22 || Math.abs(this.ball.p[0]) > 14 || this.t - this.hitT > 6)) {
      this.endPoint(this.bounces === 0 ? other(this.lastHitter) : this.lastHitter, this.bounces === 0 ? 'Aus' : 'Punkt', ev);
    }
  }

  private fault(ev: GameEvent[], reason: string): void {
    this.faults++;
    const double = this.faults >= 2;
    ev.push({ type: 'fault', double, reason });
    if (double) {
      this.faults = 0;
      this.endPoint(other(this.server), 'Doppelfehler', ev);
      return;
    }
    this.message = reason === 'Netz' ? 'Netz – zweiter Aufschlag' : 'Fehler – zweiter Aufschlag';
    this.lastHitter = null;
    this.phase = 'point';
    this.phaseT = this.t - POINT_PAUSE + 1.0; // short pause, same point
  }

  private endPoint(winner: Who, reason: string, ev: GameEvent[]): void {
    this.faults = 0;
    this.lastHitter = null;
    this.expect = null;
    this.pending.player = this.pending.cpu = null;
    const r = scorePoint(this.score, winner);
    this.score = r.score;
    ev.push({ type: 'point', winner, reason });
    if (r.event !== 'point') ev.push({ type: r.event, winner });
    this.phase = r.event === 'match' ? 'over' : 'point';
    this.message = pointMessage(this.names, winner, reason, r.event === 'match');
    this.phaseT = this.t;
  }
}

/** Perfect-timing swings for the attract mode ("?demo=1") and tests. */
export class Autopilot {
  private readonly who: Who;
  private served = -1;
  private answered: Expect | null = null;
  private readonly rng: Rng;

  constructor(seed = 7, who: Who = 'player') {
    this.who = who;
    this.rng = mulberry32(seed);
  }

  /** Swings to feed into the next update(dt) call. */
  swings(g: Game, dt: number): GameSwing[] {
    const speedKmh = Math.round(95 + this.rng() * 40);
    if (g.phase === 'serve' && g.server === this.who && g.tossAge >= 0.42 - dt && this.served !== g.tossAge - g.t) {
      this.served = g.tossAge - g.t;
      return [{ t: g.t - g.tossAge + 0.6, speedKmh, side: 'forehand', kind: 'forehand' }];
    }
    const ex = g.expect;
    if (g.phase === 'rally' && ex?.who === this.who && ex !== this.answered && g.t + dt >= ex.t - 0.16) {
      this.answered = ex;
      const side = ex.side;
      return [{ t: ex.t + (this.rng() - 0.5) * 0.44, speedKmh, side, kind: this.rng() < 0.15 ? 'slice' : side }];
    }
    return [];
  }
}
