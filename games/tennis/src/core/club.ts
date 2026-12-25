/** Who is on the court when two play and others wait: the winner stays, the next in the queue comes. No DOM, so it can be tested. */
export interface Member {
  id: number;
  name: string;
  ready: boolean;
}

/** Without a tap somebody else gets the place, if somebody waits. */
export const READY_S = 25;
/** A phone that vanished during the match gets this long to come back. */
export const LOST_S = 10;

export class Club {
  /** The first two are on the court (or about to be). */
  readonly list: Member[] = [];
  playing = false;
  private clock = 0;
  private lost = new Map<number, number>();

  get pair(): [Member, Member] | null {
    return this.list.length >= 2 ? [this.list[0]!, this.list[1]!] : null;
  }

  join(id: number, name: string): void {
    this.lost.delete(id);
    const old = this.list.find((m) => m.id === id);
    if (old) old.name = name || old.name;
    else this.list.push({ id, name: name || `Handy ${id}`, ready: false });
  }

  leave(id: number): void {
    const i = this.list.findIndex((m) => m.id === id);
    if (i < 0) return;
    if (this.playing && i < 2) this.lost.set(id, LOST_S);
    else this.list.splice(i, 1);
  }

  /** True: both are ready, the match starts now. */
  tap(id: number): boolean {
    const i = this.list.findIndex((m) => m.id === id);
    if (this.playing || i < 0 || i > 1) return false;
    this.list[i]!.ready = true;
    if (!this.pair?.every((m) => m.ready)) return false;
    this.playing = true;
    return true;
  }

  /** The match is over. The loser goes to the end of the queue; null = broken off, both stay. */
  end(winner: 0 | 1 | null): void {
    this.playing = false;
    this.clock = 0;
    const pair = this.list.splice(0, Math.min(2, this.list.length));
    if (winner === null) this.list.unshift(...pair);
    else {
      this.list.unshift(pair[winner]!);
      this.list.push(pair[1 - winner]!);
    }
    for (let i = this.list.length - 1; i >= 0; i--) if (this.lost.has(this.list[i]!.id)) this.list.splice(i, 1);
    this.lost.clear();
    for (const m of this.list) m.ready = false;
  }

  /** 'abort': a phone did not come back. 'next': somebody did not react and went to the end. */
  step(dt: number): 'abort' | 'next' | null {
    if (this.playing) {
      for (const [id, left] of this.lost) {
        if (left - dt <= 0) return 'abort';
        this.lost.set(id, left - dt);
      }
      return null;
    }
    if (this.list.length < 3) {
      this.clock = 0;
      return null;
    }
    if ((this.clock += dt) < READY_S) return null;
    this.clock = 0;
    const slow = this.list.slice(0, 2).filter((m) => !m.ready);
    for (const m of slow) {
      this.list.splice(this.list.indexOf(m), 1);
      this.list.push(m);
    }
    return slow.length ? 'next' : null;
  }
}
