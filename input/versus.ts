/**
 * Playing against each other, each on an own device: menu entries, invitation, "ready", rematch and a lost connection.
 * The host computes the game, the guest sends what the player does and shows what the host reports.
 */
import { cleanName } from './crowd.ts';
import { Pair } from './pair.ts';
import { qrSvg } from './qr.ts';
import { loadRelay } from './room.ts';

export interface VersusGame {
  /** Address of the game, seen from the pad page. */
  page: string;
  title: string;
  /** Text next to the link in the messenger. */
  invite: string;
  /** What the host chose; the guest gets it with the start, unchecked. */
  choice?(): Record<string, unknown>;
  /** A match begins, or the guest is back in the running one after loading the page again. */
  start(names: { me: string; other: string }, host: boolean, choice: Record<string, unknown>): void;
  message(m: Record<string, unknown>): void;
  frame(text: string): void;
}

const SILENT = 1500; // ms without a message: the other device is away, the game waits

export class Versus {
  /** A match is on (also while it waits). */
  playing = false;
  pair: Pair | null = null;
  private readonly game: VersusGame;
  private readonly box: HTMLElement;
  private readonly me = { ready: false };
  private readonly other = { ready: false, name: '' };
  private n = 0;
  private heardAt = 0;
  private pingAt = 0;
  private result: { title: string; text: string } | null = null;
  private drawn = '';

  /** Adds the entries to the menu after the element `after`; nothing happens on a site without a relay. */
  constructor(root: URL, after: HTMLElement, game: VersusGame) {
    this.game = game;
    this.box = document.createElement('div');
    this.box.id = 'versus';
    this.box.className = 'overlay';
    this.box.hidden = true;
    this.box.innerHTML = `<div class="card"><h2 id="v-title"></h2><p id="v-state" role="status"></p>
      <div id="v-invite"><button id="v-share" class="primary">Link schicken</button><p class="small">Oder mit dem zweiten Handy scannen. Lass diese Seite offen.</p><div id="v-qr"></div><p class="code">Code <b id="v-code"></b></p></div>
      <input id="v-name" maxlength="12" placeholder="Dein Name" aria-label="Dein Name" autocomplete="off"><button id="v-ready" class="primary">Bereit</button><button id="v-leave">Zurück</button></div>`;
    document.getElementById('menu')!.after(this.box);
    const name = this.$('v-name') as HTMLInputElement;
    try {
      name.value = localStorage.getItem('versus.name') ?? '';
    } catch { /* private mode */ }
    name.onchange = () => {
      try {
        localStorage.setItem('versus.name', cleanName(name.value));
      } catch { /* private mode */ }
      this.greet();
    };
    this.$('v-ready').onclick = () => {
      this.me.ready = true;
      this.greet();
      this.maybeStart();
      this.show();
    };
    this.$('v-leave').onclick = () => location.assign(location.pathname);
    this.$('v-share').onclick = () => void this.share();
    void loadRelay(root).then((config) => {
      if (!config) return;
      const open = (code: string): void => {
        this.pair = new Pair(config, code, game.page, {
          change: () => this.show(),
          other: (on) => {
            this.other.ready = false;
            if (on) {
              this.greet();
              if (this.playing && this.pair?.host) this.go(); // the guest may have loaded the page again
            } else if (!this.playing) this.me.ready = false;
            this.show();
          },
          frame: (text) => {
            const at = text.indexOf('|');
            if (!this.playing || Number(text.slice(0, at)) !== this.n) return; // left over from the last match
            this.heardAt = performance.now();
            game.frame(text.slice(at + 1));
          },
          message: (m) => this.take(m),
        });
        this.box.hidden = false;
        this.show();
      };
      const button = document.createElement('button');
      button.id = 'm-versus';
      button.textContent = 'Zu zweit, jeder am eigenen Handy';
      button.onclick = () => open('');
      const form = document.createElement('form');
      form.id = 'm-enter';
      form.innerHTML = '<input id="m-typed" maxlength="4" placeholder="Code" aria-label="Code des anderen Handys" autocomplete="off" autocapitalize="characters" spellcheck="false"><button>Beitreten</button>';
      form.onsubmit = (e) => {
        e.preventDefault();
        const typed = (this.$('m-typed') as HTMLInputElement).value.trim();
        if (/^[a-z2-9]{4}$/i.test(typed)) open(typed);
      };
      after.after(button, form);
      const code = new URLSearchParams(location.search).get('duell');
      if (code) open(code);
    });
  }

  get host(): boolean {
    return this.pair?.host === true;
  }
  get latency(): number {
    return this.pair?.latency ?? 0;
  }
  /** The other device does not answer: the game has to wait. */
  get away(): boolean {
    return this.playing && (!this.pair?.paired || performance.now() - this.heardAt > SILENT);
  }

