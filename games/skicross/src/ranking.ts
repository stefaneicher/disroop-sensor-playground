/** Ranking of the day by nickname. Lives only in this browser and starts again every morning. */
const KEY = 'skicross-day';
const POINTS = [25, 20, 16, 13, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2];

export interface DayEntry {
  name: string;
  points: number;
}

export const pointsFor = (place: number): number => POINTS[place - 1] ?? 1;

const today = (): string => new Date().toLocaleDateString('sv');
let memory: DayEntry[] = []; // if the browser keeps nothing

export function dayRanking(): DayEntry[] {
  try {
    const o = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { day: string; list: DayEntry[] } | null;
    memory = o?.day === today() && Array.isArray(o.list) ? o.list.filter((e) => typeof e?.name === 'string' && Number.isFinite(e.points)) : [];
  } catch { /* private mode or broken entry */ }
  return [...memory].sort((a, b) => b.points - a.points);
}

export function addPoints(name: string, points: number): void {
  const list = dayRanking();
  const e = list.find((x) => x.name.toLowerCase() === name.toLowerCase());
  if (e) e.points += points;
  else list.push({ name, points });
  memory = list;
  try {
    localStorage.setItem(KEY, JSON.stringify({ day: today(), list }));
  } catch { /* private mode */ }
}
