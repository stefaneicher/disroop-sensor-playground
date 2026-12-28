/** Two devices, one game: connection through a relay room for two. The host opens it, the guest joins with the code. */
import type { RelayConfig } from './room.ts';

export interface PairEvents {
  /** Code, connection or an error changed. */
  change(): void;
  /** The other device came, came back or went. */
  other(on: boolean): void;
  /** Control message of the other device: arrives for sure, content unchecked. */
  message(m: Record<string, unknown>): void;
  /** Anything else: may get lost on a slow line, content unchecked. */
  frame(text: string): void;
}

export class Pair {
  readonly host: boolean;
  code: string;
  open = false;
  /** The other device is in the room. */
  paired = false;
  /** Why it cannot go on, empty = fine. */
  problem = '';
  /** One way through the network in seconds. */
  latency = 0.05;
  private readonly config: RelayConfig;
  private readonly page: string;
  private readonly events: PairEvents;
  private key = '';
  private ws: WebSocket | null = null;
  private retry = 500;
  private timer = 0;
  private joined = false;
  private trips: number[] = [];

  /** Without a code: opens a room as host. `page`: address of the game, seen from the pad page. */
  constructor(config: RelayConfig, code: string, page: string, events: PairEvents) {
    this.config = config;
    this.host = !code;
    this.code = code.toUpperCase();
    this.page = page;
    this.events = events;
    try {
      this.joined = !this.host && sessionStorage.getItem('pair.code') === this.code; // page loaded again: the place is still ours
    } catch { /* private mode */ }
    this.connect();
    addEventListener('pagehide', () => this.ws?.close()); // the other one knows at once
    // back from the messenger where the link was sent: do not wait for the next try
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && !this.open && !this.problem && this.ws?.readyState === WebSocket.CLOSED) this.connect();
    });
  }

  /** Address for the other phone. */
  get url(): string {
    return new URL(`${this.page}?duell=${this.code}`, this.config.pad).href;
  }

  control(m: { type: string; [k: string]: unknown }): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }

  send(text: string): void {
    // a slow line: skip instead of queueing old positions
    if (this.ws?.readyState === WebSocket.OPEN && this.ws.bufferedAmount < 2000) this.ws.send(text);
  }

  /** Called while the page is visible only: a forgotten tab must not keep the relay awake. */
  ping(): void {
    if (this.paired) this.control({ type: 'ping', at: Math.round(performance.now()) });
  }

  private connect(): void {
    clearTimeout(this.timer);
    const path = this.host ? `room${this.code ? `?code=${this.code}&key=${this.key}` : ''}` : `pad?code=${encodeURIComponent(this.code)}${this.joined ? '&take=1' : ''}`;
    const ws = new WebSocket(`${this.config.url}/api/${path}`);
    this.ws = ws;
    ws.onmessage = (e) => {
      if (typeof e.data === 'string') this.take(e.data);
    };
    ws.onclose = (e) => {
      if (this.ws !== ws) return;
      this.open = false;
      this.pair(false);
      if (e.code === 4404) this.problem = this.host ? 'Der Raum ist abgelaufen.' : 'Diesen Code gibt es nicht (mehr). Lass dir einen neuen Link schicken.';
      else if (e.code === 4409) this.problem = 'Hier spielen schon zwei Geräte.';
      else if (e.code === 4410) this.problem = 'Dieses Spiel ist in einem anderen Fenster offen.';
      this.events.change();
      if (this.problem) return;
      this.timer = window.setTimeout(() => this.connect(), this.retry);
      this.retry = Math.min(8000, this.retry * 2);
    };
  }

  private pair(on: boolean): void {
    if (on === this.paired) return;
    this.paired = on;
    this.trips = [];
    this.events.other(on);
  }

  private take(text: string): void {
    if (!text.startsWith('{"type"')) return this.events.frame(text);
    let m: Record<string, unknown>;
    try {
      m = JSON.parse(text) as Record<string, unknown>;
    } catch {
      return;
    }
    if (m.type === 'room' && this.host && typeof m.code === 'string' && typeof m.key === 'string') {
      this.code = m.code;
      this.key = m.key;
      this.up(m.pad === true);
    } else if (m.type === 'screen' && !this.host) {
      this.joined = true;
      try {
        sessionStorage.setItem('pair.code', this.code);
      } catch { /* private mode */ }
      this.up(m.on === true);
    } else if (m.type === 'pad' && this.host) {
      this.pair(m.on === true);
      this.events.change();
    } else if (m.type === 'ping') this.control({ type: 'pong', at: m.at });
    else if (m.type === 'pong' && typeof m.at === 'number' && Number.isFinite(m.at)) {
      this.trips = [...this.trips.slice(-8), Math.min(0.5, Math.max(0, performance.now() - m.at) / 2000)];
      this.latency = [...this.trips].sort((a, b) => a - b)[this.trips.length >> 1]!;
    } else this.events.message(m);
  }

  private up(paired: boolean): void {
    this.open = true;
    this.retry = 500;
    this.pair(paired);
    this.events.change();
  }
}
