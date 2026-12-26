/** Season: four clubs, everybody plays everybody twice (six match days), then the first two play the cup final. */
import { mulberry32 as rng } from '../../../tennis/src/core/rng.ts';
import { CLUBS, club } from './teams.ts';

export const HOME = 'bergsee';
/** Match days as pairs [home, away]. */
export const DAYS: [string, string][][] = (() => {
  const [a, b, c, d] = CLUBS.map((x) => x.id) as [string, string, string, string];
  const first: [string, string][][] = [[[a, b], [c, d]], [[c, a], [d, b]], [[a, d], [b, c]]];
  return [...first, ...first.map((day) => day.map(([x, y]): [string, string] => [y, x]))];
})();

export interface Row { id: string; played: number; won: number; drawn: number; lost: number; goals: number; against: number; points: number }
export interface Season {
  seed: number;
  /** Results per match day, same order as DAYS; the last entry can be the final. */
  results: [number, number][][];
  final: [number, number] | null;
}

export const newSeason = (seed: number): Season => ({ seed, results: [], final: null });

/** Result of a match that nobody watches. */
export function simulated(home: string, away: string, seed: number): [number, number] {
  const r = rng(seed);
  const goals = (own: number, other: number): number => {
    let n = 0;
    for (let i = 0; i < 12; i++) if (r() < 0.17 * (own / other) ** 3) n++;
    return n;
  };
  const [h, a] = [club(home).skill, club(away).skill];
  return [goals(h * 1.03, a), goals(a, h)];
}

export function table(s: Season): Row[] {
  const rows = new Map(CLUBS.map((c): [string, Row] => [c.id, { id: c.id, played: 0, won: 0, drawn: 0, lost: 0, goals: 0, against: 0, points: 0 }]));
  s.results.forEach((day, i) => day.forEach(([x, y], k) => {
    const [h, a] = DAYS[i]![k]!;
    for (const [id, own, other] of [[h, x, y], [a, y, x]] as const) {
      const r = rows.get(id)!;
      r.played++;
      r.goals += own;
      r.against += other;
      if (own > other) r.won++;
      else if (own === other) r.drawn++;
      else r.lost++;
      r.points = r.won * 3 + r.drawn;
    }
  }));
  return [...rows.values()].sort((p, q) => q.points - p.points || q.goals - q.against - (p.goals - p.against) || q.goals - p.goals || p.id.localeCompare(q.id));
}

/** The next match of our club: opponent, or 'out' (final without us) or 'done'. */
export function next(s: Season): { kind: 'day'; day: number; opponent: string } | { kind: 'final'; opponent: string } | { kind: 'out' | 'done' } {
  if (s.results.length < DAYS.length) {
    const pair = DAYS[s.results.length]!.find((p) => p.includes(HOME))!;
    return { kind: 'day', day: s.results.length + 1, opponent: pair[0] === HOME ? pair[1] : pair[0] };
  }
  if (s.final) return { kind: 'done' };
  const top = table(s).slice(0, 2).map((r) => r.id);
  return top.includes(HOME) ? { kind: 'final', opponent: top.find((id) => id !== HOME)! } : { kind: 'out' };
}

/** Enters our result (own goals first) and plays the other match of the day. */
export function played(s: Season, own: number, other: number): Season {
  const n = next(s);
  if (n.kind === 'final') return { ...s, final: [own, other] };
  if (n.kind !== 'day') return s;
  const day = DAYS[n.day - 1]!.map(([h, a], k): [number, number] => (h === HOME ? [own, other] : a === HOME ? [other, own] : simulated(h, a, s.seed + n.day * 10 + k)));
  return { ...s, results: [...s.results, day] };
}

/** Saved seasons come from the browser: only accept what fits. */
export function restore(raw: unknown): Season | null {
  const s = raw as Season | null;
  const pair = (p: unknown): boolean => Array.isArray(p) && p.length === 2 && p.every((n) => Number.isInteger(n) && n >= 0 && n < 100);
  if (!s || !Number.isFinite(s.seed) || !Array.isArray(s.results) || s.results.length > DAYS.length) return null;
  if (!s.results.every((d) => Array.isArray(d) && d.length === 2 && d.every(pair)) || (s.final !== null && !pair(s.final))) return null;
  return { seed: s.seed, results: s.results, final: s.final };
}
