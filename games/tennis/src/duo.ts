/** Tennis for two with two phones on one screen; more people can queue. Runs unattended at a stand. */
import { MotionController } from '../../../input/controller.ts';
import { Crowd } from '../../../input/crowd.ts';
import type { MotionFrame } from '../../../input/motion.ts';
import { qrSvg } from '../../../input/qr.ts';
import { loadRelay } from '../../../input/room.ts';
import { Club } from './core/club.ts';
import type { Who } from './core/court.ts';
import type { GameEvent, GameSwing } from './core/game.ts';

export interface DuoGame {
  start(names: Record<Who, string>): void;
  /** Back to the show match with the QR code. */
  stop(): void;
  time(): number;
}

interface Hand {
  readonly ctrl: MotionController;
  swings: GameSwing[];
  serve: boolean;
  frameAt: number;
  /** Swings so far, for the tests. */
  count: number;
}

const MAX = 6; // every phone sends 60 frames a second
const RESULT_S = 9;
const TAP_LEAD = 0.12;
const SIDES: Who[] = ['player', 'cpu'];
const COLOUR: Record<Who, string> = { player: '#84cc16', cpu: '#2aa5a1' }; // the shirts

export class Duo {
  readonly club = new Club();
  private readonly hands = new Map<number, Hand>();
  private readonly game: DuoGame;
  private readonly box: HTMLElement;
  private crowd: Crowd | null = null;
  private result = 0;
  private winner: 0 | 1 = 0;
  private pingIn = 1;
  private shown = '';
  private problem = 'Verbinde …';

  constructor(root: URL, game: DuoGame) {
    this.game = game;
    this.box = document.createElement('div');
    this.box.id = 'duo';
    this.box.innerHTML = `<section><h1>Tennis zu zweit</h1><p>Scannt beide den Code. Das Handy wird zum Schläger.</p><div id="u-qr"></div><p class="code">Code <b id="u-code">…</b></p></section>
      <section><p id="u-state" role="status"></p><h2>Auf dem Platz</h2><ol id="u-court"></ol><div id="u-wait-box"><h2>Danach</h2><ol id="u-wait"></ol></div><button id="u-back">Zurück zum Menü</button></section>`;
    document.getElementById('menu')!.after(this.box);
    document.body.classList.add('duo');
    this.$('u-back').onclick = () => { location.search = ''; };
    this.show();
    void loadRelay(root).then((config) => {
      if (!config) {
        this.problem = 'Auf dieser Seite ist keine Handy-Steuerung eingerichtet.';
        this.show();
        return;
      }
      this.crowd = new Crowd(config, {
        pad: (id, on) => {
          if (on) return;
          this.club.leave(id);
          this.tell();
        },
        hello: (id, name) => {
          this.club.join(id, name);
          if (!this.hands.has(id)) this.hands.set(id, { ctrl: new MotionController(), swings: [], serve: false, frameAt: 0, count: 0 });
          this.tell();
        },
        tap: (id, touch) => this.tap(id, touch),
        frame: (id, f) => this.frame(id, f),
        calibrate: (id, f) => {
          const h = this.hands.get(id);
          h?.ctrl.feed(f);
          h?.ctrl.calibrate();
        },
        change: () => this.show(),
      }, 'duo', MAX);
    });
  }

  private $(id: string): HTMLElement {
    return document.getElementById(id)!;
  }

  /** The hand of the person on this side, null without a match. */
  hand(who: Who): Hand | null {
    const m = this.club.playing ? this.club.list[SIDES.indexOf(who)] : undefined;
    return (m && this.hands.get(m.id)) ?? null;
  }

  racket(who: Who): ReturnType<MotionController['racket']> {
    const h = this.hand(who);
    return h && performance.now() - h.frameAt < 1000 ? h.ctrl.racket() : null;
  }

  /** Everything this side did since the last call. */
  input(who: Who): { steer: number; swings: GameSwing[]; serve: boolean } {
    const h = this.hand(who);
    if (!h) return { steer: 0, swings: [], serve: false };
    const out = { steer: performance.now() - h.frameAt < 1000 ? h.ctrl.steer() : 0, swings: h.swings, serve: h.serve };
    h.swings = [];
    h.serve = false;
    return out;
  }

  private frame(id: number, f: MotionFrame): void {
    const h = this.hands.get(id);
    if (!h) return;
    h.frameAt = performance.now();
    const first = !h.ctrl.latest;
    const out = h.ctrl.feed(f);
    if (first) h.ctrl.calibrate();
    if (!this.club.playing || this.result > 0) return;
    h.count += out.swings.length;
    const late = Math.min(100, this.crowd?.latencyMs(id) ?? 0);
    for (const s of out.swings) h.swings.push({ t: this.game.time() - (s.ageMs + late) / 1000, speedKmh: s.speedKmh, side: s.side, kind: s.kind });
  }

