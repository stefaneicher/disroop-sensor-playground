/** The race itself, without graphics: many skiers on one course, contact, slipstream and a pack that stays together. */
import { autopilot, startSkier, stepSkier, type SkiInput, type SkierState, type World } from '../../ski/src/physics.ts';
import type { Track } from '../../ski/src/track.ts';
import type { Remote } from './wire.ts';

export interface Rider {
  id: number;
  name: string;
  bot: boolean;
  state: SkierState;
  input: SkiInput;
  /** Place at the finish, 0 = still racing. */
  place: number;
  /** Bots: preferred lane (-1..1 of the piste) and how clean they ski. */
  lane: number;
  skill: number;
  /** Computed by another device; this one only follows its reports. */
  remote?: Remote;
}

export type RaceEvent = { rider: Rider; type: 'crash' | 'net' | 'land' | 'finish' | 'bump' | 'back' };

/** The camera shows this much of the course: nobody falls further behind the leader. */
export const PACK = 48;
const WIDTH = 0.8; // of a skier with elbows
const LENGTH = 1.8;
const REACH = 15; // of the slipstream
/** Without a report for this long the computer drives on. */
export const SILENT = 1.5;
const NO_INPUT: SkiInput = { steer: 0, tuck: 0, jump: false };

export class Race {
  readonly world: World;
  readonly riders: Rider[] = [];
  t = 0;
  private finished = 0;
  private bumped = new Map<number, number>();

  constructor(track: Track) {
    this.world = { track, gates: [] };
  }

  add(id: number, name: string, bot = false): Rider {
    const r: Rider = { id, name, bot, state: startSkier(this.world.track), input: { ...NO_INPUT }, place: 0, lane: 0, skill: 0.9 + ((id * 37) % 10) / 100 };
    this.riders.push(r);
    return r;
  }

  remove(id: number): void {
    const i = this.riders.findIndex((r) => r.id === id);
    if (i >= 0) this.riders.splice(i, 1);
  }

  /** Everybody to the start: rows of ten, two metres apart. */
  line(): void {
    this.t = this.finished = 0;
    this.riders.forEach((r, i) => {
      const row = Math.floor(i / 10);
      const inRow = Math.min(10, this.riders.length - row * 10);
      r.state = startSkier(this.world.track);
      r.state.s = 6 - row * 2.6;
      r.state.d = ((i % 10) - (inRow - 1) / 2) * 2.1;
      r.state.y = this.world.track.sampleAt(r.state.s).y;
      r.lane = Math.max(-0.7, Math.min(0.7, (r.state.d / 13) * 1.2));
      r.place = 0;
      r.input = { ...NO_INPUT };
    });
  }

  /** Leader first; those in the finish keep their place. */
  order(): Rider[] {
    return [...this.riders].sort((a, b) => (a.place || 99) - (b.place || 99) || b.state.s - a.state.s);
  }

  done(humansOnly = false): boolean {
    return this.riders.every((r) => r.place > 0 || (humansOnly && r.bot));
  }

  /** Places by finish time: reports from another device arrive late. */
  rank(): void {
    const home = this.riders.filter((r) => r.place).sort((a, b) => a.state.t - b.state.t);
    home.forEach((r, i) => (r.place = i + 1));
  }

  step(dt: number): RaceEvent[] {
    const out: RaceEvent[] = [];
    const tr = this.world.track;
    this.t += dt;
    const racing = this.riders.filter((r) => !r.place);
    const lead = Math.max(0, ...racing.map((r) => r.state.s));
    for (const r of this.riders) {
      const k = r.state;
      if (r.remote && (r.remote.age += dt) < SILENT) {
        this.follow(r, r.remote, dt);
        if (r.remote.time && !r.place) {
          k.t = r.remote.time;
          r.place = ++this.finished;
          this.rank();
          out.push({ rider: r, type: 'finish' });
        }
        continue;
      }
      if (r.place) {
        this.rollout(k, dt);
        continue;
      }
      if (r.bot || r.remote) r.input = this.drive(r);
      else r.input.help = 1; // same bend help as in Ski
      // slipstream behind another skier, and a tailwind for those behind the leader
      let pull = Math.min(1, Math.max(0, lead - k.s - 8) / 40) * 1.6;
      for (const o of racing) {
        const gap = o.state.s - k.s;
        if (o !== r && gap > LENGTH && gap < REACH && Math.abs(o.state.d - k.d) < 1.3) {
          pull += 0.7;
          break;
        }
      }
      if (this.t < 3 && k.v < 9) k.v += 3 * dt; // poling out of the start
      if (!k.air && k.v > 5) k.v += pull * dt;
      for (const e of stepSkier(this.world, k, r.input, dt)) {
        if (e.type === 'finish') {
          r.place = ++this.finished;
          out.push({ rider: r, type: 'finish' });
        } else if (e.type === 'crash' || e.type === 'net' || e.type === 'land') out.push({ rider: r, type: e.type });
      }
      r.input.jump = false;
      if (!r.place && lead < tr.finish - 30 && lead - k.s > PACK) {
        this.fetch(r, lead);
        out.push({ rider: r, type: 'back' });
      }
    }
    this.contact(racing, dt, out);
    return out;
  }

