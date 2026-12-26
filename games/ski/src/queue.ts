/** Who races next at a stand, and the best times of the day. No DOM here, so it can be tested. */
export interface Guest {
  id: number;
  name: string;
}

/** Without a tap the next one gets the turn. */
export const TURN_S = 25;
/** A phone that vanished during its run gets this long to come back. */
export const LOST_S = 8;
/** Nobody blocks the stand for longer. */
export const RUN_S = 240;

export class Queue {
  /** First = has the turn. */
  readonly waiting: Guest[] = [];
  /** On the course right now. */
  racer: Guest | null = null;
  private clock = 0;
  private lost = 0;

  /** Joins at the end, or takes over the new name. */
  join(id: number, name: string): void {
    const old = this.waiting.find((g) => g.id === id) ?? (this.racer?.id === id ? this.racer : null);
    if (old) old.name = name || old.name;
    else this.waiting.push({ id, name: name || `Handy ${id}` });
    if (this.racer?.id === id) this.lost = 0;
  }

  leave(id: number): void {
    const i = this.waiting.findIndex((g) => g.id === id);
    if (i === 0) this.clock = 0;
    if (i >= 0) this.waiting.splice(i, 1);
    if (this.racer?.id === id) this.lost = LOST_S;
  }

  /** True: this phone has the turn, its run starts now. */
  tap(id: number): boolean {
    if (this.racer || this.waiting[0]?.id !== id) return false;
    this.racer = this.waiting.shift()!;
    this.clock = this.lost = 0;
    return true;
  }

  end(): void {
    this.racer = null;
    this.clock = 0;
  }

  /** Seconds left for the one who has the turn. */
  get left(): number {
    return Math.max(0, TURN_S - this.clock);
  }

  /** 'abort': the run cannot go on. 'next': somebody did not react and went to the end of the queue. */
  step(dt: number): 'abort' | 'next' | null {
    if (this.racer) {
      this.clock += dt;
      if (this.lost > 0 && (this.lost -= dt) <= 0) return 'abort';
      return this.clock > RUN_S ? 'abort' : null;
    }
    // alone at the stand there is nobody to hurry for
    if (this.waiting.length < 2) {
      this.clock = 0;
      return null;
    }
    this.clock += dt;
    if (this.clock < TURN_S) return null;
    this.clock = 0;
    this.waiting.push(this.waiting.shift()!);
    return 'next';
  }
}

export interface DayTime {
  name: string;
  time: number;
}

const today = (): string => new Date().toLocaleDateString('sv');

/** Best time per name, fastest first. Stays in this browser and starts again every morning. */
export class DayTimes {
  private list: DayTime[] = [];
  private readonly key: string;
  private day = today();

  constructor(course: string) {
    this.key = `ski-day-${course}`;
    try {
      const o = JSON.parse(localStorage.getItem(this.key) ?? 'null') as { day: string; list: DayTime[] } | null;
      if (o?.day === this.day && Array.isArray(o.list)) this.list = o.list.filter((e) => typeof e?.name === 'string' && Number.isFinite(e.time));
    } catch { /* private mode or broken entry */ }
  }

  top(): DayTime[] {
    if (this.day !== today()) {
      this.day = today();
      this.list = [];
    }
    return [...this.list].sort((a, b) => a.time - b.time);
  }

  /** Returns the place of the day. */
  add(name: string, time: number): number {
    this.list = this.top();
    const old = this.list.find((e) => e.name.toLowerCase() === name.toLowerCase());
    if (!old) this.list.push({ name, time });
    else old.time = Math.min(old.time, time);
    try {
      localStorage.setItem(this.key, JSON.stringify({ day: this.day, list: this.list }));
    } catch { /* private mode */ }
    return this.top().findIndex((e) => e.name.toLowerCase() === name.toLowerCase()) + 1;
  }
}
