/** What two devices tell each other in a shared race. Each one computes its own racer (no delay in the steering), the host the computer racers too. */
import type { Race, Rider } from './race.ts';

export const LOCAL = 100; // the player at this device; on the wire: "me, the sender"
export const RIVAL = 101; // the player at the other device
export const BOT = 200;
const MAX_RIDERS = 12;

/** Last known movement of a racer that another device computes. */
export interface Remote {
  s: number;
  d: number;
  psi: number;
  v: number;
  /** Height above the snow and vertical speed. */
  h: number;
  vy: number;
  lean: number;
  steer: number;
  tuck: number;
  brake: number;
  air: boolean;
  /** Time at the finish, 0 = still racing. */
  time: number;
  /** Seconds since this was true. */
  age: number;
}

const r2 = (v: number): number => Math.round(v * 100) / 100;

/** All racers this device computes. Not a control message ({"type":…}), so the relay may drop old ones; stays below its 1 KB. */
export function pack(race: Race, n: number): string {
  const tr = race.world.track;
  const rows = race.riders.filter((r) => !r.remote).map((r) => {
    const k = r.state;
    return [r.id, k.s, k.d, k.psi, k.v, k.y - tr.sampleAt(k.s).y, k.vy, k.lean, r.input.steer, r.input.tuck, r.input.brake ?? 0, k.air ? 1 : 0, r.place ? k.t : 0].map(r2);
  });
  return JSON.stringify({ n, r: rows });
}

const LIMITS = [1e4, 1e4, 60, 7, 80, 60, 80, 2, 1, 1, 1, 1, 1e4]; // of the fields in a row; anything beyond is not from this game

export function unpack(text: string): { n: number; riders: Map<number, Remote> } | null {
  let o: { n?: unknown; r?: unknown };
  try {
    o = JSON.parse(text) as typeof o;
  } catch {
    return null;
  }
  if (typeof o !== 'object' || o === null || typeof o.n !== 'number' || !Array.isArray(o.r) || o.r.length > MAX_RIDERS) return null;
  const riders = new Map<number, Remote>();
  for (const row of o.r as unknown[]) {
    if (!Array.isArray(row) || row.length !== LIMITS.length || !row.every((v, i) => typeof v === 'number' && Math.abs(v) <= LIMITS[i]!)) return null;
    const [id, s, d, psi, v, h, vy, lean, steer, tuck, brake, air, time] = row as number[];
    riders.set(id === LOCAL ? RIVAL : id!, { s: Math.max(0, s!), d: d!, psi: psi!, v: Math.max(0, v!), h: h!, vy: vy!, lean: lean!, steer: steer!, tuck: Math.max(0, tuck!), brake: Math.max(0, brake!), air: air === 1, time: Math.max(0, time!), age: 0 });
  }
  return { n: o.n, riders };
}

/** A racer that waits at the start until the other device reports. */
export function waiting(r: Rider): Remote {
  return { s: r.state.s, d: r.state.d, psi: 0, v: 0, h: 0, vy: 0, lean: 0, steer: 0, tuck: 0, brake: 0, air: false, time: 0, age: 0 };
}

/** Racers in a list (start, result) as the other device sees them. */
export const swap = (id: number): number => (id === LOCAL ? RIVAL : id === RIVAL ? LOCAL : id);