  /** Where the other device's racer is by now: its last report carried on, without visible corrections. */
  private follow(r: Rider, m: Remote, dt: number): void {
    const k = r.state;
    const age = Math.min(m.age, 0.5);
    const s = Math.min(this.world.track.length - 12, m.s + m.v * Math.cos(m.psi) * age);
    const d = m.d + m.v * Math.sin(m.psi) * Math.min(age, 0.2);
    const far = Math.abs(s - k.s) > 8;
    const x = far ? 1 : 1 - Math.exp(-dt * 10);
    k.s += far ? 0 : m.v * Math.cos(m.psi) * dt;
    k.s += (s - k.s) * x;
    k.d += (d - k.d) * x;
    k.psi += (m.psi - k.psi) * x;
    k.lean += (m.lean - k.lean) * x;
    k.v = m.v;
    k.vy = m.vy;
    k.air = m.air;
    k.y = this.world.track.sampleAt(k.s).y + m.h;
    r.input = { steer: m.steer, tuck: m.tuck, brake: m.brake, jump: false };
  }

  /** Too far behind: back to the end of the pack, a little slower than the others. */
  private fetch(r: Rider, lead: number): void {
    const k = r.state;
    k.s = lead - PACK * 0.7;
    k.d *= 0.4;
    k.psi = 0;
    k.air = false;
    k.y = this.world.track.sampleAt(k.s).y;
    k.v = Math.max(10, Math.max(...this.riders.filter((o) => !o.place).map((o) => o.state.v)) * 0.9);
    k.vy = -k.v * this.world.track.sampleAt(k.s).grad;
  }

  /** Bodies push each other aside; the one behind loses a little speed. */
  private contact(rs: Rider[], dt: number, out: RaceEvent[]): void {
    for (let i = 0; i < rs.length; i++) {
      for (let j = i + 1; j < rs.length; j++) {
        const [a, b] = [rs[i]!.state, rs[j]!.state];
        const ds = b.s - a.s;
        const dd = b.d - a.d;
        if (Math.abs(ds) > LENGTH || Math.abs(dd) > WIDTH || Math.abs(a.y - b.y) > 1.6) continue;
        const side = dd === 0 ? (i % 2 ? 1 : -1) : Math.sign(dd);
        const push = ((WIDTH - Math.abs(dd)) / 2) * Math.min(1, dt * 14);
        // each device moves only its own racers, the other one does the same with its half
        const [ownA, ownB] = [Number(!this.reported(rs[i]!)), Number(!this.reported(rs[j]!))];
        a.d -= side * push * ownA;
        b.d += side * push * ownB;
        a.psi -= side * 0.5 * dt * ownA;
        b.psi += side * 0.5 * dt * ownB;
        const behind = ds > 0 ? a : b;
        const front = ds > 0 ? b : a;
        if (Math.abs(ds) > 0.7 && behind.v > front.v) {
          const m = (behind.v + front.v) / 2;
          const x = Math.min(1, dt * 8);
          behind.v += (m - 0.3 - behind.v) * x * (ds > 0 ? ownA : ownB);
          front.v += (m - front.v) * x * (ds > 0 ? ownB : ownA);
        }
        for (const r of [rs[i]!, rs[j]!]) {
          if (this.t - (this.bumped.get(r.id) ?? -9) < 0.6) continue;
          this.bumped.set(r.id, this.t);
          out.push({ rider: r, type: 'bump' });
        }
      }
    }
  }

  private reported(r: Rider): boolean {
    return !!r.remote && r.remote.age < SILENT;
  }

  private drive(r: Rider): SkiInput {
    const k = r.state;
    const tr = this.world.track;
    let lane = r.lane * (tr.sampleAt(k.s).width / 2 - 2);
    // overtakes on the free side
    for (const o of this.riders) {
      const gap = o.state.s - k.s;
      if (o !== r && !o.place && gap > 0 && gap < 7 && Math.abs(o.state.d - k.d) < 1.1 && k.v > o.state.v + 0.3) lane += k.d >= o.state.d ? 2.2 : -2.2;
    }
    const go = autopilot(this.world, { ...k, d: k.d - lane }, r.skill);
    const wave = 0.06 * Math.sin(this.t * 1.3 + r.id * 2.1);
    return { steer: Math.max(-1, Math.min(1, go.steer + wave)), tuck: go.tuck * (0.55 + 4 * (r.skill - 0.9)), jump: false };
  }

  private rollout(k: SkierState, dt: number): void {
    const tr = this.world.track;
    const stop = tr.length - 12;
    k.v = Math.max(0, k.v - Math.max(5, (k.v * k.v) / (2 * Math.max(3, stop - k.s))) * dt);
    k.s = Math.min(stop, k.s + k.v * dt);
    k.y = tr.sampleAt(k.s).y;
    k.psi *= 1 - Math.min(1, dt * 3);
    k.lean *= 1 - Math.min(1, dt * 3);
    k.air = false;
  }
}