  /** Something that must arrive. */
  tell(m: { type: string; [k: string]: unknown }): void {
    if (this.playing) this.pair?.control({ ...m, n: this.n });
  }
  /** Events for the guest, in small packets: the relay takes 1 KB per message. */
  events(list: object[]): void {
    for (let i = 0; i < list.length; i += 5) this.tell({ type: 'events', list: list.slice(i, i + 5) });
  }
  /** Something the next one replaces. */
  send(text: string): void {
    if (this.playing) this.pair?.send(`${this.n}|${text}`);
  }

  /** Every frame. */
  tick(now: number): void {
    if (!this.pair) return;
    if (now - this.pingAt > 1000) {
      this.pingAt = now;
      this.pair.ping();
    }
    this.show();
  }

  /** The match is over: result and rematch. */
  done(title: string, text: string): void {
    if (!this.playing) return;
    this.playing = false;
    this.result = { title, text };
    this.show();
  }

  private $(id: string): HTMLElement {
    return document.getElementById(id)!;
  }
  private name(): string {
    return cleanName((this.$('v-name') as HTMLInputElement).value) || (this.host ? 'Handy 1' : 'Handy 2');
  }
  private greet(): void {
    this.pair?.control({ type: 'hello', name: this.name(), ready: this.me.ready });
  }
  private maybeStart(): void {
    if (!this.host || this.playing || !this.me.ready || !this.other.ready) return;
    this.n++;
    this.go();
    this.begin(this.game.choice?.() ?? {});
  }
  private go(): void {
    this.pair?.control({ type: 'go', n: this.n, choice: this.game.choice?.() ?? {} });
  }
  private begin(choice: Record<string, unknown>): void {
    this.playing = true;
    this.result = null;
    this.me.ready = this.other.ready = false;
    this.heardAt = performance.now();
    this.game.start({ me: this.name(), other: this.other.name || 'Gegner' }, this.host, choice);
    this.show();
  }

  private take(m: Record<string, unknown>): void {
    if (m.type === 'hello') {
      this.other.name = cleanName(m.name);
      this.other.ready = m.ready === true;
      this.maybeStart();
      this.show();
    } else if (m.type === 'go' && !this.host && typeof m.n === 'number' && Number.isInteger(m.n)) {
      if (this.playing && m.n === this.n) return; // only the connection was gone
      this.n = m.n;
      this.begin(typeof m.choice === 'object' && m.choice !== null ? (m.choice as Record<string, unknown>) : {});
    } else if (this.playing && m.n === this.n) {
      this.heardAt = performance.now();
      this.game.message(m);
    }
  }

  private async share(): Promise<void> {
    if (!this.pair) return;
    const { url } = this.pair;
    try {
      if (typeof navigator.share === 'function') await navigator.share({ title: this.game.title, text: this.game.invite, url });
      else {
        await navigator.clipboard.writeText(url);
        this.$('v-share').textContent = 'Link kopiert ✓';
      }
    } catch { /* closed without sending */ }
  }

  private show(): void {
    const c = this.pair;
    if (!c) return;
    const who = this.other.name || 'Das andere Handy';
    const v = {
      open: !this.playing || this.away || !!c.problem,
      title: this.playing ? 'Kurz warten' : this.result?.title ?? this.game.title,
      state: c.problem || (!c.open ? 'Verbinde …' : this.playing ? `${who} ist gerade nicht da. Das Spiel wartet.` : !c.paired ? (this.result ? `${who} ist weg.` : c.host ? 'Warte auf das zweite Handy …' : 'Warte auf das andere Handy …')
        : this.me.ready ? `Warte auf ${who} …` : `${this.result ? `${this.result.text} ` : ''}${who} ist ${this.other.ready ? 'bereit' : 'da'}.`),
      invite: !this.playing && !this.result && c.host && !!c.code && !c.paired && !c.problem,
      lobby: !this.playing && !c.problem,
      go: c.paired && !this.me.ready,
      label: this.me.ready ? 'Bereit ✓' : this.result ? 'Revanche' : 'Bereit',
      url: c.code ? c.url : '',
    };
    const all = JSON.stringify(v);
    if (all === this.drawn) return; // called every frame
    const url = this.drawn ? (JSON.parse(this.drawn) as typeof v).url : '';
    this.drawn = all;
    this.box.hidden = !v.open;
    this.$('v-title').textContent = v.title;
    this.$('v-state').textContent = v.state;
    this.$('v-invite').hidden = !v.invite;
    if (v.url && v.url !== url) {
      this.$('v-qr').innerHTML = qrSvg(v.url);
      this.$('v-code').textContent = c.code;
    }
    this.$('v-name').hidden = !v.lobby || !!this.result;
    const ready = this.$('v-ready') as HTMLButtonElement;
    ready.hidden = !v.lobby;
    ready.disabled = !v.go;
    ready.textContent = v.label;
  }
}
