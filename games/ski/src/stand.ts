/** Unattended stand: many phones join with one QR code and race one after the other, with the best times of the day. */
import { Crowd, type PadSteer } from '../../../input/crowd.ts';
import { qrSvg } from '../../../input/qr.ts';
import { loadRelay } from '../../../input/room.ts';
import { DayTimes, Queue, type Guest } from './queue.ts';

export interface StandGame {
  start(): void;
  jump(): void;
  /** Back to the show run with the QR code. */
  menu(): void;
}

const RESULT_S = 12;
const COLOUR = '#c4161c'; // the suit of the racer

export class Stand {
  readonly queue = new Queue();
  /** The phone of the one on the course; null = nobody steers with a phone. */
  steer: PadSteer | null = null;
  private readonly game: StandGame;
  private readonly fmt: (t: number) => string;
  private crowd: Crowd | null = null;
  private times: DayTimes;
  private result = 0;
  private shown = '';
  private readonly box: HTMLElement;
  private problem = 'Verbinde …';

  constructor(root: URL, course: string, courseName: string, game: StandGame, fmt: (t: number) => string) {
    this.game = game;
    this.fmt = fmt;
    this.times = new DayTimes(course);
    document.body.classList.add('stand');
    this.box = document.createElement('div');
    this.box.id = 'stand';
    this.box.innerHTML = `<section><h1>Ski</h1><p>Scanne den Code. Dein Handy wird zum Lenker.</p><div id="s-qr"></div><p class="code">Code <b id="s-code">…</b></p></section>
      <section><p id="s-state" role="status"></p><h2 id="s-turn"></h2><p id="s-clock"></p><ol id="s-queue"></ol><div id="s-day-box"><h2>Heute vorne · <span id="s-course"></span></h2><ol id="s-day"></ol></div></section>`;
    document.getElementById('menu')!.after(this.box);
    this.$('s-course').textContent = courseName;
    this.show();
    void loadRelay(root).then((config) => {
      if (!config) {
        this.problem = 'Auf dieser Seite ist keine Handy-Steuerung eingerichtet.';
        this.show();
        return;
      }
      // the party layout of the pad: nickname, colour, place, ready-made steering
      this.crowd = new Crowd(config, {
        pad: (id, on) => {
          if (!on) {
            this.queue.leave(id);
            if (this.queue.racer?.id === id) this.steer = { steer: 0, tuck: 0 };
            this.tell();
          }
        },
        hello: (id, name) => {
          this.queue.join(id, name);
          this.tell();
        },
        tap: (id) => this.tap(id),
        steer: (id, v) => {
          if (this.queue.racer?.id === id) this.steer = { steer: v.steer, tuck: v.tuck };
        },
        change: () => this.show(),
      }, 'skicross');
    });
  }

  private $(id: string): HTMLElement {
    return document.getElementById(id)!;
  }

  private you(g: Guest, big: string, text: string): void {
    this.crowd?.tell(g.id, { type: 'you', big, text, colour: COLOUR });
  }

  private tap(id: number): void {
    const q = this.queue;
    if (q.racer?.id === id) {
      if (this.result <= 0) this.game.jump();
      return;
    }
    if (q.waiting.every((g) => g.id !== id)) q.join(id, this.names.get(id) ?? '');
    if (this.result <= 0 && q.tap(id)) {
      this.steer = { steer: 0, tuck: 0 };
      this.you(q.racer!, 'Los!', 'halten = Hocke, tippen = Sprung');
      this.game.start();
    }
    this.tell();
  }

  /** Names of those who raced already: a tap queues them again. */
  private readonly names = new Map<number, string>();

  /** Tells every phone where it stands. */
  private tell(): void {
    this.queue.waiting.forEach((g, i) => {
      const free = !this.queue.racer;
      if (i === 0 && free) this.you(g, 'Du bist dran! Tippen!', 'Quer halten, dann tippen');
      else this.you(g, i === 0 ? 'Gleich du' : `Noch ${i + (free ? 0 : 1)} vor dir`, `${g.name}, das Handy zeigt, wann du dran bist`);
    });
    this.show();
  }

  /** The racer is in the finish. */
  finished(time: number): void {
    const g = this.queue.racer;
    if (!g) return;
    const place = this.times.add(g.name, time);
    this.names.set(g.id, g.name);
    this.you(g, this.fmt(time), `Heute Platz ${place} · tippen = nochmal anstellen`);
    this.crowd?.tell(g.id, { type: 'buzz', ms: 200 });
    this.steer = null;
    this.result = RESULT_S;
    this.show();
  }

  buzz(ms: number): void {
    if (this.queue.racer) this.crowd?.tell(this.queue.racer.id, { type: 'buzz', ms });
  }

  step(dt: number): void {
    if (this.result > 0) {
      if ((this.result -= dt) <= 0) this.next();
      return;
    }
    const e = this.queue.step(dt);
    if (e === 'abort') {
      const g = this.queue.racer!;
      this.names.set(g.id, g.name);
      this.you(g, 'Zeit abgelaufen', 'tippen = nochmal anstellen');
      this.next();
    } else if (e === 'next') this.tell();
    this.clock();
  }

  /** The course is free again. */
  next(): void {
    this.result = 0;
    this.steer = null;
    this.queue.end();
    this.game.menu();
    this.tell();
  }

  private clock(): void {
    const q = this.queue;
    const t = !q.racer && q.waiting.length > 1 ? `noch ${Math.ceil(q.left)} s zum Tippen` : '';
    if (this.$('s-clock').textContent !== t) this.$('s-clock').textContent = t;
  }

  private show(): void {
    const c = this.crowd;
    if (c?.code && c.padUrl !== this.shown) {
      this.shown = c.padUrl;
      this.$('s-qr').innerHTML = qrSvg(this.shown);
      this.$('s-code').textContent = c.code;
    }
    this.$('s-state').textContent = !c ? this.problem : c.outdated ? 'Das Relay ist zu alt für mehrere Handys. Bitte neu ausrollen.' : c.ended ? 'Der Stand läuft in einem anderen Fenster.' : c.open ? '' : 'Verbinde …';
    const [first, ...rest] = this.queue.waiting;
    this.$('s-turn').textContent = first ? `${first.name} ist dran` : 'Wer fährt als Nächstes?';
    this.$('s-queue').replaceChildren(...rest.slice(0, 6).map((g) => this.row(g.name, '')));
    const top = this.times.top().slice(0, 5);
    this.$('s-day-box').hidden = top.length === 0;
    this.$('s-day').replaceChildren(...top.map((d) => this.row(d.name, this.fmt(d.time))));
    this.clock();
  }

  /** Names come from strangers: only ever as text. */
  private row(name: string, right: string): HTMLElement {
    const li = document.createElement('li');
    const [b, s] = [document.createElement('b'), document.createElement('span')];
    b.textContent = name;
    s.textContent = right;
    li.append(b, s);
    return li;
  }
}