  private tap(id: number, touch: boolean): void {
    const h = this.hands.get(id);
    if (!h || this.result > 0) return;
    if (this.club.playing) {
      // without motion sensors the tap is the swing
      if (touch) h.swings.push({ t: this.game.time(), lead: TAP_LEAD, speedKmh: 115, side: 'forehand', kind: 'forehand' });
      else h.serve = true;
      return;
    }
    if (this.club.tap(id)) {
      for (const x of this.hands.values()) {
        x.swings = [];
        x.serve = false;
      }
      const [a, b] = this.club.pair!;
      this.game.start({ player: a.name, cpu: b.name });
    }
    this.tell();
  }

  /** Tells every phone what to do. */
  private tell(): void {
    this.club.list.forEach((m, i) => {
      const who = SIDES[i];
      const say = (big: string, text: string): void => this.crowd?.tell(m.id, { type: 'you', big, text, colour: who ? COLOUR[who] : '#94a3b8' });
      if (!who) say(i === 2 ? 'Du bist als Nächstes dran' : `Noch ${i - 1} vor dir`, `${m.name}, schau solange zu`);
      else if (this.club.playing) say(i ? 'Rechte Bildhälfte' : 'Linke Bildhälfte', 'Schwingen = Schlag, tippen = Ball hochwerfen');
      else if (m.ready) say('Bereit!', 'Es geht los, sobald beide bereit sind');
      else say('Bereit? Tippen!', this.club.pair ? 'Gerade halten, dann tippen' : 'Es braucht noch eine zweite Person');
    });
    this.show();
  }

  event(e: GameEvent): void {
    if (!this.club.playing) return;
    const buzz = (who: Who, ms: number): void => {
      const m = this.club.list[SIDES.indexOf(who)];
      if (m) this.crowd?.tell(m.id, { type: 'buzz', ms });
    };
    if (e.type === 'hit') buzz(e.who, 60);
    else if (e.type === 'point') buzz(e.winner === 'player' ? 'cpu' : 'player', 180);
    else if (e.type === 'match') {
      this.winner = e.winner === 'player' ? 0 : 1;
      this.result = RESULT_S;
      this.club.list.slice(0, 2).forEach((m, i) => this.crowd?.tell(m.id, { type: 'you', big: i === this.winner ? 'Gewonnen!' : 'Verloren', text: 'Gleich geht es weiter' }));
    }
  }

  step(dt: number): void {
    if ((this.pingIn -= dt) <= 0) {
      this.pingIn = 1;
      if (this.club.playing) for (const m of this.club.list.slice(0, 2)) this.crowd?.ping(m.id);
    }
    if (this.result > 0) {
      if ((this.result -= dt) <= 0) this.finish(this.winner);
      return;
    }
    const e = this.club.step(dt);
    if (e === 'abort') this.finish(null);
    else if (e === 'next') this.tell();
  }

  /** The court is free again. */
  finish(winner: 0 | 1 | null): void {
    this.result = 0;
    this.club.end(winner);
    this.game.stop();
    this.tell();
  }

  private show(): void {
    const c = this.crowd;
    this.box.hidden = this.club.playing;
    if (c?.code && c.padUrl !== this.shown) {
      this.shown = c.padUrl;
      this.$('u-qr').innerHTML = qrSvg(this.shown);
      this.$('u-code').textContent = c.code;
    }
    this.$('u-state').textContent = !c ? this.problem : c.outdated ? 'Das Relay ist zu alt für mehrere Handys. Bitte neu ausrollen.' : c.ended ? 'Das Spiel läuft in einem anderen Fenster.' : c.open ? '' : 'Verbinde …';
    const list = this.club.list;
    this.$('u-court').replaceChildren(...SIDES.map((who, i) => this.row(list[i]?.name ?? 'frei', !list[i] ? '' : list[i]!.ready ? 'bereit' : 'tippen!', COLOUR[who])));
    this.$('u-wait-box').hidden = list.length < 3;
    this.$('u-wait').replaceChildren(...list.slice(2).map((m) => this.row(m.name, '', 'transparent')));
  }

  /** Names come from strangers: only ever as text. */
  private row(name: string, right: string, colour: string): HTMLElement {
    const li = document.createElement('li');
    const [dot, b, s] = [document.createElement('i'), document.createElement('b'), document.createElement('span')];
    dot.style.background = colour;
    b.textContent = name;
    s.textContent = right;
    li.append(dot, b, s);
    return li;
  }
}
